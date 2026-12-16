import { after, NextResponse } from "next/server";
import { aiAllowedIn, aiCaptions, aiEnabled } from "@/lib/ai";
import { PayloadSchema, templateCaptions } from "@/lib/captions";
import { saveWrapped } from "@/lib/db";
import { recordUsage, withinBudget } from "@/lib/usage";

export const maxDuration = 60;

// Per server instance, so it slows abuse rather than stopping it; withinBudget caps the total cost.
// Not lower, because many phones on one mobile network can share an address.
const HOURLY_LIMIT = 30;
const hits = new Map<string, { count: number; until: number }>();

function allowed(ip: string) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const hit = hits.get(ip);
  if (!hit || hit.until < now) {
    hits.set(ip, { count: 1, until: now + 3_600_000 });
    return true;
  }
  return ++hit.count <= HOURLY_LIMIT;
}

export async function POST(request: Request) {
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

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  let result = templateCaptions(parsed.data);
  if (!aiEnabled()) console.log("[AI usage] not used: no API key is set for the chosen model");
  else if (!aiAllowedIn(request.headers.get("x-vercel-ip-country"))) console.log("[AI usage] not used: Google's free tier isn't allowed in this country");
  else if (!allowed(ip)) console.log(`[AI usage] not used: over ${HOURLY_LIMIT} films in an hour from one address`);
  else if (!(await withinBudget())) console.log("[AI usage] not used: today's limit is reached. Raise AI_DAILY_LIMIT to allow more");
  else {
    try {
      result = (await aiCaptions(parsed.data, (entry) => after(() => recordUsage(entry)))) ?? result;
    } catch (e) {
      console.error("AI captions failed, using templates:", e instanceof Error ? `${e.name}: ${e.message}` : e);
    }
  }
  after(() => saveWrapped(parsed.data, result));
  return NextResponse.json(result);
}
