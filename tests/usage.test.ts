import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { readUsage } = await import("../src/lib/usage");

const tokens = (input_tokens: number, output_tokens: number) => ({ input_tokens, output_tokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
const read = (model: string, usage: object) => readUsage({ model, usage } as Parameters<typeof readUsage>[0]);

describe("usage", () => {
  it("prices a normal call", () => {
    const { models, thinking } = read("claude-opus-5-5", { ...tokens(3000, 800), iterations: null, output_tokens_details: { thinking_tokens: 500 } });
    expect(thinking).toBe(500);
    expect(models).toEqual([{ model: "claude-opus-5-5", input: 3000, output: 800, usd: expect.closeTo(0.028, 6) }]);
  });
  it("counts both models when a fallback answers", () => {
    const { models } = read("claude-opus-4-8", {
      ...tokens(3000, 400),
      iterations: [{ type: "message", model: "claude-opus-5-5", ...tokens(3000, 0) }, { type: "fallback_message", model: "claude-opus-4-8", ...tokens(3000, 400) }],
    });
    expect(models.map((m) => m.model)).toEqual(["claude-opus-5-5", "claude-opus-4-8"]);
    expect(models[1].usd).toBeCloseTo(0.025, 6);
  });
  it("still counts tokens for a model with no known price", () => {
    expect(read("some-new-model", tokens(10, 5)).models).toEqual([{ model: "some-new-model", input: 10, output: 5, usd: null }]);
  });
});
