import { EXPORT_LIMIT, YEAR } from "./config";
import type { Message } from "./parser";

export interface Span {
  /** Start of coverage, or null when it probably reaches back to 1 January or earlier. */
  from: number;
  fullYear: boolean;
  estimate: boolean;
}

export interface Coverage {
  uploaded: "withMedia" | "withoutMedia";
  to: number;
  withoutMedia: Span;
  withMedia: Span;
  /** The upload probably lost older 2026 messages to WhatsApp's limit. */
  cutOff: boolean;
  /** Starts after January but is far below the limit, so the chat itself probably began then. */
  startsLate: boolean;
}

const DAY = 86_400_000;
const JAN1 = Date.UTC(YEAR, 0, 1);
/** The limits aren't exact, so treat anything close as having hit them. */
const NEAR = 0.95;

export function getCoverage(messages: Message[], uploadedWithMedia: boolean): Coverage {
  const first = messages[0].t;
  const last = messages[messages.length - 1].t;
  const count = messages.length;
  const span = (from: number, estimate: boolean): Span => ({
    from: Math.max(from, JAN1),
    fullYear: from < JAN1 + 7 * DAY,
    estimate,
  });

  const limit = uploadedWithMedia ? EXPORT_LIMIT.withMedia : EXPORT_LIMIT.withoutMedia;
  const hitLimit = count >= limit * NEAR;
  const uploaded = span(first, false);
  let other: Span;
  if (uploadedWithMedia) {
    const days = Math.max(1, (last - first) / DAY);
    const reach = last - (EXPORT_LIMIT.withoutMedia / (count / days)) * DAY;
    other = hitLimit ? span(Math.min(reach, first), true) : uploaded;
  } else {
    const index = count - EXPORT_LIMIT.withMedia;
    other = index > 0 ? span(messages[index].t, true) : uploaded;
  }

  return {
    uploaded: uploadedWithMedia ? "withMedia" : "withoutMedia",
    to: last,
    withMedia: uploadedWithMedia ? uploaded : other,
    withoutMedia: uploadedWithMedia ? other : uploaded,
    cutOff: hitLimit && !uploaded.fullYear,
    startsLate: !hitLimit && !uploaded.fullYear,
  };
}
