import type { Language } from "./captions";
import type { Stats } from "./stats";

/** One message between the two characters. The user's character is on the right. */
export interface Line { mine: boolean; text: string }

/** What the cast says to each other while a film is made. True to this chat, without giving the film away. */
export function banter(stats: Stats, language: Language): Line[] {
  const total = stats.total.toLocaleString("en-IN");
  const emoji = stats.topEmojis[0]?.emoji;
  const spike = stats.busiest.count > stats.perDay * 3;
  const late = stats.nightShare >= 18;
  const group = stats.people.length > 2;
  const pairs: ([string, string] | false | "" | undefined)[] =
    language === "hinglish"
      ? [
          [`${total} messages. Saare padhne hain?`, "Ek ek karke."],
          emoji && [`${emoji} ne toh overtime kiya hai.`, "Note kar lo."],
          spike ? ["Ek din toh sabse alag hi tha.", "Spoiler mat do!"] : [`${stats.activeDays} din baat hui hai.`, "Isko bolte hain dosti."],
          [group ? `${stats.people.length} log hain. Badi topi kisko?` : "Badi topi kaun pehnega?", "Mujhe. Aur kisko?"],
          late && ["Ye log sote kab hain?", "Data ke hisaab se, kabhi nahi."],
          ["Script ready hai?", "Bas last line baaki hai."],
          ["Popcorn?", "Hamesha. Lights off!"],
        ]
      : [
          [`${total} messages. Are we reading all of them?`, "Every single one."],
          emoji && [`${emoji} is doing a lot of work in here.`, "Write that down."],
          spike ? ["One day was way busier than the rest.", "Shh. No spoilers."] : [`They talked on ${stats.activeDays} days.`, "That's commitment."],
          [group ? `There are ${stats.people.length} of them. Who gets the big hat?` : "Who gets the big hat?", "Me. Obviously."],
          late && ["Do they ever sleep?", "Not according to this."],
          ["Is the script ready?", "Almost. Fixing the last line."],
          ["Popcorn?", "Always. Places, everyone!"],
        ];
  return pairs.flatMap((p) => (p ? [{ mine: false, text: p[0] }, { mine: true, text: p[1] }] : []));
}
