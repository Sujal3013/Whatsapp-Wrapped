"use client";

import { useEffect, useRef, useState } from "react";
import { YEAR } from "@/lib/config";

// Steps follow faq.whatsapp.com/1180414079177245, which differs by platform.
const GUIDES = {
  iphone: {
    tab: "iPhone",
    steps: ["Open the chat in WhatsApp", "Tap the name at the top", "Tap Export chat", "If it asks, choose Without media", "Tap Save to Files"],
    key: 3,
    note: "WhatsApp only asks if the chat has media. Without it, far more messages fit, so your film can cover the whole year.",
  },
  android: {
    tab: "Android",
    steps: ["Open the chat in WhatsApp", "Tap ⋮, then More", "Tap Export chat", "If it asks, choose Without media", "Save the file, or send it to yourself and download it"],
    key: 3,
    note: "Without media, far more messages fit, so your film can cover the whole year.",
  },
  computer: {
    tab: "Computer",
    steps: ["Open the chat on WhatsApp Web", "Click ⋮, then Export chat", `Choose Custom date range, from 1 January ${YEAR} to today`, "Click Export"],
    key: 2,
    note: "Computer exports never include photos or stickers. To add those, export from your phone.",
  },
};
type Device = keyof typeof GUIDES;

export default function Upload({ error, notice, onFile, onBack }: { error?: string; notice?: string; onFile: (file: File) => void; onBack: () => void }) {
  const [device, setDevice] = useState<Device>("android");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    // iPads call themselves Macs, but only they have a touch screen.
    if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) setDevice("iphone");
    else if (!/Android/.test(ua)) setDevice("computer");
  }, []);

  const guide = GUIDES[device];

  return (
    <main className="mx-auto max-w-xl px-6 py-8">
      <button onClick={onBack} className="-ml-2 p-2 font-bold">← Back</button>
      <h1 className="mt-4 text-5xl leading-[0.95] font-extrabold tracking-[-0.02em]">Add your chat</h1>

      {(error ?? notice) && (
        <p role={error ? "alert" : "status"} className="mt-6 rounded-3xl bg-pine px-5 py-4 text-lg text-white">{error ?? notice}</p>
      )}

      <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Where you use WhatsApp">
        {(Object.keys(GUIDES) as Device[]).map((p) => (
          <button
            key={p}
            onClick={() => setDevice(p)}
            aria-pressed={device === p}
            className="rounded-full px-5 py-2.5 font-bold ring-2 ring-pine aria-pressed:bg-pine aria-pressed:text-white"
          >
            {GUIDES[p].tab}
          </button>
        ))}
      </div>
      <ol className="mt-5 space-y-2.5 text-xl">
        {guide.steps.map((step, i) => (
          <li key={step} className="flex gap-4">
            <span className="w-5 shrink-0 text-right font-extrabold tabular-nums">{i + 1}</span>
            <span className={i === guide.key ? "font-extrabold" : ""}>{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 max-w-[46ch]">{guide.note}</p>
      {device !== "computer" && (
        <details className="mt-2 max-w-[46ch]">
          <summary className="py-2 font-bold">Want your stickers and photos in it?</summary>
          <p>At step 4, choose to include media instead. Your film can then show your top stickers and photos you pick. In a busy chat, WhatsApp leaves out older messages to make room.</p>
        </details>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file) onFile(file);
        }}
        className={`mt-6 rounded-[2rem] p-6 transition-colors ${over ? "bg-sun" : "bg-card"}`}
      >
        <input
          ref={input}
          type="file"
          accept=".zip,.txt,application/zip,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-label="Chat file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onFile(file);
          }}
        />
        <p className="mb-3 text-xl font-extrabold">Got the file? Add it here</p>
        <button onClick={() => input.current?.click()} className="w-full rounded-full bg-mine px-6 py-4 text-xl font-bold text-pine transition-transform active:scale-[.98]">
          Choose the file
        </button>
        <p className="mt-3">
          {device === "computer" && "Or drop it here. "}It ends in .zip or .txt. It's read on this device and never uploaded, so a big file is fine.
        </p>
      </div>
    </main>
  );
}
