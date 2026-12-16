import { PayloadSchema, type CaptionResult, type Language, type Payload, type Relation, type Tone } from "./captions";
import { YEAR } from "./config";
import { PERSONALITIES, PERSONALITY_EMOJI } from "./personalities";
import type { PersonStats, Stats } from "./stats";

export interface Person {
  name: string;
  you: boolean;
  /** Place among the others, which decides their colour. */
  n: number;
}

/** What a scene says. How it is staged is decided in scene.ts. */
export interface Slide {
  id:
    | "opening" | "total" | "split" | "hour" | "day" | "months" | "emojis" | "stickers" | "words" | "streak"
    | "starter" | "awards" | "photos" | "personality" | "summary";
  chatTitle: string;
  members: Person[];
  label: string;
  big?: string;
  sub?: string;
  number?: number;
  people?: (Person & { share: number })[];
  rows?: { label: string; value: string; person?: Person }[];
  hours?: number[];
  months?: { label: string; count: number; emoji: string | null }[];
  words?: string[];
  emojis?: { emoji: string; count: string }[];
  /** Object URLs of pictures held on this device. */
  photos?: string[];
  stickers?: { url: string; count: string }[];
  sticker?: string;
  caption?: string;
  guess?: { question: string; options: string[]; answer: string };
}

export interface StoryMedia {
  photos: string[];
  stickers: { url: string; count: number }[];
}

const n = (x: number) => x.toLocaleString("en-IN");
const IDS = ["A", "B", "C", "D", "E"] as const;

export const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
export const dateLabel = (t: number) =>
  new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** First and last month the file reaches. */
const reach = (stats: Stats) => [stats.from, stats.to].map((t) => new Date(t).getUTCMonth());
const coversYear = (stats: Stats) => stats.from < Date.UTC(YEAR, 0, 8);

/** Top people, always including the user. */
export function cast(stats: Stats, me: string): PersonStats[] {
  const topFive = stats.people.slice(0, 5);
  const user = stats.people.find((p) => p.key === me);
  if (user && !topFive.includes(user)) topFive[topFive.length - 1] = user;
  return topFive;
}

/**
 * The only thing ever sent to the server. Fields are picked one by one and then checked
 * against the strict schema here, on the phone, so extra data can't ride along.
 */
export function buildPayload(
  stats: Stats,
  me: string,
  o: { relation: Relation; tone: Tone; language: Language },
): Payload {
  const people = cast(stats, me);
  // Groups get an awards scene instead, so who texts first would only mislead.
  const starter = stats.people.length > 2 ? undefined : stats.starters[0];
  const [first, last] = reach(stats);
  const at = people.findIndex((p) => p.key === starter?.key);
  return PayloadSchema.parse({
    relation: o.relation,
    tone: o.tone,
    language: o.language,
    fullYear: coversYear(stats),
    groupSize: stats.people.length,
    total: stats.total,
    perDay: stats.perDay,
    activeDays: stats.activeDays,
    peakHour: stats.peakHour,
    nightShare: stats.nightShare,
    weekendShare: stats.weekendShare,
    months: stats.months.map((m, i) => (i < first || i > last ? null : m.count)),
    busiestMonth: new Date(stats.busiest.day).getUTCMonth() + 1,
    busiestCount: stats.busiest.count,
    longestStreak: stats.streak,
    avgWords: stats.avgWords,
    medianReplyMinutes: stats.medianReplyMinutes,
    mediaShare: Math.round((stats.media / stats.total) * 100),
    people: people.map((p, i) => ({ id: IDS[i], isUser: p.key === me, share: p.share })),
    startsMost: starter && at >= 0 ? { id: IDS[at], share: starter.share } : null,
    topEmojis: stats.topEmojis.map((e) => e.emoji),
  } satisfies Payload);
}

const HIDDEN: Record<Relation, string> = {
  friend: "My bestie", partner: "My person", family: "My family", work: "My colleague", group: "Friend",
};

/** What each person is called on screen. With names hidden, only the user stays recognisable. */
export function displayNames(stats: Stats, me: string, relation: Relation, hide: boolean): Map<string, string> {
  const names = new Map<string, string>();
  const single = stats.people.length === 2;
  let i = 0;
  for (const p of stats.people) {
    if (p.key === me) names.set(p.key, "You");
    else names.set(p.key, hide ? (single ? HIDDEN[relation] : `Friend ${++i}`) : p.key);
  }
  return names;
}

export function buildSlides(
  stats: Stats,
  me: string,
  relation: Relation,
  result: CaptionResult,
  opts: { hideNames: boolean; language?: Language; removedWords?: Set<string>; media?: StoryMedia },
): Slide[] {
  const names = displayNames(stats, me, relation, opts.hideNames);
  const name = (key: string) => names.get(key) ?? key;
  const people = cast(stats, me);
  const caption = (key: keyof CaptionResult["captions"]) =>
    result.captions[key].replace(/\{([A-E])\}/g, (_, id) => name(people[IDS.indexOf(id)]?.key ?? ""));
  const hinglish = opts.language === "hinglish";
  const whole = coversYear(stats);
  const duo = stats.people.length === 2;
  const other = stats.people.find((p) => p.key !== me);
  const otherName = other ? (opts.hideNames ? name(other.key).replace(/^My/, "my") : name(other.key)) : "";
  const others = stats.people.filter((p) => p.key !== me);
  const person = (p: PersonStats): Person => ({
    name: name(p.key),
    you: p.key === me,
    n: others.indexOf(p),
  });
  const base = {
    chatTitle: duo ? `You & ${otherName}` : "The group chat",
    members: [...stats.people].sort((a, b) => Number(a.key === me) - Number(b.key === me)).slice(duo ? 0 : -4).map(person),
  };
  const range = `${dateLabel(stats.from)} to ${dateLabel(stats.to)}`;
  const personality = PERSONALITIES[result.personalityId];

  const middle: Slide[] = [];
  if (stats.people.length > 1) {
    const ranked = stats.people.slice(0, 5);
    middle.push({
      ...base, id: "split", label: duo ? "Who talks more" : "Top talkers",
      people: ranked.map((p) => ({ ...person(p), share: p.share })), caption: caption("split"),
      guess: { question: "Who sent the most messages?", options: ranked.slice(0, 3).map((p) => name(p.key)).sort(), answer: name(ranked[0].key) },
    });
  }
  middle.push({
    ...base, id: "hour", label: "When the chat wakes up", big: hourLabel(stats.peakHour), hours: stats.hours,
    sub: `${n(stats.hours[stats.peakHour])} messages in that hour`, caption: caption("hour"),
  });
  middle.push({
    ...base, id: "day", label: `Busiest day, ${dateLabel(stats.busiest.day)}`, big: n(stats.busiest.count),
    sub: "messages in one day", caption: caption("day"),
  });
  if (new Set(stats.months.flatMap((m) => m.emoji ?? [])).size >= 3) {
    middle.push({
      ...base, id: "months", label: "Each month in one emoji", caption: caption("months"),
      // Only the months the file reaches: an empty card would look like silence.
      months: stats.months.map((m, i) => ({
        label: new Date(Date.UTC(YEAR, i, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3), ...m,
      })).filter((_, i) => i >= reach(stats)[0] && i <= reach(stats)[1]),
    });
  }
  if (stats.topEmojis.length >= 3) {
    middle.push({ ...base, id: "emojis", label: "Most sent emojis", caption: caption("emojis"), emojis: stats.topEmojis.map((e) => ({ emoji: e.emoji, count: n(e.count) })) });
  }
  if (opts.media?.stickers.length) {
    middle.push({
      ...base, id: "stickers", label: "Most sent stickers", caption: hinglish ? "Itna type kaun kare?" : "Said it better than words.",
      stickers: opts.media.stickers.map((s) => ({ url: s.url, count: `${n(s.count)}×` })),
    });
  }
  const words = stats.topWords.map((w) => w.word).filter((w) => !opts.removedWords?.has(w));
  if (words.length >= 4) {
    middle.push({ ...base, id: "words", label: "Words you kept sending", words, caption: hinglish ? "Ye sab bola hai. Baar baar." : "You said it. A lot." });
  }
  if (stats.streak >= 3) {
    middle.push({
      ...base, id: "streak", label: "Longest streak", big: String(stats.streak), number: stats.streak, sub: "days in a row",
      caption: caption("streak"),
    });
  }
  if (duo && stats.starts >= 5) {
    const lead = stats.people.find((p) => p.key === stats.starters[0].key)!;
    middle.push({
      ...base, id: "starter", label: lead.key === me ? "You text first" : `${name(lead.key)} texts first`, big: `${stats.starters[0].share}%`, people: [{ ...person(lead), share: stats.starters[0].share }],
      sub: "of the time, after a quiet spell", caption: caption("starter"),
      guess: { question: "Who texts first?", options: stats.people.map((p) => name(p.key)).sort(), answer: name(lead.key) },
    });
  } else if (!duo && stats.people.length > 2) {
    const rows = awards(stats).map(([title, p]) => ({ label: title, value: name(p.key), person: person(p) }));
    if (rows.length >= 2) middle.push({ ...base, id: "awards", label: "Group awards", rows, caption: caption("starter") });
  }
  if (opts.media?.photos.length) {
    middle.push({
      ...base, id: "photos", label: whole ? "Your year in pictures" : "Your chat in pictures", photos: opts.media.photos,
      caption: hinglish ? "Ye wale yaad rahenge." : "Worth scrolling back for.",
    });
  }
  // Open with whatever is most remarkable about this chat.
  const lead = middle.findIndex((s) => s.id === result.look.lead || (s.id === "awards" && result.look.lead === "starter"));
  if (lead > 0) middle.unshift(...middle.splice(lead, 1));

  return [
    { ...base, id: "opening", label: whole ? `Your ${YEAR}` : `Your chat in ${YEAR}`, big: base.chatTitle, sub: range, caption: caption("opening") },
    {
      ...base, id: "total", label: whole ? "Messages this year" : `Messages since ${dateLabel(stats.from)}`, big: n(stats.total),
      sub: `about ${n(stats.perDay)} a day`, caption: caption("total"),
      people: people.map((p) => ({ ...person(p), share: p.share })),
    },
    ...middle,
    { ...base, id: "personality", label: "Your chat personality", big: personality.name, sticker: PERSONALITY_EMOJI[result.personalityId], caption: caption("personality") },
    {
      ...base, id: "summary", label: "Last Scene", sub: hinglish ? "Film khatam. Bakbak chalu." : "The chat ends here. The yapping doesn't.", caption: caption("closing"),
      rows: [
        { label: "Film", value: result.look.film },
        { label: "Starring", value: base.chatTitle },
        { label: "Personality", value: personality.name },
        { label: "Messages", value: n(stats.total) },
        { label: "Days you talked", value: String(stats.activeDays) },
        { label: "Peak hour", value: hourLabel(stats.peakHour) },
        { label: "Longest streak", value: `${stats.streak} ${stats.streak === 1 ? "day" : "days"}` },
      ],
    },
  ];
}

/** One award each, so nobody sweeps the board. */
function awards(stats: Stats): [string, PersonStats][] {
  const active = stats.people.filter((p) => p.count >= Math.max(10, stats.total * 0.01));
  const given = new Set<string>();
  const out: [string, PersonStats][] = [];
  const give = (title: string, score: (p: PersonStats) => number) => {
    const best = active.filter((p) => !given.has(p.key) && score(p) > 0).sort((a, b) => score(b) - score(a))[0];
    if (!best) return;
    given.add(best.key);
    out.push([title, best]);
  };
  give("Emoji Minister", (p) => p.emojis);
  give("Chief Meme Officer", (p) => p.media);
  give("Night Owl", (p) => p.night);
  give("Storyteller", (p) => p.avgWords);
  return out;
}
