import "server-only";
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AiResultSchema, mergeAi, type CaptionResult, type Payload } from "./captions";
import { askGemini, GeminiError } from "./gemini";
import { dayEnds, freeModels, rest, takeTurn } from "./limits";
import { MUSIC, WEARS } from "./look";
import { PERSONALITIES } from "./personalities";
import { readUsage, withinBudget, type UsageEntry } from "./usage";

const claudeKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const geminiKey = () => Boolean(process.env.GEMINI_API_KEY);

/**
 * Free by default. Claude costs money, so it only answers when CAPTION_MODEL names it; a key that
 * happens to be set is never enough.
 */
const MODEL = process.env.CAPTION_MODEL || "gemini-3.5-flash-lite";
const PROVIDER: UsageEntry["provider"] = MODEL.startsWith("gemini") ? "google" : "anthropic";

export const aiEnabled = () => (PROVIDER === "google" ? geminiKey() : claudeKey());
/** Google may use what its free tier receives to improve its products, so the app has to say so. */
export const googleLearns = PROVIDER === "google";

const PAID_ONLY = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB".split(" "));
/** Google's terms don't allow its free tier for users in the EEA, Switzerland or the UK. */
export const aiAllowedIn = (country: string | null) => PROVIDER !== "google" || !country || !PAID_ONLY.has(country);

const SYSTEM = `You direct a one-minute animated film about one WhatsApp chat's year. You get anonymous statistics and the user's choices as JSON, and return a subtitle per scene, a personality and a look.

The stars are two chat bubbles with faces: the user, always green, and the other person (or several in a group). The film is about their connection; the numbers are only the plot. Give it an arc: an opening, highs, a quiet moment, and a warm goodbye. People dislike recaps that could belong to anyone, so make choices that only fit these numbers and this relation, tone and language. Two different chats should not come out alike.

Each scene already shows its number in huge type, and your caption appears as the film's subtitle, spoken by a narrator who is a witty friend of both. So the caption reacts to the stat and never repeats it. Read in order, the captions should feel like one story.

Rules for every caption:
- One line, 3 to 12 words, at most 80 characters.
- No digits, and no counts, hours or dates written as words either, such as "fifty days" or "gyarah baje". The scene shows the real numbers, and a rounded one would be wrong.
- A complete thought that sounds spoken, ending in a full stop, question mark or exclamation mark.
- Speak to the user as "you". Refer to anyone else only by their placeholder, such as {B}, exactly as written. Never use a placeholder for the user, and never guess names or gender.
- No guesses about health, love life, mood, money or fights, and nothing that shames another person. If relation is "work", keep it office-safe.
- If fullYear is false the chat covers only part of the year, so never say "year", "all year" or anything similar. A null in months means the file doesn't reach that month: it's unknown. Never call it silent, quiet or a late start, and never say the chat woke up or came back.
- Be true to the numbers. Shares within 8 points of each other are a close race, not one person doing all the talking.
- No hashtags. At most one emoji in the whole set.

Tone: "funny" is playful, "sweet" is warm without being soppy, "savage" teases the user only, never anyone else, the way a best friend would: about texting habits, with affection. Never say they have no life or no friends, are stupid, or that something broke them.
Language: "hinglish" is everyday Hindi in Latin letters mixed with English, the way friends in India text. Avoid verb forms that assume the user's gender where you can.

Scenes, with what is on screen: opening (title card, the cast waves), total (the cast sits on a hill of messages), split (who talks more, first in people: a seesaw for two, a race for a group), hour (peakHour on a 24-hour clock: a street at that time, one lit building), day (busiest day: it rains messages, they share an umbrella), months (a string of lights with a card per month; message counts for January to December: react to the shape, such as a quiet spell or a late surge), emojis (balloons), streak (days in a row: stepping stones up a hill, a flag on top), starter (who texts first after a quiet spell: they throw a paper plane; when groupSize is above 2 this scene is a row of funny awards for several members instead, so write a line for an awards night and not about who texts first), personality (the film poster), closing (end credits titled "Last Scene", a pun on "last seen", with the line "The chat ends here. The yapping doesn't." already on screen; the cast sits under the moon: a warm goodbye that doesn't repeat that line).

Personalities, pick the one the numbers support best:
${Object.entries(PERSONALITIES).map(([id, p]) => `- ${id}: "${p.name}" (${p.hint})`).join("\n")}

Look:
- film: the title of this chat's film, 1 to 5 words, letters and simple punctuation only, at most 28 characters, in the chosen language. It should sound like a real film and come from the numbers, such as "Still Up, Still Typing" or "Bas Ek Message Aur". No names, and no digits.
- music: the one track that feels like this chat and the film you are making. Choose it last, so it matches your title, personality and captions. Weigh when they talk (late or daytime), how (long messages or quick replies, quiet or busy), topEmojis, relation, tone and language together, and don't decide on one of these alone:
${Object.entries(MUSIC).map(([id, m]) => `  - ${id}: ${m.hint}`).join("\n")}
- tint: the other person's colour. Match the mood: pink for partners, sun or coral for loud chats, lilac or sky for calm ones.
- youWear, theyWear: something each wears that hints at this chat, such as a nightcap for night owls, glasses for long messages, headphones for lots of media, a party hat for weekends, a crown for whoever leads. Different from each other, only from: ${WEARS.join(", ")}.
- motion: calm for sweet or slow chats, bouncy for playful ones, snappy for fast or savage ones.
- lead: the single most remarkable stat, shown first. Judge what is unusual, not just what is large.`;

// Google lists the schema keywords it accepts, and $schema isn't one of them.
const { $schema: _, ...ANSWER_SCHEMA } = z.toJSONSchema(AiResultSchema);

type Reply = { text: string; declined: boolean } & Pick<UsageEntry, "models" | "thinking">;
type Log = (entry: UsageEntry) => void;

export interface Written {
  result: CaptionResult | null;
  /** Set when AI had no room. `back` is when it has, if that's not within a minute or two. */
  busy?: { back: number | null };
}

/** The same question gets the same key, until the instructions change. */
export const questionKey = (payload: Payload) => createHash("sha256").update(SYSTEM).update(JSON.stringify(ANSWER_SCHEMA)).update(JSON.stringify(payload)).digest("hex");

/** Writes the film's captions. Never throws: without an answer the film uses ready-made ones. */
export async function aiCaptions(payload: Payload, log: Log): Promise<Written> {
  const user = JSON.stringify(payload);
  if (PROVIDER === "anthropic") {
    if (!(await withinBudget())) {
      console.log("[AI usage] not used: today's limit is reached. Raise AI_DAILY_LIMIT to allow more");
      return { result: null, busy: { back: null } };
    }
    const answer = await attempt(() => askClaude(user), log).catch(() => null);
    return { result: answer && mergeAi(payload, answer), ...(!answer && { busy: { back: null } }) };
  }

  // The browser waits 40 seconds, and an answer takes about 10.
  const end = Date.now() + 33_000;
  let daily = 0;
  let tries = 0;
  const models = freeModels(MODEL);
  for (let round = 0; round < 2; round++) {
    daily = 0;
    let soon = false;
    for (const model of models) {
      const left = end - Date.now();
      if (tries >= 3 || left < 9000) break;
      const turn = await takeTurn(model);
      if (turn !== "free") {
        if (turn === "minute") soon = true;
        else daily++;
        continue;
      }
      tries++;
      try {
        const answer = await attempt(() => askGemini({ model, system: SYSTEM, user, schema: ANSWER_SCHEMA, timeout: Math.min(18_000, left) }), log);
        if (answer) return { result: mergeAi(payload, answer) };
      } catch (e) {
        if (!(e instanceof GeminiError)) continue;
        if (e.limit) {
          await rest(model, e.limit);
          if (e.limit.daily) daily++;
          else soon = true;
        } else if (e.status === 400 || e.status === 401 || e.status === 403) break; // A wrong key is wrong for every model.
      }
    }
    // A new minute brings new turns. The loading screen has enough to say for a short wait.
    const wait = 60_000 - (Date.now() % 60_000) + 300;
    if (!soon || round || wait > 15_000 || end - Date.now() - wait < 12_000) break;
    await new Promise((r) => setTimeout(r, wait));
  }
  return { result: null, busy: { back: daily === models.length ? dayEnds() : null } };
}

/** One call to one model, always logged. null when the answer can't be used. */
async function attempt(ask: () => Promise<Reply>, log: Log) {
  const start = Date.now();
  const note = (entry: Pick<UsageEntry, "outcome" | "models" | "thinking" | "error">) =>
    log({ createdAt: new Date(start), provider: PROVIDER, seconds: (Date.now() - start) / 1000, ...entry });
  let reply: Reply;
  try {
    reply = await ask();
  } catch (e) {
    const status = e instanceof Anthropic.APIError || e instanceof GeminiError ? e.status : undefined;
    const why = e instanceof GeminiError && e.limit ? (e.limit.daily ? "daily limit" : "minute limit") : undefined;
    note({ outcome: "failed", models: [], thinking: null, error: e instanceof Error ? [e.name, status, why].filter(Boolean).join(" ") : "unknown" });
    throw e;
  }
  const answer = reply.declined ? null : readAnswer(reply.text);
  note({ outcome: reply.declined ? "declined" : answer ? "ok" : "unusable", models: reply.models, thinking: reply.thinking });
  return answer;
}

async function askClaude(user: string): Promise<Reply> {
  const client = new Anthropic({ timeout: 25_000, maxRetries: 1 });
  // Haiku has no server-side fallback for declined requests.
  const fallback = MODEL.includes("haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const };
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 6000,
    system: SYSTEM,
    messages: [{ role: "user", content: user }],
    output_config: { effort: "low", format: betaZodOutputFormat(AiResultSchema) },
    ...fallback,
  });
  // If a fallback model took over, only what comes after the switch is a complete answer.
  const text = response.content.slice(response.content.findLastIndex((b) => b.type === "fallback") + 1).map((b) => (b.type === "text" ? b.text : "")).join("");
  return { text, declined: response.stop_reason === "refusal", ...readUsage(response) };
}

function readAnswer(text: string) {
  try {
    return AiResultSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null; // Cut short.
  }
}
