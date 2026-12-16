/** The AI picks from this fixed list, it never invents a personality. */
export const PERSONALITIES = {
  night: { name: "The 2 AM Philosophers", hint: "lots of messages after midnight", line: { english: "Deep thoughts, zero sleep.", hinglish: "Gehri baatein, neend zero." } },
  essay: { name: "The Essay Writers", hint: "long messages", line: { english: "Why say it short when you can say it all?", hinglish: "Chhota message? Wo kya hota hai?" } },
  oneword: { name: "The One-Word Wonders", hint: "very short messages", line: { english: "Ok. Lol. Same. Perfectly understood.", hinglish: "Hmm. Accha. Ok. Sab samajh gaye." } },
  reels: { name: "The Meme Exchange", hint: "lots of photos, videos and stickers", line: { english: "A gallery with a chat attached.", hinglish: "Chat kam, gallery zyada." } },
  instant: { name: "The Instant Repliers", hint: "replies within a minute", line: { english: "The phone never even gets put down.", hinglish: "Phone haath se chhoot-ta hi nahi." } },
  slow: { name: "The Slow Burners", hint: "long gaps between replies", line: { english: "No rush. The good stuff takes time.", hinglish: "Aaram se. Acchi cheez time leti hai." } },
  weekend: { name: "The Weekend Warriors", hint: "most active on Saturday and Sunday", line: { english: "Quiet all week, then all at once.", hinglish: "Hafte bhar shaant, weekend pe toofan." } },
  morning: { name: "The Sunrise Committee", hint: "most active early in the morning", line: { english: "Awake before the alarm, already typing.", hinglish: "Alarm se pehle good morning." } },
  office: { name: "The Office Hours Club", hint: "most active during the working day", line: { english: "Officially busy. Unofficially here.", hinglish: "Kaam chal raha hai. Baatein bhi." } },
  streak: { name: "The Daily Soap", hint: "long streak of talking every day", line: { english: "A new episode every single day.", hinglish: "Roz ek naya episode." } },
  balanced: { name: "The Perfect Duet", hint: "two people talking equally", line: { english: "Nobody leads. Everybody talks.", hinglish: "Barabar ki jodi, barabar ki baatein." } },
  planning: { name: "The Trip That Never Happens", hint: "a group chat with no stronger trait", line: { english: "Dates discussed. Bags never packed.", hinglish: "Plan pakka. Trip kabhi nahi." } },
} as const;
export const PERSONALITY_EMOJI: Record<keyof typeof PERSONALITIES, string> = {
  night: "🦉", essay: "📜", oneword: "👌", reels: "🎞️", instant: "⚡", slow: "🐌", weekend: "🎉", morning: "🌅", office: "💼", streak: "📺", balanced: "🤝", planning: "🧳",
};
export type PersonalityId = keyof typeof PERSONALITIES;
