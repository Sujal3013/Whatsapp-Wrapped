import { after, NextResponse } from "next/server";
import { aiAllowedIn, aiCaptions, aiEnabled, questionKey, type Written } from "@/lib/ai";
import { PayloadSchema, templateCaptions } from "@/lib/captions";
import { knownAnswer, saveWrapped } from "@/lib/db";
import { fairShare, limitHeaders, requests } from "@/lib/limits";
import { recordUsage } from "@/lib/usage";

export const maxDuration = 60;

/** Only this site's own pages may use the free AI allowance. Browsers always say where a request is from. */
function fromHere(request: Request) {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!fromHere(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const asked = requests.take(ip);
  if (!asked.ok) {
    const wait = Math.ceil((asked.reset - Date.now()) / 1000);
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { ...limitHeaders(asked), "Retry-After": String(wait) } });
  }
  const body = await request.text();
  if (body.length > 4000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = PayloadSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid stats" }, { status: 400 });

  const key = questionKey(parsed.data);
  const known = aiEnabled() ? await knownAnswer(key) : null;
  if (known) {
    console.log("[AI usage] not needed: the same question was answered before");
    return NextResponse.json(known, { headers: limitHeaders(fairShare.look(ip)) });
  }

  let written: Written = { result: null };
  let keep = true;
  if (!aiEnabled()) console.log("[AI usage] not used: no API key is set for the chosen model");
  else if (!aiAllowedIn(request.headers.get("x-vercel-ip-country"))) console.log("[AI usage] not used: Google's free tier isn't allowed in this country");
  else if (!fairShare.take(ip).ok) {
    console.log("[AI usage] not used: many films from one address this hour");
    written = { result: null, busy: { back: fairShare.look(ip).reset } };
    keep = false; // Or one script could fill the free database.
  } else {
    written = await aiCaptions(parsed.data, (entry) => after(() => recordUsage(entry)));
    if (written.busy) console.log(`[AI usage] no free turn${written.busy.back ? " until " + new Date(written.busy.back).toISOString() : " right now"}, so this film uses ready-made captions`);
  }
  const result = written.result ?? templateCaptions(parsed.data);
  if (keep) after(() => saveWrapped(parsed.data, result, key));
  return NextResponse.json({ ...result, busy: written.busy }, { headers: limitHeaders(fairShare.look(ip)) });
}
