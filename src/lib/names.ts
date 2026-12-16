const TITLES = new Set(["dr", "prof", "adv", "ca", "er", "capt", "col", "sir", "maam", "madam"]);
const SKIP = new Set(["mr", "mrs", "ms", "miss", "new", "old", "my", "the", "its", "im", "iam", "real", "official", "am", "is"]);
/** Words that work well after a name: "Ramesh Uncle", "Rahul Bhai". */
const KIN = new Set(
  "bhai bhaiya bro didi di dada dadi nana nani uncle aunty auntie chacha chachi mama mami masi bua ji sir maam mam anna akka jiju bhabhi".split(" "),
);
const DESCRIPTORS = new Set(
  `plumber electrician carpenter driver cab taxi uber ola delivery courier milk maid cook tailor painter mechanic
  office work ofc college clg school coaching tuition class batch gym hostel pg flat room rent landlord broker agent
  bank insurance lic loan hr manager boss sales support service services shop store salon doctor clinic hospital
  travel travels tours property realtor guard society neighbour neighbor roommate colleague client vendor
  jio airtel vi whatsapp wa mobile phone number num personal home number2 temp final
  mumbai delhi pune bangalore bengaluru hyderabad chennai kolkata noida gurgaon gurugram andheri bandra thane jaipur
  lucknow indore bhopal ahmedabad surat nagpur patna chandigarh kochi goa`.split(/\s+/),
);

const EMOJI = /\p{Extended_Pictographic}/u;
const plain = (w: string) => w.toLowerCase().replace(/[.'’]/g, "");
const cap = (w: string) => w.charAt(0).toLocaleUpperCase() + w.slice(1);

export function isPhoneNumber(name: string): boolean {
  return /^[~\s]*\+?[\d\s()\-.‑–]{7,}$/.test(name);
}

/** Picks a short, friendly name, or null when there is nothing to pick from. */
export function friendlyName(saved: string): string | null {
  const name = saved.replace(/^[~\s]+/, "").trim();
  if (!name || isPhoneNumber(name)) return null;

  const words = name.split(/\s+/);
  // "Mom ❤️" or "Priya" is already good.
  const tidy = words.every((w) => /^[\p{L}\p{M}.'’]+$/u.test(w) || EMOJI.test(w));
  const letters = words.filter((w) => /\p{L}/u.test(w));
  if (tidy && letters.length === 1 && [...name].length <= 16 && !DESCRIPTORS.has(plain(letters[0]))) {
    return letters[0] === letters[0].toUpperCase() && letters[0].length > 3
      ? name.replace(letters[0], cap(letters[0].toLowerCase()))
      : name.replace(letters[0], cap(letters[0]));
  }

  // Split usernames apart: xX_rohan_07_Xx, priya.sharma99, RahulVerma.
  const tokens = name
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .split(/[^\p{L}\p{M}.'’]+|\.(?=\p{L}{2})/u)
    .map((w) => w.replace(/^[.'’]+|['’]+$/g, ""))
    .filter((w) => w && !/^x+$/i.test(w));

  const useful = tokens.filter((w) => !DESCRIPTORS.has(plain(w)) && !SKIP.has(plain(w)));
  const main = useful.findIndex((w) => !TITLES.has(plain(w)) && !KIN.has(plain(w)) && plain(w).length > 1);
  if (main < 0) {
    const fallback = (useful.length ? useful : tokens).slice(0, 2).map(cap).join(" ");
    return fallback ? fallback.slice(0, 18) : null;
  }
  const word = useful[main];
  let result = word === word.toUpperCase() && word.length > 3 ? cap(word.toLowerCase()) : cap(word);
  const before = useful[main - 1];
  const after = useful[main + 1];
  if (before && TITLES.has(plain(before))) result = `${cap(plain(before))}. ${result}`;
  else if (after && KIN.has(plain(after))) result = `${result} ${cap(after)}`;
  return result.slice(0, 18);
}

/** Suggests a unique name per person. Phone numbers are never shown. */
export function suggestNames(saved: string[]): Record<string, string> {
  const picked = saved.map((s) => friendlyName(s));
  const uses = new Map<string, number>();
  for (const p of picked) if (p) uses.set(p.toLowerCase(), (uses.get(p.toLowerCase()) ?? 0) + 1);

  const taken = new Set<string>();
  const out: Record<string, string> = {};
  let mystery = 0;
  saved.forEach((s, i) => {
    const base = picked[i];
    let name = base ?? (mystery++ ? `Mystery Texter ${mystery}` : "Mystery Texter");
    if (base && uses.get(base.toLowerCase())! > 1) {
      const last = s.trim().split(/\s+/).slice(1).findLast((w) => /^\p{L}/u.test(w) && !DESCRIPTORS.has(plain(w)));
      if (last) name = `${base} ${last.charAt(0).toUpperCase()}.`;
    }
    const root = name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${root} ${n}`;
    taken.add(name.toLowerCase());
    out[s] = name;
  });
  return out;
}
