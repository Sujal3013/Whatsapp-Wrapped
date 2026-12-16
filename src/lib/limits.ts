import "server-only";
import type { Collection } from "mongodb";
import { database } from "./db";

/**
 * Keeps the app inside Google's free limits. They count per model and project, and the day starts at
 * midnight Pacific time. Google only shows the real numbers in AI Studio, so these are set a little
 * below what people report, and a "limit reached" reply always has the last word (see `rest`).
 */
const FREE = {
  "gemini-3.5-flash-lite": { minute: 10, day: 450 },
  "gemini-3.1-flash-lite": { minute: 10, day: 450 },
  "gemini-3.6-flash": { minute: 4, day: 18 },
  "gemini-3.8-flash": { minute: 4, day: 18 },
} satisfies Record<string, { minute: number; day: number }>;
const CAREFUL = { minute: 4, day: 18 };

/** The wanted model first, then the other free ones, each with an allowance of its own. */
export const freeModels = (first: string) => [first, ...Object.keys(FREE).filter((m) => m !== first)];

interface Mark { _id: string; n?: number; until: Date }
const MINUTE = 60_000;

/** This server's own notes, for when the database is slow or missing. */
const notes = new Map<string, { n: number; until: number }>();

async function marks(): Promise<Collection<Mark> | null> {
  const late = new Promise<null>((r) => setTimeout(r, 1500, null));
  return Promise.race([late, database().then((db) => db?.collection<Mark>("ai_limits") ?? null, () => null)]);
}

/** Adds one to a counter unless it is full. Safe when many servers count at once. */
async function count(id: string, limit: number, until: number): Promise<boolean> {
  try {
    const shared = await marks();
    if (shared) {
      const room = { _id: id, n: { $lt: limit } };
      try {
        await shared.updateOne(room, { $inc: { n: 1 }, $setOnInsert: { until: new Date(until) } }, { upsert: true });
        return true;
      } catch (e) {
        if ((e as { code?: number }).code !== 11000) throw e;
        // It exists already: either full, or another server created it a moment ago.
        return (await shared.updateOne(room, { $inc: { n: 1 } })).matchedCount > 0;
      }
    }
  } catch {
    // Count here instead.
  }
  const now = Date.now();
  for (const [k, v] of notes) if (v.until < now) notes.delete(k);
  const note = notes.get(id) ?? { n: 0, until };
  if (note.n >= limit) return false;
  notes.set(id, { n: note.n + 1, until });
  return true;
}

/** When Google's day ends. */
export function dayEnds(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(now);
  const at = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return now - (now % 1000) + 24 * 60 * MINUTE - (at("hour") * 60 + at("minute")) * MINUTE - at("second") * 1000;
}

export type Slot = "free" | "minute" | "day";

/** Asks for a turn with a model. "minute" means it's worth asking again shortly. */
export async function takeTurn(model: string, now = Date.now()): Promise<Slot> {
  const allowance = (FREE as Record<string, { minute: number; day: number }>)[model] ?? CAREFUL;
  const end = dayEnds(now);
  const resting = await restingUntil(model);
  if (resting > now) return resting - now > 2 * MINUTE ? "day" : "minute";
  const minute = Math.floor(now / MINUTE);
  if (!(await count(`${model}|minute|${minute}`, allowance.minute, (minute + 2) * MINUTE))) return "minute";
  return (await count(`${model}|day|${end}`, allowance.day, end + 60 * MINUTE)) ? "free" : "day";
}

async function restingUntil(model: string) {
  const id = `${model}|rest`;
  const here = notes.get(id)?.until ?? 0;
  try {
    return Math.max(here, (await (await marks())?.findOne({ _id: id }))?.until.getTime() ?? 0);
  } catch {
    return here;
  }
}

/** Google said this model's limit is reached, so leave it alone for as long as that lasts. */
export async function rest(model: string, limit: { daily: boolean; retryMs: number | null }, now = Date.now()) {
  const until = limit.daily ? dayEnds(now) : now + Math.min(15 * MINUTE, Math.max(20_000, limit.retryMs ?? MINUTE));
  const id = `${model}|rest`;
  notes.set(id, { n: 0, until });
  try {
    await (await marks())?.updateOne({ _id: id }, { $max: { until: new Date(until) } }, { upsert: true });
  } catch {
    // This server remembers, and the others will find out for themselves.
  }
}

/**
 * Counts per address and hour, in this server's memory only, because addresses are never stored.
 * Generous, because many phones on one mobile network can share an address.
 */
function perHour(limit: number) {
  const people = new Map<string, { n: number; until: number }>();
  const share = (n: number, until: number): Share => ({ ok: n <= limit, limit, remaining: Math.max(0, limit - n), reset: until });
  return {
    take(address: string, now = Date.now()) {
      if (people.size > 5000) for (const [k, v] of people) if (v.until < now) people.delete(k);
      let seen = people.get(address);
      if (!seen || seen.until < now) people.set(address, (seen = { n: 0, until: now + 60 * MINUTE }));
      seen.n++;
      return share(seen.n, seen.until);
    },
    /** Where an address stands, without using up a turn. */
    look(address: string, now = Date.now()) {
      const seen = people.get(address);
      return seen && seen.until >= now ? share(seen.n, seen.until) : share(0, now + 60 * MINUTE);
    },
  };
}
export interface Share { ok: boolean; limit: number; remaining: number; /** Milliseconds since 1970. */ reset: number }

/** The usual headers for telling a caller where it stands. Reset is in seconds since 1970. */
export const limitHeaders = (s: Share) => ({
  "X-RateLimit-Limit": String(s.limit),
  "X-RateLimit-Remaining": String(s.remaining),
  "X-RateLimit-Reset": String(Math.ceil(s.reset / 1000)),
});

/** AI films for one address. Over it, films still play, with ready-made captions. */
export const fairShare = perHour(15);
/** Requests of any kind from one address. More than this is a script, and it may not touch the database. */
export const requests = perHour(90);
