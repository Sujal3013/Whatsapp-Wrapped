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
  constructor(public status: number, message: string) {
    super(message);
    this.name = "GeminiError";
  }
}

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";

/** Asks Gemini for JSON that follows `schema`. */
export async function askGemini(o: { model: string; system: string; user: string; schema: object }) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: o.system }] },
    contents: [{ role: "user", parts: [{ text: o.user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: o.schema, maxOutputTokens: 6000, thinkingConfig: { thinkingLevel: "MEDIUM" } },
  });
  let response: Response;
  for (let attempt = 0; ; attempt++) {
    response = await fetch(`${BASE}/v1beta/models/${encodeURIComponent(o.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body,
      signal: AbortSignal.timeout(18_000),
    });
    // Busy servers are worth one more try. A used-up free limit (429) isn't.
    if (response.status < 500 || attempt) break;
    await new Promise((r) => setTimeout(r, 800));
  }
  if (!response.ok) {
    const reason = await response.json().then((j) => String(j?.error?.message ?? ""), () => "");
    throw new GeminiError(response.status, response.status === 429 ? `free limit reached. ${reason}` : reason);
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
