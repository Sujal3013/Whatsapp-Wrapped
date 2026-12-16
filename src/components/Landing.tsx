"use client";

import { buddy } from "@/lib/buddy";
import { APP_NAME, TAGLINE, YEAR } from "@/lib/config";
import { CREAM, LEAF, PINE, SKIES, type Look } from "@/lib/look";
import { bubble, doodles, g, line, oval, path, rect, type Node } from "@/lib/shapes";
import type { Person } from "@/lib/story";
import { Art, useFonts } from "./SceneView";

const look: Look = { film: "", music: "warm", tint: "coral", youWear: "headphones", theyWear: "beanie", motion: "bouncy", lead: "split" };
export const PAIR: [Person, Person] = [{ name: "Rahul", you: false, n: 0 }, { name: "You", you: true, n: 0 }];

const SUN = [g([path(oval(0, 0, 330), "#FFC247", { opacity: 0.35 }), path(oval(0, 0, 255), ["#FFD56B", "#FFB64A"], { span: [-255, 255] })], { x: 0, y: -210, anim: "grow" })];

const say = (text: string, x: number, y: number, size: number, fill: string): Node => ({ type: "text", text, x, y, size, weight: 800, fill, anchor: "middle" });

/** A clapperboard for the year, snapping shut every few seconds. Stands on (0, 0). */
const stripes = (y: number) => Array.from({ length: 4 }, (_, i) => path(`M${-92 + i * 52} ${y}h26l-16 34h-26Z`, CREAM));
const BOARD = g(
  [
    path(oval(0, 2, 120, 12), PINE, { opacity: 0.14 }),
    // The arm turns around its hinge, at the left end.
    g([g([path(rect(0, -36, 224, 36, 9), PINE), g(stripes(-35), { x: 112 })], { anim: "clap" })], { x: -112, y: -152 }),
    path(rect(-112, -150, 224, 150, 14), PINE),
    say(String(YEAR), 0, -62, 88, CREAM),
    line("M-88 -38H88", CREAM, 4, { opacity: 0.4 }),
    say(APP_NAME, 0, -13, 24, CREAM),
  ],
  { anim: "pop", delay: 0.7 },
);

/** What they're saying. Each message pops up, drifts off, and comes round again. */
const YAPS: [text: string, side: -1 | 1, x: number, y: number][] = [
  ["chai?", -1, -330, -430],
  ["omw", 1, 320, -450],
  ["hahaha", -1, -250, -500],
  ["5 min mein", 1, 300, -520],
  ["kya scene?", -1, -320, -450],
  ["😂😂😂", 1, 330, -440],
];
const CHATTER = YAPS.map(([text, side, x, y], i) => {
  const w = text.length * 24 + 70;
  return g([g([path(bubble(-w / 2, -42, w, 78, side === 1), side === 1 ? LEAF : "#FFFFFF"), say(text, 0, 12, 42, PINE)], { anim: "yap", delay: 1.4 + i * 1.33 })], { x, y });
});

const CAST = [
  buddy(PAIR[0], look, -270, 0, 1.08, { face: "grin", arms: ["wave", "down"], look: 0.7 }),
  buddy(PAIR[1], look, 270, 0, 1.08, { face: "grin", arms: ["down", "wave"], look: -0.7, delay: 0.5 }),
  BOARD,
  ...CHATTER,
];
const SKY = doodles("landing", PINE, 2000);
const VIEW: [number, number, number] = [-540, -590, 1080];

export default function Landing({ onStart, onSample }: { onStart: () => void; onSample: (kind: "duo" | "group") => void }) {
  const ready = useFonts();
  const [before, after] = TAGLINE.split("yapping, ");
  return (
    <main className="film relative flex min-h-dvh flex-col overflow-hidden" style={{ background: `linear-gradient(${SKIES.dawn.top}, ${SKIES.dawn.bottom} 75%)` }}>
      {ready && <div className="absolute inset-0" aria-hidden><Art nodes={SKY} h={1900} fit="xMidYMin slice" /></div>}
      <div className="relative z-10 mx-auto w-full max-w-3xl px-6 pt-5 text-center">
        <p className="text-2xl font-extrabold tracking-[-0.02em]">{APP_NAME}</p>
        <h1 className="hero mt-[clamp(.5rem,2.4dvh,2rem)] text-[clamp(2.3rem,min(11.4vw,7.6dvh),5.4rem)] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance">
          {before}
          <span className="whitespace-nowrap"><span className="said inline-block rounded-[.32em] rounded-br-[.08em] bg-leaf px-[.2em] pb-[.06em]">yapping</span>,</span>{" "}
          {after}
        </h1>
        <p className="mx-auto mt-[min(1rem,1.8dvh)] max-w-[34ch] text-xl leading-snug text-balance">
          Your WhatsApp {YEAR}, wrapped up as a short animated film.
        </p>
        <button onClick={onStart} className="mt-[min(1.25rem,2.2dvh)] rounded-full bg-leaf px-9 py-[min(1rem,1.9dvh)] text-2xl font-extrabold transition-transform active:scale-95">Make my film</button>
        <p className="mt-1 text-[clamp(1rem,4.5vw,1.125rem)]">
          or watch a sample:{" "}
          <button onClick={() => onSample("duo")} className="py-2 font-bold underline underline-offset-4">two friends</button>
          {", "}
          <button onClick={() => onSample("group")} className="py-2 font-bold underline underline-offset-4">a group</button>
        </p>
      </div>
      <div className="relative mt-auto min-h-48 flex-1" aria-hidden>
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[42%] w-full"><path d="M0 8Q28 -2 60 6T100 4V20H0Z" fill={SKIES.dawn.hill} /></svg>
        {ready && <Art nodes={SUN} h={660} view={VIEW} fit="xMidYMax meet" />}
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[24%] w-full"><path d="M0 5Q50 -3 100 5V20H0Z" fill={SKIES.dawn.ground} /></svg>
        {ready && <Art nodes={CAST} h={660} view={VIEW} fit="xMidYMax meet" />}
      </div>
      <div className="relative z-10 -mt-px px-4 pb-3 text-center text-balance" style={{ background: SKIES.dawn.ground }}>
        <p className="font-bold">Your messages and names never leave your device.</p>
        <p className="text-sm">Not connected to WhatsApp or Meta.</p>
      </div>
    </main>
  );
}
