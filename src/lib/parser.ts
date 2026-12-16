export type Kind = "text" | "media" | "deleted";
export type DateOrder = "DMY" | "MDY" | "YMD";

export interface Message {
  /** Wall-clock time from the export, stored as if it were UTC so day maths ignores time zones. */
  t: number;
  sender: string;
  kind: Kind;
  text: string;
  /** Name of an attached picture or sticker, in lower case. */
  file?: string;
}

export interface ParsedChat {
  messages: Message[];
  order: DateOrder;
  /** True when 05/12 could be May or December and nothing in the file settles it. */
  orderAmbiguous: boolean;
  /** The text refers to attached files, so it came from a "with media" export. */
  mentionsAttachments: boolean;
}

const DATE = String.raw`(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?: ?([ap])\.? ?m\.?)?`;
const IPHONE = new RegExp(`^\\[${DATE},? ${TIME}\\] (.*)$`, "i");
const ANDROID = new RegExp(`^${DATE},? ${TIME} - (.*)$`, "i");

const MEDIA =
  /^(<media omitted>|(image|video|audio|sticker|gif|document|contact card|video note|voice message|photo) omitted|.* document omitted|<attached: .+>|.+ \(file attached\))/i;
const ATTACHED = /<attached: .+>|\(file attached\)/i;
/** WhatsApp's own file names, so this works whatever language the words around them are in. */
const FILE = /(?:<attached: ([^<>\n]+\.(?:webp|jpe?g|png))>|^([^\n]+\.(?:webp|jpe?g|png)) \(file attached\)|\b((?:STK|IMG)-\d{8}-WA\d+\.(?:webp|jpe?g|png)|\d+-(?:STICKER|PHOTO)-[\d-]+\.(?:webp|jpe?g|png)))/i;
const DELETED = /^(this message was deleted|you deleted this message|this message was deleted by admin.*)\.?$/i;
const EDITED = /\s*<this message was edited>\s*$/i;
const SYSTEM_SENDER =
  /(changed (the|this|to)|created (group|this)|\badded\b|\bremoved\b|joined using|end-to-end encrypted|security code|pinned a message)/i;
const SYSTEM_TEXT =
  /^(missed (voice|video) call|(voice|video) call|messages and calls are end-to-end encrypted|you('re| are) now an admin|null$)/i;

const INVISIBLE = /[‎‏‪-‮⁦-⁩﻿]/g;

interface Raw {
  d: [number, number, number];
  secs: number;
  sender: string;
  text: string;
  marked: boolean;
}

export function parseChat(input: string, forceOrder?: DateOrder): ParsedChat {
  const raws: Raw[] = [];
  const dates: [number, number, number][] = [];
  let current: Raw | null = null;

  for (const original of input.split(/\r?\n/)) {
    const line = original.replace(INVISIBLE, "").replace(/[  ]/g, " ");
    const m = IPHONE.exec(line) ?? ANDROID.exec(line);
    if (!m) {
      if (current) current.text += "\n" + line;
      continue;
    }
    const d: [number, number, number] = [+m[1], +m[2], +m[3]];
    let hour = +m[4];
    const half = m[7]?.toLowerCase();
    if (half) hour = (hour % 12) + (half === "p" ? 12 : 0);
    dates.push(d);
    current = null;

    const split = /^(.{1,120}?):(?: (.*)|$)/.exec(m[8]);
    if (!split || SYSTEM_SENDER.test(split[1])) continue;
    current = {
      d,
      secs: hour * 3600 + +m[5] * 60 + +(m[6] ?? 0),
      sender: split[1].trim(),
      text: split[2] ?? "",
      // iPhone puts an invisible mark before text WhatsApp wrote itself.
      marked: /: ‎/.test(original),
    };
    raws.push(current);
  }

  const { order, ambiguous } = forceOrder
    ? { order: forceOrder, ambiguous: false }
    : detectOrder(dates);

  const messages: Message[] = [];
  let mentionsAttachments = false;
  for (const r of raws) {
    const t = toTime(r.d, order);
    if (t === null) continue;
    const text = r.text.replace(EDITED, "").trim();
    if (ATTACHED.test(text)) mentionsAttachments = true;
    const named = FILE.exec(text);
    const file = named?.[1] ?? named?.[2] ?? named?.[3];
    let kind: Kind = "text";
    if (MEDIA.test(text)) kind = "media";
    else if (DELETED.test(text)) kind = "deleted";
    else if (SYSTEM_TEXT.test(text)) continue;
    else if (r.marked && !/^poll:/i.test(text)) continue;
    messages.push({
      t: t + r.secs * 1000,
      sender: r.sender,
      kind,
      text: kind === "text" ? text : "",
      ...(file && { file: file.trim().toLowerCase() }),
    });
  }
  return { messages, order, orderAmbiguous: ambiguous, mentionsAttachments };
}

function toTime([a, b, c]: [number, number, number], order: DateOrder): number | null {
  const [y, mo, d] = order === "YMD" ? [a, b, c] : order === "DMY" ? [c, b, a] : [c, a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y < 100 ? 2000 + y : y, mo - 1, d);
}

function detectOrder(dates: [number, number, number][]): { order: DateOrder; ambiguous: boolean } {
  let dayFirst = 0;
  let monthFirst = 0;
  for (const [a, b] of dates) {
    if (a > 31) return { order: "YMD", ambiguous: false };
    if (a > 12) dayFirst++;
    if (b > 12) monthFirst++;
  }
  if (dayFirst !== monthFirst) {
    return { order: dayFirst > monthFirst ? "DMY" : "MDY", ambiguous: false };
  }
  // Every date reads both ways, so prefer the reading that keeps the chat in order.
  const jumps = (order: DateOrder) => {
    let back = 0;
    let last = -Infinity;
    for (const d of dates) {
      const t = toTime(d, order) ?? 0;
      if (t < last) back++;
      last = t;
    }
    return back;
  };
  const dmy = jumps("DMY");
  const mdy = jumps("MDY");
  if (dmy !== mdy) return { order: dmy < mdy ? "DMY" : "MDY", ambiguous: false };
  const sameEitherWay = dates.every(([a, b]) => a === b);
  return { order: "DMY", ambiguous: dates.length > 0 && !sameEitherWay };
}
