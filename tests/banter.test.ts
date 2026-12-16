import { describe, expect, it } from "vitest";
import { banter } from "../src/lib/banter";
import { parseChat } from "../src/lib/parser";
import { sampleChat } from "../src/lib/sample";
import { computeStats } from "../src/lib/stats";

describe("loading chat", () => {
  it.each(["english", "hinglish"] as const)("takes turns, names nobody and fits a bubble: %s", (language) => {
    for (const kind of ["duo", "group"] as const) {
      const stats = computeStats(parseChat(sampleChat(kind)).messages, {})!;
      const lines = banter(stats, language);
      expect(lines.length).toBeGreaterThanOrEqual(10);
      lines.forEach((l, i) => {
        expect(l.mine).toBe(i % 2 === 1);
        expect(l.text.length).toBeLessThanOrEqual(58);
        for (const p of stats.people) for (const part of p.key.split(" ")) if (part.length > 3) expect(l.text).not.toContain(part);
      });
      // Each line is also its key on screen.
      expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
    }
  });
});
