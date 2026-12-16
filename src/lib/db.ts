import "server-only";
import { MongoClient, type Db } from "mongodb";
import type { CaptionResult, Payload } from "./captions";

interface WrappedDoc {
  stats: Payload;
  result: CaptionResult;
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
    await db.collection("wrapped").createIndex({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });
    return db;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Stores anonymous stats and captions only: no names, messages or IP addresses. */
export async function saveWrapped(stats: Payload, result: CaptionResult) {
  try {
    await (await database())?.collection<WrappedDoc>("wrapped").insertOne({ stats, result, createdAt: new Date() });
  } catch (e) {
    console.error(
      "Could not save to MongoDB:",
      e instanceof Error ? e.name : "unknown error",
      e instanceof Error && e.name === "MongoServerSelectionError" ? "(usually your IP address isn't allowed: Atlas > Network Access > Add IP Address)" : "",
    );
  }
}
