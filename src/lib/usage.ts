import "server-only";
import { appendFile } from "node:fs/promises";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { database } from "./db";

/** One attempt by one model. A declined request answered by a fallback model has two. */
export interface ModelUse {
  model: string;
  input: number;
  /** Includes thinking. */
  output: number;
  /** US dollars, estimated from PRICES. null when the model isn't listed there. */
  usd: number | null;
}

/** One AI call. Holds nothing about the chat. */
export interface UsageEntry {
  createdAt: Date;
  provider: "anthropic" | "google";
  /** "failed" calls have no token counts. A call that timed out may still be billed. */
  outcome: "ok" | "declined" | "unusable" | "failed";
  seconds: number;
  thinking: number | null;
  models: ModelUse[];
  error?: string;
}

/**
 * US dollars per million tokens, from Anthropic's price list in November 2026. The app doesn't use
 * prompt caching, so cached tokens have no rate of their own here.
 * Check https://platform.claude.com/docs/en/about-claude/pricing when you change models.
 */
const PRICES: Record<string, [input: number, output: number]> = {
  "claude-fable-5-2": [8, 40],
  "claude-opus-5-5": [4, 20],
  "claude-opus-5": [5, 25],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-5-5": [2, 10],
  "claude-sonnet-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  // Google's free tier. If you turn on billing there, put the paid prices here.
  "gemini-3.5-flash-lite": [0, 0],
  "gemini-3.1-flash-lite": [0, 0],
  "gemini-3.6-flash": [0, 0],
  "gemini-3.8-flash": [0, 0],
};

export function priced(model: string, input: number, output: number): ModelUse {
  const price = PRICES[model];
  return { model, input, output, usd: price ? (input * price[0] + output * price[1]) / 1e6 : null };
}
const use = (model: string, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number | null; cache_creation_input_tokens: number | null }) =>
  priced(model, u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), u.output_tokens);

export function readUsage(response: Pick<BetaMessage, "model" | "usage">): { models: ModelUse[]; thinking: number | null } {
  // The top-level numbers only cover the attempt that answered. The list covers every attempt.
  const attempts = (response.usage.iterations ?? []).flatMap((i) => (i.type === "message" || i.type === "fallback_message" ? [use(i.model ?? response.model, i)] : []));
  return {
    models: attempts.length ? attempts : [use(response.model, response.usage)],
    thinking: response.usage.output_tokens_details?.thinking_tokens ?? null,
  };
}

const DAY = 24 * 3600 * 1000;
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) || 200;
/** When this server started each recent call, for when the database can't say. */
let recent: number[] = [];

/** True while today's AI budget lasts. Counts every server's calls when there is a database. */
export async function withinBudget() {
  const since = Date.now() - DAY;
  recent = recent.filter((t) => t > since);
  let used = recent.length;
  try {
    // A film shouldn't wait long for this.
    const late = new Promise<null>((r) => setTimeout(r, 1500, null));
    const counted = await Promise.race([late, database().then((db) => db?.collection("ai_usage").countDocuments({ createdAt: { $gte: new Date(since) } }, { limit: DAILY_LIMIT }) ?? null)]);
    used = Math.max(used, counted ?? 0);
  } catch {
    // Falls back to this server's own count.
  }
  if (used >= DAILY_LIMIT) return false;
  recent.push(Date.now());
  return true;
}

const started = { calls: 0, usd: 0 };
const n = (x: number) => x.toLocaleString("en-IN");

/** Prints the call in the terminal, then keeps it for `npm run usage`. */
export async function recordUsage(entry: UsageEntry) {
  started.calls++;
  const known = entry.models.reduce((a, m) => a + (m.usd ?? 0), 0);
  started.usd += known;
  const parts = entry.models.map((m) => `${m.model}: ${n(m.input)} in, ${n(m.output)} out, ${m.usd === null ? "price not known" : `$${m.usd.toFixed(4)}`}`);
  console.log(
    `[AI usage] ${entry.outcome}${entry.error ? ` (${entry.error})` : ""} | ${parts.join(" + ") || "tokens not reported"}` +
      `${entry.thinking === null ? "" : ` | thinking ${n(entry.thinking)} of the output`} | ${entry.seconds.toFixed(1)}s | since start: ${started.calls} ${started.calls === 1 ? "call" : "calls"}, $${started.usd.toFixed(4)}`,
  );
  try {
    const db = await database();
    if (db) {
      await db.collection<UsageEntry>("ai_usage").insertOne({ ...entry });
      return;
    }
  } catch {
    // Kept in the file below instead.
  }
  try {
    await appendFile("ai-usage.jsonl", JSON.stringify(entry) + "\n");
  } catch {
    // Most hosts don't allow writing files. The line above is still in their logs.
  }
}
