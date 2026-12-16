"use client";

import { useEffect, useRef, useState } from "react";
import type { Picture, Summary } from "@/lib/chat.worker";

const MAX_PHOTOS = 4;
const TOP_STICKERS = 3;
const PAGE = 12;

interface Props {
  summary: Summary;
  getImages: (kind: "photos" | "stickers", from: number, count: number) => Promise<Picture[]>;
  photos: Picture[];
  onPhotos: (v: Picture[]) => void;
  stickers: Picture[];
  onStickers: (v: Picture[]) => void;
}

export default function MediaPicker({ summary, getImages, photos, onPhotos, stickers, onStickers }: Props) {
  const [found, setFound] = useState<Picture[]>([]);
  const [tops, setTops] = useState<Picture[]>([]);
  const [next, setNext] = useState(0);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  async function more() {
    setBusy(true);
    const page = await getImages("photos", next, PAGE);
    setFound((f) => [...f, ...page]);
    setNext(next + PAGE);
    setBusy(false);
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (summary.photos) void more();
    if (summary.stickers) {
      void getImages("stickers", 0, 9).then((list) => {
        setTops(list);
        if (!stickers.length) onStickers(list.slice(0, TOP_STICKERS));
      });
    }
    // Runs once: the file can't change while this screen is open.
  });

  return (
    <>
      {tops.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em]">Your top stickers</h2>
          <p className="mt-1">Your most sent this year. Tap to swap, up to {TOP_STICKERS}.</p>
          <Grid
            items={tops} chosen={stickers} max={TOP_STICKERS} label="Sticker" fit="object-contain p-2"
            onChange={(v) => onStickers([...v].sort((a, b) => a.id - b.id))}
            badge={(s) => `${s.count}×`}
          />
        </section>
      )}
      {summary.photos > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em]">Pick your photos</h2>
          <p className="mt-1">Choose up to {MAX_PHOTOS}, or skip this. They stay on your phone.</p>
          <Grid items={found} chosen={photos} max={MAX_PHOTOS} label="Photo" fit="object-cover" onChange={onPhotos} />
          {busy && <p role="status" className="mt-3">Opening photos…</p>}
          {!busy && !found.length && <p className="mt-3">These photos can't be opened in this browser.</p>}
          {!busy && next < summary.photos && (
            <button onClick={more} className="mt-2 py-2 font-bold underline underline-offset-4">Show older photos</button>
          )}
        </section>
      )}
    </>
  );
}

interface GridProps {
  items: Picture[];
  chosen: Picture[];
  max: number;
  label: string;
  fit: string;
  onChange: (v: Picture[]) => void;
  badge?: (p: Picture) => string;
}

function Grid({ items, chosen, max, label, fit, onChange, badge }: GridProps) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
      {items.map((item) => {
        const at = chosen.findIndex((c) => c.id === item.id);
        const on = at >= 0;
        return (
          <button
            key={item.id}
            aria-pressed={on}
            aria-label={`${label} ${item.id + 1}`}
            disabled={!on && chosen.length >= max}
            onClick={() => onChange(on ? chosen.filter((c) => c.id !== item.id) : [...chosen, item])}
            className={`relative aspect-square overflow-hidden rounded-2xl bg-card transition-opacity disabled:opacity-45 ${on ? "ring-4 ring-pine" : ""}`}
          >
            <Thumb blob={item.blob} className={`size-full ${fit}`} />
            {on && <span className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-pine font-bold text-white">✓</span>}
            {badge && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-white px-2 text-sm font-bold text-pine">{badge(item)}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Thumb({ blob, className }: { blob: Blob; className: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" className={className} /> : null;
}
