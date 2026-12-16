import { YEAR } from "./config";
import type { Message } from "./parser";

export interface PersonStats {
  key: string;
  count: number;
  share: number;
  emojis: number;
  night: number;
  morning: number;
  media: number;
  avgWords: number;
}

export interface Stats {
  total: number;
  from: number;
  to: number;
  perDay: number;
  activeDays: number;
  people: PersonStats[];
  hours: number[];
  /** January first. The emoji is the one that stands out that month, not just the overall favourite. */
  months: { count: number; emoji: string | null }[];
  peakHour: number;
  nightShare: number;
  weekendShare: number;
  busiest: { day: number; count: number };
  streak: number;
  topEmojis: { emoji: string; count: number }[];
  topWords: { word: string; count: number }[];
  /** Who sends the first message after a quiet spell, most often first. */
  starters: { key: string; share: number }[];
  starts: number;
  medianReplyMinutes: number | null;
  media: number;
  avgWords: number;
}

const DAY = 86_400_000;
const QUIET = 6 * 3_600_000;

const STOP = new Set(
  `the and for are but not you your yours all any can had has have her his him she was one our out day get got how man new now old see two way who did its let put say too use that this with from they them then than there their what when where which while will would could should about after again been before being both down each even every here into just like make made more most much need only other over really same some still such take tell thing think through under until very want well were whose why yes yeah yep nope okay haan haa han nahi nahin nhi nai hai hain tha thi the kya kyu kyun kyon kaise kab kaha kahan koi kuch kuchh mai main mein mera meri mere tera teri tere tum tumhe tumhara tu tujhe mujhe hum humko apna apni apne aap aapka aapko bhi abhi aur agar par pe per toh woh wahi yeh yahi iska uska isko usko unko inko karo karna karke kar kara kiya kiye raha rahi rahe rha rhi rhe hoga hogi hua hui gaya gayi gya gyi jaa jaana jana wala wali wale bas phir fir lekin matlab sab sabko don't doesn't didn't isn't can't won't i'm i'll i've it's that's dont doesnt didnt cant wont im ill ive thats http https www com also going come know good time back`.split(/\s+/),
);

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
const PICTO = /\p{Extended_Pictographic}/u;
const dayOf = (t: number) => Math.floor(t / DAY);

function emojisIn(text: string): string[] {
  if (!PICTO.test(text)) return [];
  const found: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    if (PICTO.test(segment) && !/^[\d#*©®™]/.test(segment)) {
      found.push(segment.replace(/[\u{1F3FB}-\u{1F3FF}]/gu, ""));
    }
  }
  return found;
}

const bump = <K>(map: Map<K, number>, key: K, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
const top = <K>(map: Map<K, number>, n: number) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

/** The emoji used far more than usual that month. A handful of uses is too few to mean anything. */
function standout(month: Map<string, number>, year: Map<string, number>): string | null {
  const monthTotal = [...month.values()].reduce((a, b) => a + b, 0);
  const yearTotal = [...year.values()].reduce((a, b) => a + b, 0);
  const surprise = ([emoji, count]: [string, number]) => {
    const expected = (year.get(emoji)! / yearTotal) * monthTotal;
    return (count - expected) / Math.sqrt(expected);
  };
  return [...month].filter(([, count]) => count >= 3).sort((a, b) => surprise(b) - surprise(a) || b[1] - a[1])[0]?.[0] ?? null;
}

/** `rename` maps saved names to final names; people given the same final name are merged. */
export function computeStats(all: Message[], rename: Record<string, string>): Stats | null {
  const from = Date.UTC(YEAR, 0, 1);
  const to = Date.UTC(YEAR + 1, 0, 1);
  const messages = all.filter((m) => m.t >= from && m.t < to).sort((a, b) => a.t - b.t);
  if (!messages.length) return null;

  const people = new Map<string, PersonStats & { words: number; texts: number }>();
  const hours = Array<number>(24).fill(0);
  const days = new Map<number, number>();
  const months = Array.from({ length: 12 }, () => ({ count: 0, emojis: new Map<string, number>() }));
  const emojis = new Map<string, number>();
  const words = new Map<string, number>();
  const starts = new Map<string, number>();
  const replies: number[] = [];
  let weekend = 0;
  let media = 0;

  const nameParts = new Set(
    Object.entries(rename)
      .flat()
      .flatMap((n) => n.toLowerCase().split(/[^\p{L}]+/u))
      .filter(Boolean),
  );

  let prev: Message | null = null;
  for (const m of messages) {
    const key = rename[m.sender] ?? m.sender;
    let p = people.get(key);
    if (!p) {
      p = { key, count: 0, share: 0, emojis: 0, night: 0, morning: 0, media: 0, avgWords: 0, words: 0, texts: 0 };
      people.set(key, p);
    }
    const date = new Date(m.t);
    const hour = date.getUTCHours();
    p.count++;
    hours[hour]++;
    const month = months[date.getUTCMonth()];
    month.count++;
    bump(days, dayOf(m.t));
    if (hour < 5) p.night++;
    else if (hour < 9) p.morning++;
    if (date.getUTCDay() % 6 === 0) weekend++;
    if (m.kind === "media") {
      p.media++;
      media++;
    }
    if (m.kind === "text") {
      p.texts++;
      for (const e of emojisIn(m.text)) {
        p.emojis++;
        bump(emojis, e);
        bump(month.emojis, e);
      }
      // Links, emails, phone numbers and codes never reach the word cloud.
      const tokens = m.text.split(/\s+/).filter(Boolean);
      p.words += tokens.length;
      for (const token of tokens) {
        if (/[\d@/\\]|www\./.test(token)) continue;
        const word = token.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, "");
        if (word.length < 3 || word.length > 16 || STOP.has(word) || nameParts.has(word)) continue;
        bump(words, word);
      }
    }
    if (!prev || m.t - prev.t >= QUIET) bump(starts, key);
    else if ((rename[prev.sender] ?? prev.sender) !== key) replies.push((m.t - prev.t) / 60_000);
    prev = m;
  }

  const total = messages.length;
  const first = messages[0].t;
  const last = messages[total - 1].t;
  const sortedDays = [...days.keys()].sort((a, b) => a - b);
  let streak = 1;
  for (let i = 1, run = 1; i < sortedDays.length; i++) {
    run = sortedDays[i] === sortedDays[i - 1] + 1 ? run + 1 : 1;
    streak = Math.max(streak, run);
  }
  const [busyDay, busyCount] = top(days, 1)[0];
  const startTotal = [...starts.values()].reduce((a, b) => a + b, 0);
  replies.sort((a, b) => a - b);

  const list = [...people.values()].sort((a, b) => b.count - a.count);
  const textTotal = list.reduce((n, p) => n + p.texts, 0);
  const wordTotal = list.reduce((n, p) => n + p.words, 0);

  return {
    total,
    from: first,
    to: last,
    perDay: Math.max(1, Math.round(total / (dayOf(last) - dayOf(first) + 1))),
    activeDays: days.size,
    people: list.map(({ words: w, texts, ...p }) => ({
      ...p,
      share: Math.round((p.count / total) * 100),
      avgWords: texts ? w / texts : 0,
    })),
    hours,
    months: months.map((m) => ({ count: m.count, emoji: standout(m.emojis, emojis) })),
    peakHour: hours.indexOf(Math.max(...hours)),
    nightShare: Math.round((hours.slice(0, 5).reduce((a, b) => a + b, 0) / total) * 100),
    weekendShare: Math.round((weekend / total) * 100),
    busiest: { day: busyDay * DAY, count: busyCount },
    streak,
    topEmojis: top(emojis, 5).map(([emoji, count]) => ({ emoji, count })),
    topWords: top(words, 14).filter(([, c]) => c > 2).map(([word, count]) => ({ word, count })),
    starters: top(starts, 5).map(([key, n]) => ({ key, share: Math.round((n / startTotal) * 100) })),
    starts: startTotal,
    medianReplyMinutes: replies.length > 10 ? Math.round(replies[replies.length >> 1]) : null,
    media,
    avgWords: textTotal ? Math.round((wordTotal / textTotal) * 10) / 10 : 0,
  };
}
