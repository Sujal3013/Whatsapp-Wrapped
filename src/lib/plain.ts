import type { Payload } from "./captions";
import { hourLabel } from "./story";

const LINES = ["How much", "When", "Who talks more", "Habits", "Top emojis", "Your choices"] as const;
type Line = (typeof LINES)[number];

/**
 * Which point tells the user about each thing that is sent. Adding something to the payload without
 * adding it here is a type error, so the list they see can't fall behind what leaves their device.
 */
export const TOLD: Record<keyof Payload, Line> = {
  total: "How much", perDay: "How much", activeDays: "How much", months: "How much", fullYear: "How much", busiestMonth: "How much", busiestCount: "How much",
  peakHour: "When", nightShare: "When", weekendShare: "When",
  people: "Who talks more", groupSize: "Who talks more", startsMost: "Who talks more",
  longestStreak: "Habits", medianReplyMinutes: "Habits", avgWords: "Habits", mediaShare: "Habits",
  topEmojis: "Top emojis",
  relation: "Your choices", tone: "Your choices", language: "Your choices",
};

const n = (x: number) => x.toLocaleString("en-IN");

/** What is sent to the AI, in words anyone can take in at a glance. */
export function inPlainWords(p: Payload): { title: Line; text: string }[] {
  const text: Record<Line, string> = {
    "How much": `${n(p.total)} messages, your busiest day and month`,
    When: `mostly around ${hourLabel(p.peakHour)}, plus nights and weekends`,
    "Who talks more": p.groupSize > 2 ? `shares for ${p.people.length} people, no names` : `${p.people.map((x) => `${x.share}%`).join(" and ")}, no names`,
    Habits: "streaks, reply speed, message length, media",
    "Top emojis": p.topEmojis.join(" ") || "none",
    "Your choices": [p.relation, p.tone, p.language === "hinglish" ? "Hinglish" : "English"].join(", "),
  };
  return LINES.map((title) => ({ title, text: text[title] }));
}
