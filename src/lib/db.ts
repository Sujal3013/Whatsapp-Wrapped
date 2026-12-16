import "server-only";
import { MongoClient, type Db } from "mongodb";
import type { CaptionResult, Payload } from "./captions";

interface WrappedDoc {
  stats: Payload;
  result: CaptionResult;
  /** Same numbers and choices, same key. */
  key?: string;
  createdAt: Date;
}

const KEEP_SECONDS = 30 * 24 * 3600;
let ready: Promise<Db> | null = null;

/** null when no database is set up. */
export async function database(): Promise<Db | null> {
  if (!process.env.MONGODB_URI) return null;
  ready ??= (async () => {
    const client = new MongoClient(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 4000, maxPoolSize: 5, maxIdleTimeMS: 60_000 });
    await client.connect();
    const db = client.db("chat_wrapped");
    await Promise.all([
      db.collection("wrapped").createIndex({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS }),
      db.collection("wrapped").createIndex({ key: 1 }),
      db.collection("ai_limits").createIndex({ until: 1 }, { expireAfterSeconds: 3600 }),
    ]);
    return db;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Stores anonymous stats and captions only: no names, messages or IP addresses. */
export async function saveWrapped(stats: Payload, result: CaptionResult, key: string) {
  try {
    await (await database())?.collection<WrappedDoc>("wrapped").insertOne({ stats, result, key, createdAt: new Date() });
  } catch (e) {
    console.error(
      "Could not save to MongoDB:",
      e instanceof Error ? e.name : "unknown error",
      e instanceof Error && e.name === "MongoServerSelectionError" ? "(usually your IP address isn't allowed: Atlas > Network Access > Add IP Address)" : "",
    );
  }
}

/** An answer AI already gave to exactly these numbers and choices, so it isn't asked twice. */
export async function knownAnswer(key: string): Promise<CaptionResult | null> {
  try {
    const late = new Promise<null>((r) => setTimeout(r, 1500, null));
    const found = database().then((db) => db?.collection<WrappedDoc>("wrapped").findOne({ key, "result.source": "ai" }, { sort: { createdAt: -1 } }) ?? null);
    return (await Promise.race([late, found]))?.result ?? null;
  } catch {
    return null;
  }
}
