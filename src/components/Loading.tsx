"use client";

import { useEffect, useMemo, useState } from "react";
import type { Line } from "@/lib/banter";
import { buddy, type Face } from "@/lib/buddy";
import { PAIR } from "./Landing";
import { Cast, useFonts } from "./SceneView";

const CREW = { film: "", music: "warm", tint: "coral", youWear: "headphones", theyWear: "cap", motion: "bouncy", lead: "split" } as const;
/** Seconds for one message, half of it spent typing. */
const TURN = 1.8;
const SHOWN = 3;
const VIEW: [number, number, number] = [-390, -400, 780];
/** Seconds before offering a way out of a slow answer. */
const PATIENCE = 18;
const STEPS: [until: number, text: string][] = [[3, "Reading the numbers"], [6, "Picking the cast"], [11, "Writing the script"], [Infinity, "Adding the music"]];

export interface Making { lines: Line[]; onSkip: () => void }

/** With `making`, the cast chats until the film is ready. Without it, a short wait with one line. */
export default function Loading({ text, making }: { text: string; making?: Making }) {
  const ready = useFonts();
  const [half, setHalf] = useState(0);
  useEffect(() => {
    if (!making) return;
    const id = setInterval(() => setHalf((h) => h + 1), (TURN / 2) * 1000);
    return () => clearInterval(id);
  }, [making]);

  const seconds = (half * TURN) / 2;
  const lines = making?.lines ?? [];
  const sent = Math.min(lines.length, Math.floor(half / 2));
  const typing = half % 2 === 1 ? lines[sent] : undefined;
  const speaker = typing?.mine ?? lines[sent - 1]?.mine;
  const step = making ? STEPS.find(([until]) => seconds < until)![1] : text;

  const cast = useMemo(() => {
    const face = (mine: boolean): Face => (speaker === undefined ? "smile" : speaker === mine ? "grin" : "smile");
    return [
      buddy(PAIR[0], CREW, -185, 0, 0.95, { face: face(false), arms: [speaker === false ? "wave" : "down", "hip"], look: 0.8 }),
      buddy(PAIR[1], CREW, 185, 0, 0.95, { face: face(true), arms: ["hip", speaker === true ? "wave" : "down"], look: -0.8, delay: 0.4 }),
    ];
  }, [speaker]);

  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center px-6 py-4">
      {making && (
        <div className="flex h-[min(14rem,31dvh)] flex-col justify-end gap-2 overflow-hidden text-lg leading-snug font-semibold" aria-hidden>
          {lines.slice(Math.max(0, sent - SHOWN), sent).map((l) => <Bubble key={l.text} mine={l.mine}>{l.text}</Bubble>)}
          {typing && (
            <Bubble key={`typing-${sent}`} mine={typing.mine}>
              <span className="typing flex h-6 items-center gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="size-2.5 rounded-full bg-pine" />)}</span>
            </Bubble>
          )}
        </div>
      )}
      <div className="relative mt-3 h-[min(12rem,26dvh)] w-[min(21rem,86vw)] justify-self-center" aria-hidden>
        {ready > 0 && <Cast nodes={cast} h={430} view={VIEW} />}
      </div>
      <div className="mt-4 grid h-32 content-start justify-items-center gap-3 text-center">
        <p key={step} className="cut-in text-3xl font-extrabold" aria-live="polite">{step}</p>
        {making ? (
          <>
            {/* Nobody knows how long the answer takes, so the bar slows down as it fills and never claims to be done. */}
            <div className="h-3 w-64 overflow-hidden rounded-full bg-card" aria-hidden><div className="filling h-full origin-left rounded-full bg-mine" /></div>
            {seconds < PATIENCE
              ? <p>Usually 10 to 15 seconds</p>
              : <button onClick={making.onSkip} className="py-1 font-bold underline underline-offset-4">Taking too long? Use ready-made captions</button>}
          </>
        ) : (
          <div className="typing flex gap-2" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-3 rounded-full bg-pine" />)}</div>
        )}
      </div>
    </main>
  );
}

function Bubble({ mine, children }: { mine: boolean; children: React.ReactNode }) {
  return (
    <div className={`bubble-in w-fit max-w-[82%] shrink-0 rounded-3xl px-4 py-2.5 ${mine ? "self-end rounded-br-md bg-mine" : "self-start rounded-bl-md bg-card"}`}>{children}</div>
  );
}
