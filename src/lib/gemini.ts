import "server-only";
import { priced, type ModelUse } from "./usage";

/** The parts of Google's answer this app reads. https://aistudio.google.com/api-reference/generate-content */
interface Answer {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
}
export class GeminiError extends Error {
  constructor(public status: number, message: string, /** Set when a free limit is reached. */ public limit?: { daily: boolean; retryMs: number | null }) {
    super(message);
    this.name = "GeminiError";
  }
}

/** Reads what Google says about a limit. The details aren't documented, so anything may be missing. */
export function readLimit(body: unknown): { daily: boolean; retryMs: number | null } {
  const text = JSON.stringify(body ?? "");
  const wait = /"retryDelay":"([\d.]+)s"/.exec(text) ?? /retry in ([\d.]+)s/i.exec(text);
  return { daily: /per_?\s?day/i.test(text), retryMs: wait ? Math.ceil(Number(wait[1]) * 1000) : null };
}

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";

/** Asks Gemini for JSON that follows `schema`. */
export async function askGemini(o: { model: string; system: string; user: string; schema: object; timeout: number }) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: o.system }] },
    contents: [{ role: "user", parts: [{ text: o.user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: o.schema, maxOutputTokens: 6000, thinkingConfig: { thinkingLevel: "MEDIUM" } },
  });
  const response = await fetch(`${BASE}/v1beta/models/${encodeURIComponent(o.model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body,
    signal: AbortSignal.timeout(o.timeout),
  });
  if (!response.ok) {
    const told = await response.json().catch(() => null);
    throw new GeminiError(response.status, String(told?.error?.message ?? "").slice(0, 200), response.status === 429 ? readLimit(told) : undefined);
  }
  const answer: Answer = await response.json();
  const first = answer.candidates?.[0];
  const use = answer.usageMetadata;
  const thinking = use?.thoughtsTokenCount ?? 0;
  const models: ModelUse[] = use ? [priced(o.model, use.promptTokenCount ?? 0, (use.candidatesTokenCount ?? 0) + thinking)] : [];
  const declined = !!answer.promptFeedback?.blockReason || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(first?.finishReason ?? "");
  const text = (first?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  return { text, declined, models, thinking };
}
