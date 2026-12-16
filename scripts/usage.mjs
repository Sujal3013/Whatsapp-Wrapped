// npm run usage: what the AI calls have used, by period and model.
import { existsSync, readFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const calls = [];
if (process.env.MONGODB_URI) {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    calls.push(...(await client.db("chat_wrapped").collection("ai_usage").find().toArray()));
  } catch (e) {
    console.log(`Could not read MongoDB (${e.name}), so calls saved there are missing below.\n`);
  } finally {
    await client.close();
  }
}
// Calls made while the database was missing or out of reach.
if (existsSync("ai-usage.jsonl")) calls.push(...readFileSync("ai-usage.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));

for (const c of calls) c.createdAt = new Date(c.createdAt);
calls.sort((a, b) => b.createdAt - a.createdAt);
if (!calls.length) {
  console.log("No AI calls recorded yet. Make a film with AI on, then run this again.");
  process.exit();
}

const money = (models) => {
  const known = models.filter((m) => m.usd !== null);
  return known.length || !models.length ? `$${known.reduce((a, m) => a + m.usd, 0).toFixed(4)}${known.length < models.length ? " +?" : ""}` : "?";
};
const sum = (models, key) => models.reduce((a, m) => a + m[key], 0).toLocaleString("en-IN");
const midnight = new Date().setHours(0, 0, 0, 0);
const table = {};
for (const [period, from] of [["Today", midnight], ["Last 7 days", midnight - 6 * 864e5], ["All time", 0]]) {
  const within = calls.filter((c) => c.createdAt >= from);
  const used = within.flatMap((c) => c.models);
  table[period] = { calls: within.length, failed: within.filter((c) => c.outcome === "failed").length, input: sum(used, "input"), output: sum(used, "output"), cost: money(used) };
}
console.log("AI usage");
console.table(table);

const models = Map.groupBy(calls.flatMap((c) => c.models), (m) => m.model);
console.log("By model, all time");
console.table(Object.fromEntries([...models].map(([id, used]) => [id, { answers: used.length, input: sum(used, "input"), output: sum(used, "output"), cost: money(used) }])));

console.log("Latest calls");
console.table(
  calls.slice(0, 10).map((c) => ({
    when: c.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
    model: c.models.map((m) => m.model).join(" + ") || "-",
    outcome: c.outcome, input: sum(c.models, "input"), output: sum(c.models, "output"), thinking: c.thinking ?? "-", cost: c.models.length ? money(c.models) : "?",
  })),
);
console.log("Costs are estimates. Your bill is at https://platform.claude.com");
