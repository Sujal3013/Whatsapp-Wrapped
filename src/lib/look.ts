import type { Payload } from "./captions";
import type { PersonalityId } from "./personalities";

/**
 * The story is a short film starring chat-bubble characters. Its world always looks the same,
 * so people recognise it. What changes per chat is the cast, the soundtrack, the film's title,
 * the order of the scenes and the words. The AI (or the rules below) chooses; it never invents colours.
 */
export interface Sky {
  top: string;
  bottom: string;
  /** Text on the sky. */
  ink: string;
  ground: string;
  hill: string;
  /** Text on the ground. */
  groundInk: string;
}

export const PINE = "#0F3329";
export const CREAM = "#FFF8EA";
export const LEAF = "#2BC46D";

export const SKIES = {
  dawn: { top: "#FFE7C9", bottom: "#FFF7E8", ink: PINE, ground: "#A9DDB6", hill: "#C9EBCB", groundInk: PINE },
  day: { top: "#C5EEDA", bottom: "#F2F9E6", ink: PINE, ground: "#86D19D", hill: "#A9E0B6", groundInk: PINE },
  golden: { top: "#FFD588", bottom: "#FFEBC8", ink: PINE, ground: "#74C48D", hill: "#E9CE7C", groundInk: PINE },
  dusk: { top: "#12363F", bottom: "#B0698C", ink: CREAM, ground: "#0E2E2A", hill: "#1D4A43", groundInk: CREAM },
  night: { top: "#07201E", bottom: "#1C5A4B", ink: CREAM, ground: "#06191A", hill: "#103E37", groundInk: CREAM },
} satisfies Record<string, Sky>;
export type SkyId = keyof typeof SKIES;

/** Body colours: light side, shaded side. The user is always green, like their own messages. */
export const YOU: [string, string] = ["#4FDB8A", "#1FAE5D"];
export const TINTS = {
  coral: ["#FF9E86", "#F26F57"],
  sun: ["#FFD877", "#F5B12E"],
  lilac: ["#CDBDFF", "#9D86EA"],
  sky: ["#A6DBF7", "#62B1E0"],
  pink: ["#FFC0D3", "#F08DAE"],
} satisfies Record<string, [string, string]>;
export type Tint = keyof typeof TINTS;
export const TINT_IDS = Object.keys(TINTS) as [Tint, ...Tint[]];

export const WEARS = ["none", "headphones", "party", "nightcap", "beanie", "glasses", "crown", "flower", "cap"] as const;
export type Wear = (typeof WEARS)[number];

/** Every track is written for this app and played by music.ts. */
export const MUSIC = {
  warm: { name: "Warm", hint: "felt piano, tender and nostalgic: partners, family, old friends, sweet tone" },
  playful: { name: "Playful", hint: "marimba and finger snaps: funny, meme-heavy friends" },
  dreamy: { name: "Dreamy", hint: "slow lo-fi keys: late-night talkers, long messages" },
  upbeat: { name: "Upbeat", hint: "bright plucks and a steady kick: busy chats, big groups, work" },
  festive: { name: "Festive", hint: "flute and hand drums with an Indian feel: big groups, family, celebrations, Hinglish" },
} satisfies Record<string, { name: string; hint: string }>;
export type Music = keyof typeof MUSIC;
export const MUSIC_IDS = Object.keys(MUSIC) as [Music, ...Music[]];

export const MOTIONS = ["calm", "bouncy", "snappy"] as const;
export const LEADS = ["split", "hour", "day", "emojis", "streak", "starter", "months"] as const;
export type Motion = (typeof MOTIONS)[number];
export type Lead = (typeof LEADS)[number];

export interface Look {
  /** Title of this chat's film, shown in the opening. */
  film: string;
  music: Music;
  /** Colour of the other person; more people get the next colours. */
  tint: Tint;
  youWear: Wear;
  theyWear: Wear;
  motion: Motion;
  /** The most remarkable scene for this chat, shown first after the total. */
  lead: Lead;
}

const FILMS: Record<Payload["language"], Record<Payload["relation"], [string, ...string[]]>> = {
  english: {
    friend: ["Two Typing", "Still Online", "One More Message"],
    partner: ["Only Us, Online", "Good Morning, You", "Last Seen Together"],
    family: ["Home Is a Group Chat", "Have You Eaten?", "Call When You Reach"],
    work: ["Per My Last Message", "Quick Question", "Circling Back"],
    group: ["Everyone Is Typing", "Mute For Never", "So, Plans?"],
  },
  hinglish: {
    friend: ["Do Log, Ek Chat", "Aur Bata", "Bas Ek Message Aur"],
    partner: ["Tum Aur Main", "So Gaye Kya?", "Pahunch Ke Batana"],
    family: ["Khana Khaya?", "Ghar Ki Baat", "Pahunch Ke Batana"],
    work: ["Ek Chhota Sa Kaam", "Kal Pakka", "Meeting Ke Baad"],
    group: ["Plan Kya Hai?", "Sab Typing Hain", "Kal Pakka Milte Hain"],
  },
};

const has = (emojis: string[], set: string) => emojis.some((e) => set.includes(e.replace(/\uFE0F/g, "")));

/**
 * The track that fits this chat best, when AI isn't choosing. Every trait of the chat and its film adds to a track.
 * "Funny" is the default tone and 😂 is in nearly every chat, so those two count for little.
 */
export function pickMusic(p: Payload, personality: PersonalityId): Music {
  const late = p.nightShare >= 18 || p.peakHour >= 23 || p.peakHour < 5;
  const is = (...ids: PersonalityId[]) => ids.includes(personality);
  const group = p.groupSize > 2;
  const points: Record<Music, (number | false)[]> = {
    warm: [p.relation === "partner" && 3, p.relation === "family" && 2, p.tone === "sweet" && 3, has(p.topEmojis, "❤🥰😘🤗💕🥹💛💖") && 1.5, is("slow", "morning", "balanced") && 1],
    dreamy: [late && 1.5, late && !group && 2, is("night", "essay") && 1.5, p.tone === "sweet" && 1, p.avgWords >= 9 && 1],
    playful: [p.relation === "friend" && 1, p.tone === "funny" && 0.5, p.tone === "savage" && 1, has(p.topEmojis, "😂🤣😭💀🤡😜") && 1, is("reels", "oneword", "instant", "balanced") && 1.5],
    upbeat: [p.relation === "work" && 3.5, p.relation === "group" && 1.5, p.tone === "savage" && 1, p.perDay >= 60 && 1.5, is("streak", "office", "instant", "weekend") && 1.5, has(p.topEmojis, "🔥💪🚀💯👍") && 1],
    festive: [p.relation === "family" && 2, p.relation === "group" && 1, p.language === "hinglish" && 1.5, p.groupSize > 5 && 1, has(p.topEmojis, "🎉🥳🎂🪔💃🎊🎆🙏") && 2, is("planning", "weekend") && 1],
  };
  const total = (m: Music) => points[m].reduce<number>((sum, x) => sum + (x || 0), 0);
  return MUSIC_IDS.reduce((best, m) => (total(m) > total(best) ? m : best));
}

/** Direction without AI: simple rules from the stats and the choices the user made. */
export function ruleLook(p: Payload, personality: PersonalityId): Look {
  const night = p.nightShare >= 18 || p.peakHour >= 23 || p.peakHour < 5;
  // Spreads ordinary chats across the options, so two of them rarely come out alike.
  const pick = <T>(list: readonly T[], by = 0) => list[(p.total + p.activeDays * 3 + by) % list.length];
  const lead: Lead =
    p.longestStreak >= 60 ? "streak" : night ? "hour" : p.busiestCount > p.perDay * 6 ? "day" : p.people[0].share >= 62 ? "split" : "months";
  const wear: Wear =
    personality === "night" ? "nightcap" : personality === "reels" ? "headphones" : personality === "essay" || personality === "office" ? "glasses"
    : personality === "weekend" ? "party" : pick(["headphones", "beanie", "cap", "flower"]);
  return {
    film: pick(FILMS[p.language][p.relation]),
    music: pickMusic(p, personality),
    tint: p.relation === "partner" ? "pink" : pick(TINT_IDS),
    youWear: wear,
    theyWear: pick(WEARS.filter((w) => w !== wear && w !== "crown" && w !== "none"), 1),
    motion: p.tone === "sweet" ? "calm" : p.tone === "savage" || personality === "instant" ? "snappy" : "bouncy",
    lead,
  };
}
