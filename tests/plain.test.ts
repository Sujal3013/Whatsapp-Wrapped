import { describe, expect, it } from "vitest";
import { PayloadSchema } from "../src/lib/captions";
import { parseChat } from "../src/lib/parser";
import { inPlainWords, TOLD } from "../src/lib/plain";
import { sampleChat } from "../src/lib/sample";
import { computeStats } from "../src/lib/stats";
import { buildPayload } from "../src/lib/story";

describe("what the AI gets, in plain words", () => {
  it("covers everything that is sent", () => {
    expect(Object.keys(TOLD).sort()).toEqual(Object.keys(PayloadSchema.shape).sort());
  });
  it.each(["duo", "group"] as const)("is short, readable and names nobody: %s", (kind) => {
    const stats = computeStats(parseChat(sampleChat(kind)).messages, {})!;
    const lines = inPlainWords(buildPayload(stats, "Aarav Mehta", { relation: kind === "duo" ? "friend" : "group", tone: "funny", language: "english" }));
    const all = lines.map((l) => `${l.title}: ${l.text}`).join("\n");
    expect(new Set(lines.map((l) => l.title))).toEqual(new Set(Object.values(TOLD)));
    expect(all).not.toMatch(/[{}"_]|null|undefined|NaN|true|false/);
    for (const l of lines) expect(l.text.length).toBeLessThanOrEqual(52);
    for (const p of stats.people) expect(all).not.toContain(p.key.split(" ")[0]);
  });
});
