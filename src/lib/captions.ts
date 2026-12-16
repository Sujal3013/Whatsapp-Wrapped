import { z } from "zod";
import { LEADS, MOTIONS, MUSIC_IDS, ruleLook, TINT_IDS, WEARS, type Look } from "./look";
import { MORE } from "./more-lines";
import { PERSONALITIES, type PersonalityId } from "./personalities";

export const RELATIONS = ["friend", "partner", "family", "work", "group"] as const;
export const TONES = ["funny", "sweet", "savage"] as const;
export const LANGUAGES = ["english", "hinglish"] as const;
export type Relation = (typeof RELATIONS)[number];
export type Tone = (typeof TONES)[number];
export type Language = (typeof LANGUAGES)[number];

const percent = z.number().int().min(0).max(100);
const personId = z.enum(["A", "B", "C", "D", "E"]);
const personalityIds = Object.keys(PERSONALITIES) as [PersonalityId, ...PersonalityId[]];

/**
 * Everything that leaves the phone. Only numbers, fixed choices and emojis fit in here,
 * so a name or a message can't slip through by accident.
 */
export const PayloadSchema = z.strictObject({
  relation: z.enum(RELATIONS),
  tone: z.enum(TONES),
  language: z.enum(LANGUAGES),
  /** The soundtrack the user picked, or null to let the app choose. */
  /** False when the export starts well after January, so captions don't claim a whole year. */
  fullYear: z.boolean(),
  groupSize: z.number().int().min(1).max(2000),
  total: z.number().int().min(1).max(10_000_000),
  perDay: z.number().int().min(0).max(1_000_000),
  activeDays: z.number().int().min(1).max(366),
  peakHour: z.number().int().min(0).max(23),
  nightShare: percent,
  weekendShare: percent,
  /** Messages in each month, January first. */
  /** null for months the file doesn't reach, which isn't the same as a quiet month. */
  months: z.array(z.number().int().min(0).max(10_000_000).nullable()).length(12),
  busiestMonth: z.number().int().min(1).max(12),
  busiestCount: z.number().int().min(1).max(1_000_000),
  longestStreak: z.number().int().min(1).max(366),
  avgWords: z.number().min(0).max(10_000),
  medianReplyMinutes: z.number().int().min(0).max(1000).nullable(),
  mediaShare: percent,
  people: z.array(z.strictObject({ id: personId, isUser: z.boolean(), share: percent })).min(1).max(5),
  startsMost: z.strictObject({ id: personId, share: percent }).nullable(),
  topEmojis: z.array(z.string().max(16).regex(/^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u)).max(5),
});
export type Payload = z.infer<typeof PayloadSchema>;

export const CAPTION_KEYS = ["opening", "total", "split", "hour", "day", "months", "emojis", "streak", "starter", "personality", "closing"] as const;
export type CaptionKey = (typeof CAPTION_KEYS)[number];
export type Captions = Record<CaptionKey, string>;

export const AiResultSchema = z.object({
  personalityId: z.enum(personalityIds),
  captions: z.object(Object.fromEntries(CAPTION_KEYS.map((k) => [k, z.string()])) as Record<CaptionKey, z.ZodString>),
  look: z.object({
    film: z.string(),
    music: z.enum(MUSIC_IDS),
    tint: z.enum(TINT_IDS),
    youWear: z.enum(WEARS),
    theyWear: z.enum(WEARS),
    motion: z.enum(MOTIONS),
    lead: z.enum(LEADS),
  }),
});

export interface CaptionResult {
  personalityId: PersonalityId;
  captions: Captions;
  look: Look;
  source: "ai" | "templates";
}

type Lines = Record<Tone, string>;
type Set_ = Record<
  | "opening" | "openingGroup" | "openingPart" | "openingPartGroup" | "total" | "splitUser" | "splitOther" | "hourNight" | "hourWork" | "hourOther" | "day" | "months" | "closing" | "emojis"
  | "streak" | "starterUser" | "starterOther" | "awards",
  Lines
>;

/** {B} is replaced on the phone with that person's name. Savage lines only ever tease the user. */
const TEXT: Record<Language, Set_> = {
  english: {
    opening: { funny: "One year. Two people. Zero filter.", sweet: "A whole year, one message at a time.", savage: "Let's see what you've done." },
    openingPart: { funny: "Two people. Zero filter.", sweet: "One message at a time.", savage: "Let's see what you've done." },
    openingPartGroup: { funny: "One group. So many unread messages.", sweet: "All of you, in one place.", savage: "Let's see if you ever scrolled up." },
    openingGroup: { funny: "One group. So many unread messages.", sweet: "All of you, all year.", savage: "Let's see if you ever scrolled up." },
    total: { funny: "That's not a chat, that's a podcast.", sweet: "Every one of them was a little hello.", savage: "And you still say you're bad at texting." },
    splitUser: { funny: "You brought the stories.", sweet: "You always had something to share.", savage: "Have you tried breathing between messages?" },
    splitOther: { funny: "{B} brought the stories. You brought the 'haha'.", sweet: "{B} talked, you listened. It works.", savage: "You replied in spirit, at least." },
    hourNight: { funny: "Sleep schedule? Never heard of it.", sweet: "The best talks happen when it's quiet.", savage: "Your alarm clock filed a complaint." },
    hourOther: { funny: "Same time, same place, same nonsense.", sweet: "That's when everyone finds each other.", savage: "You could set a clock by you." },
    hourWork: { funny: "So this is what you do at work.", sweet: "Right in the middle of everything, you made time.", savage: "Productivity had other plans for you." },
    day: { funny: "Something happened. We're not asking.", sweet: "Some days just need more words.", savage: "Your thumbs needed a day off after this." },
    months: { funny: "Every month had its own mood.", sweet: "Every month left something behind.", savage: "Some months you had a lot of free time." },
    closing: { funny: "Same chat next year? Obviously.", sweet: "Here's to everything still unsaid.", savage: "See you next year. Reply faster." },
    emojis: { funny: "Who needs words anyway?", sweet: "All your feelings, in tiny pictures.", savage: "You have a vocabulary. Allegedly." },
    streak: { funny: "Some gym memberships last less.", sweet: "Not one day missed.", savage: "Now do this with the gym." },
    starterUser: { funny: "Every chat needs a starter. It's you.", sweet: "You're the one who reaches out.", savage: "Patience was never your thing." },
    starterOther: { funny: "{B} knocks first. Every time.", sweet: "{B} thinks of you first.", savage: "You could also say hi, you know." },
    awards: { funny: "No speeches, please.", sweet: "Everyone brings something.", savage: "Didn't win? There's always next year." },
  },
  hinglish: {
    opening: { funny: "Ek saal. Do log. Zero filter.", sweet: "Poora saal, ek ek message karke.", savage: "Chalo dekhte hain kya kaand kiye." },
    openingPart: { funny: "Do log. Zero filter.", sweet: "Ek ek message karke.", savage: "Chalo dekhte hain kya kaand kiye." },
    openingPartGroup: { funny: "Ek group. Hazaar unread messages.", sweet: "Tum sab, ek jagah.", savage: "Dekhte hain tumne kabhi upar scroll kiya ya nahi." },
    openingGroup: { funny: "Ek group. Hazaar unread messages.", sweet: "Tum sab, poora saal.", savage: "Dekhte hain tumne kabhi upar scroll kiya ya nahi." },
    total: { funny: "Ye chat nahi, podcast hai.", sweet: "Har message mein thoda sa pyaar tha.", savage: "Aur bolte ho 'main zyada text nahi karta'." },
    splitUser: { funny: "Saari kahaniyan tumhari.", sweet: "Tumhare paas hamesha kuch batane ko tha.", savage: "Beech mein saans bhi le liya karo." },
    splitOther: { funny: "{B} ki kahaniyan, tumhara 'haan haan'.", sweet: "{B} bolte gaye, tum sunte gaye.", savage: "Tumne dil mein reply kiya hoga." },
    hourNight: { funny: "Neend? Wo kya hoti hai?", sweet: "Asli baatein raat ko hi hoti hain.", savage: "Tumhare alarm ne complaint ki hai." },
    hourOther: { funny: "Roz wahi time, wahi bakwaas.", sweet: "Din ka sabse accha hissa.", savage: "Tumhe dekh ke ghadi mila sakte hain." },
    hourWork: { funny: "Accha, toh office mein ye chalta hai.", sweet: "Busy din mein bhi time nikaala.", savage: "Kaam bhi kar liya karo kabhi." },
    day: { funny: "Kuch toh hua tha. Hum nahi poochenge.", sweet: "Kuch din zyada baatein maangte hain.", savage: "Iske baad ungliyon ko chhutti chahiye thi." },
    months: { funny: "Har mahine ka alag mood tha.", sweet: "Har mahina kuch chhod gaya.", savage: "Kuch mahine toh tum bilkul free the." },
    closing: { funny: "Agle saal bhi yahi chat? Obviously.", sweet: "Aage ki saari baaton ke naam.", savage: "Agle saal milte hain. Reply jaldi karna." },
    emojis: { funny: "Shabdon ki zaroorat hi kya hai?", sweet: "Saari feelings, chhoti si pictures mein.", savage: "Words bhi hote hain, suna hai?" },
    streak: { funny: "Itna toh gym membership nahi chalti.", sweet: "Ek din bhi miss nahi hua.", savage: "Ab yahi gym mein karke dikhao." },
    starterUser: { funny: "Shuruaat hamesha tumse.", sweet: "Yaad pehle tumhe hi aati hai.", savage: "Sabar naam ki cheez hoti hai." },
    starterOther: { funny: "Pehla 'oye' hamesha {B} ka.", sweet: "{B} ko pehle tumhari yaad aati hai.", savage: "Tum bhi kabhi 'hi' bol sakte ho." },
    awards: { funny: "Speech mat dena, please.", sweet: "Har koi kuch khaas laata hai.", savage: "Nahi jeete? Agla saal hai na." },
  },
};

export function templateCaptions(p: Payload): CaptionResult {
  // The chat's own numbers choose the line, so a film reads the same each time but differs from the next chat's.
  const seed = p.total + p.activeDays * 7 + p.busiestCount * 3;
  const say = (key: keyof Set_) => {
    const lines = [TEXT[p.language][key][p.tone], ...MORE[p.language][key][p.tone]];
    return lines[(seed + Object.keys(TEXT.english).indexOf(key) * 5) % lines.length];
  };
  const userLeads = p.people[0].isUser;
  const userStarts = p.people.find((x) => x.id === p.startsMost?.id)?.isUser ?? true;
  const group = p.groupSize > 2;
  const fill = (line: string, id: string) => line.replaceAll("{B}", `{${id}}`);
  const personalityId = scorePersonality(p);
  return {
    source: "templates",
    personalityId,
    look: ruleLook(p, personalityId),
    captions: {
      opening: say(p.fullYear ? (group ? "openingGroup" : "opening") : group ? "openingPartGroup" : "openingPart"),
      total: say("total"),
      split: fill(say(userLeads ? "splitUser" : "splitOther"), p.people[0].id),
      hour: say(p.peakHour >= 22 || p.peakHour < 5 ? "hourNight" : p.peakHour >= 10 && p.peakHour < 18 ? "hourWork" : "hourOther"),
      day: say("day"),
      months: say("months"),
      closing: say("closing"),
      emojis: say("emojis"),
      streak: say("streak"),
      starter: group ? say("awards") : fill(say(userStarts ? "starterUser" : "starterOther"), p.startsMost?.id ?? "B"),
      personality: PERSONALITIES[personalityId].line[p.language],
    },
  };
}

function scorePersonality(p: Payload): PersonalityId {
  const lead = p.people[0].share;
  const scores: [PersonalityId, number][] = [
    ["night", p.nightShare / 20],
    ["essay", p.avgWords / 9],
    ["oneword", p.avgWords > 0 ? 2.6 / p.avgWords : 0],
    ["reels", p.mediaShare / 18],
    ["instant", p.medianReplyMinutes !== null && p.medianReplyMinutes <= 1 ? 0.95 : 0],
    ["slow", (p.medianReplyMinutes ?? 0) / 60],
    ["weekend", p.weekendShare / 48],
    ["morning", p.peakHour >= 5 && p.peakHour <= 9 ? 1.1 : 0],
    ["office", p.peakHour >= 10 && p.peakHour <= 17 ? 0.9 : 0],
    ["streak", p.longestStreak / 120],
    ["balanced", p.groupSize === 2 && lead <= 52 ? 0.95 : 0],
    ["planning", p.groupSize > 2 ? 0.9 : 0],
  ];
  return scores.sort((a, b) => b[1] - a[1])[0][0];
}

/** Counts the AI spelled out, which are often rounded and so wrong. "One" and "two" are fine: "two people". */
const NUMBER_WORDS = /\b(ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|gyarah|barah|pachas|pachaas)\b/i;

/**
 * Keeps only safe AI lines: short, no digits (the slide shows the real numbers) and no
 * reference to anyone who isn't in the payload. Anything else falls back to a template.
 */
export function mergeAi(p: Payload, ai: z.infer<typeof AiResultSchema>): CaptionResult {
  const base = templateCaptions(p);
  const ids = new Set(p.people.filter((x) => !x.isUser).map((x) => x.id as string));
  const ok = (line: string) =>
    line.length > 3 &&
    line.length <= 90 &&
    !/\d/.test(line) &&
    !NUMBER_WORDS.test(line) &&
    [...line.matchAll(/\{([^}]*)\}/g)].every((m) => ids.has(m[1])) &&
    !/[{}]/.test(line.replace(/\{[A-E]\}/g, ""));
  const captions = { ...base.captions };
  let used = 0;
  for (const key of CAPTION_KEYS) {
    const line = ai.captions[key].trim();
    if (!ok(line)) continue;
    // A sign-off may mention next year; nothing else may claim a year the chat doesn't cover.
    if (!p.fullYear && key !== "closing" && /\b(years?|saal)\b/i.test(line)) continue;
    captions[key] = line;
    used++;
  }
  // A template personality line only fits the personality it was written for.
  if (captions.personality === base.captions.personality) {
    captions.personality = PERSONALITIES[ai.personalityId].line[p.language];
  }
  const film = ai.look.film.trim();
  const look: Look = {
    ...ai.look,
    film: /^[\p{L}\p{M}',?! ]{3,28}$/u.test(film) && (p.fullYear || !/\b(years?|saal)\b/i.test(film)) ? film : base.look.film,
  };
  return { personalityId: ai.personalityId, look, captions, source: used ? "ai" : "templates" };
}
