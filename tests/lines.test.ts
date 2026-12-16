import { describe, expect, it } from "vitest";
import { LANGUAGES, TONES, templateCaptions } from "../src/lib/captions";
import { MORE } from "../src/lib/more-lines";
import { parseChat } from "../src/lib/parser";
import { sampleChat } from "../src/lib/sample";
import { computeStats } from "../src/lib/stats";
import { buildPayload } from "../src/lib/story";

describe("ready-made captions", () => {
  it("follow the same rules as AI's", () => {
    for (const sets of Object.values(MORE)) for (const [key, tones] of Object.entries(sets)) for (const line of Object.values(tones).flat()) {
      expect(line.length, line).toBeLessThanOrEqual(80);
      expect(line, line).toMatch(/[.?!]$/);
      expect(line, line).not.toMatch(/\d|\{(?!B\})/);
      if (line.includes("{B}")) expect(["splitOther", "starterOther"], line).toContain(key);
      if (/opening(Part)/.test(key)) expect(line, line).not.toMatch(/\b(year|saal)\b/i);
    }
  });
  it("vary between chats and stay the same for one", () => {
    const stats = computeStats(parseChat(sampleChat("duo")).messages, {})!;
    for (const language of LANGUAGES) for (const tone of TONES) {
      const p = buildPayload(stats, "Aarav Mehta", { relation: "friend", tone, language });
      expect(templateCaptions(p)).toEqual(templateCaptions(p));
      const totals = new Set(Array.from({ length: 12 }, (_, i) => templateCaptions({ ...p, total: p.total + i }).captions.total));
      expect(totals.size).toBe(tone === "funny" ? 3 : 2);
      for (const line of Object.values(templateCaptions(p).captions)) expect(line).toBeTruthy();
    }
  });
});
