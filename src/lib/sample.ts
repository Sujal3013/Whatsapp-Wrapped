import { SAMPLE_USER, YEAR } from "./config";

/** Small seeded generator, so the sample is the same every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const LINES = [
  "bro where are you", "chai?", "chai chai chai", "reached home 😂", "haan bhai", "movie tonight?", "this song is too good",
  "I'm hungry 😭", "send the photos from yesterday", "biryani weekend pakka", "😂😂😂", "can't stop laughing 😂", "meeting again, so boring",
  "good morning ☀️", "sleep now please", "one more episode", "Goa plan is happening this time", "Goa plan cancelled 😭", "cricket started!!",
  "what a match 🔥", "call you in five minutes", "traffic is insane", "miss those college days ❤️", "okay bye", "lol",
  "I have a theory about why we always order the same biryani and it starts with that one rainy evening",
  "happy birthday!! 🎂❤️", "party kab hai", "send location", "maggi at midnight is a lifestyle", "coffee or chai, final answer", "playlist updated 🔥",
];
/** January first, so each month of the sample has something of its own. */
const SEASON = [
  "new year, new us 🎆", "happy valentines to me 🌹", "holi was too much fun 🎨", "it's so hot already 🥵", "mangoes have arrived 🥭", "first rain!! 🌧️",
  "chai and pakode weather ☔", "long weekend trip 🏖️", "ganpati visits today 🙏", "happy diwali!! 🪔", "shaadi season begins 💃", "christmas lights are up 🎄",
];
const MEDIA = "<Media omitted>";

export function sampleChat(kind: "duo" | "group"): string {
  const rand = seeded(kind === "duo" ? 7 : 21);
  const people: [string, number][] =
    kind === "duo"
      ? [[SAMPLE_USER, 0.57], ["Rahul Plumber Andheri", 0.43]]
      : [[SAMPLE_USER, 0.2], ["Priya Nair", 0.28], ["xX_rohan_07_Xx", 0.21], ["Dr. Anjali Verma", 0.12], ["Kabir Khan", 0.11], ["+91 98000 00010", 0.08]];
  const pick = () => {
    let r = rand();
    for (const [name, weight] of people) if ((r -= weight) < 0) return name;
    return people[0][0];
  };
  const two = (n: number) => String(n).padStart(2, "0");
  const out = [`01/01/${YEAR}, 12:00 am - Messages and calls are end-to-end encrypted. Only people in this chat can read them.`];

  for (let day = Date.UTC(YEAR, 0, 1); day <= Date.UTC(YEAR, 11, 14); day += 86_400_000) {
    const date = new Date(day);
    const big = date.getUTCMonth() === 2 && date.getUTCDate() === 14;
    if (!big && rand() < 0.035) continue;
    const count = big ? 412 : Math.floor(8 + rand() * 62);
    const times = Array.from({ length: count }, () => {
      const r = rand();
      const hour = r < 0.14 ? rand() * 2 : r < 0.24 ? 8 + rand() * 3 : r < 0.5 ? 12 + rand() * 7 : 20 + rand() * 4;
      return Math.floor(hour * 60);
    }).sort((a, b) => a - b);
    for (const minute of times) {
      const h = Math.floor(minute / 60);
      const stamp = `${two(date.getUTCDate())}/${two(date.getUTCMonth() + 1)}/${YEAR}, ${h % 12 || 12}:${two(minute % 60)} ${h < 12 ? "am" : "pm"}`;
      const text = rand() < 0.08 ? MEDIA : rand() < 0.06 ? SEASON[date.getUTCMonth()] : LINES[Math.floor(rand() * LINES.length)];
      out.push(`${stamp} - ${pick()}: ${text}`);
    }
  }
  return out.join("\n");
}
