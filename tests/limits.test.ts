import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../src/lib/db", () => ({ database: async () => null }));
const { dayEnds, fairShare, freeModels, limitHeaders, rest, takeTurn } = await import("../src/lib/limits");
const { readLimit } = await import("../src/lib/gemini");

const NOW = Date.UTC(2026, 11, 16, 10, 0, 5);
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe("free limits", () => {
  it("ends the day at midnight in California, in winter and summer", () => {
    expect(new Date(dayEnds(NOW)).toISOString()).toBe("2026-12-17T08:00:00.000Z");
    expect(new Date(dayEnds(Date.UTC(2026, 6, 1, 6, 59))).toISOString()).toBe("2026-07-01T07:00:00.000Z");
  });
  it("never goes over a minute's turns, and opens again the next minute", async () => {
    const m = "gemini-3.8-flash";
    const turns = await Promise.all(Array.from({ length: 9 }, () => takeTurn(m)));
    expect(turns.filter((t) => t === "free")).toHaveLength(4);
    expect(turns.filter((t) => t === "minute")).toHaveLength(5);
    vi.setSystemTime(NOW + 60_000);
    expect(await takeTurn(m)).toBe("free");
  });
  it("stops at the day's turns", async () => {
    let free = 0;
    for (let i = 0; i < 40; i++) {
      vi.setSystemTime(NOW + i * 60_000);
      if ((await takeTurn("gemini-3.6-flash")) === "free") free++;
    }
    expect(free).toBe(18);
    expect(await takeTurn("gemini-3.6-flash")).toBe("day");
  });
  it("believes Google over its own count", async () => {
    await rest("gemini-3.1-flash-lite", { daily: false, retryMs: 30_000 });
    expect(await takeTurn("gemini-3.1-flash-lite")).toBe("minute");
    vi.setSystemTime(NOW + 61_000);
    expect(await takeTurn("gemini-3.1-flash-lite")).toBe("free");
    await rest("gemini-3.1-flash-lite", { daily: true, retryMs: null });
    vi.setSystemTime(NOW + 5 * 3_600_000);
    expect(await takeTurn("gemini-3.1-flash-lite")).toBe("day");
  });
  it("reads a limit reply, whatever is missing from it", () => {
    const body = (quotaId: string) => ({ error: { details: [{ violations: [{ quotaId }] }, { retryDelay: "23.4s" }] } });
    expect(readLimit(body("GenerateRequestsPerDayPerProjectPerModel-FreeTier"))).toEqual({ daily: true, retryMs: 23_400 });
    expect(readLimit(body("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"))).toEqual({ daily: false, retryMs: 23_400 });
    expect(readLimit(null)).toEqual({ daily: false, retryMs: null });
  });
  it("says how many turns are left, and when they come back", () => {
    const hour = String(Math.ceil(NOW / 1000) + 3600);
    expect(limitHeaders(fairShare.look("c"))).toEqual({ "X-RateLimit-Limit": "15", "X-RateLimit-Remaining": "15", "X-RateLimit-Reset": hour });
    for (let i = 0; i < 3; i++) fairShare.take("c");
    expect(limitHeaders(fairShare.look("c"))["X-RateLimit-Remaining"]).toBe("12");
    for (let i = 0; i < 30; i++) fairShare.take("c");
    expect(limitHeaders(fairShare.look("c"))["X-RateLimit-Remaining"]).toBe("0");
    vi.setSystemTime(NOW + 3_601_000);
    expect(fairShare.take("c").remaining).toBe(14);
  });
  it("shares fairly between addresses, and tries the wanted model first", () => {
    expect(Array.from({ length: 20 }, () => fairShare.take("a").ok).filter(Boolean)).toHaveLength(15);
    expect(fairShare.take("b").ok).toBe(true);
    expect(freeModels("gemini-3.6-flash")).toEqual(["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"]);
  });
});
