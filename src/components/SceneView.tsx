"use client";

import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Motion } from "@/lib/look";
import { emojiArt, EMOJI_BOX, fontsArrived, fontsReady } from "@/lib/paint";
import { W, type Scene } from "@/lib/scene";
import type { Node } from "@/lib/shapes";
import { drawSheet, makeSheet, type Reel } from "@/lib/sprites";
import { CAMERA, moment, play } from "@/lib/stage";

/**
 * 0 until text can be measured. Never waits long: a phone on a weak connection may not get the fonts
 * at all, and the film has to play anyway. Goes up again if they arrive later, so text is laid out afresh.
 */
export function useFonts() {
  const [ready, setReady] = useState(0);
  useEffect(() => {
    let live = true;
    void fontsReady().then(() => live && setReady((r) => Math.max(r, 1)));
    void fontsArrived().then((ok) => live && ok && setReady(2));
    return () => { live = false; };
  }, []);
  return ready;
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Sharper than this costs a phone memory it needs, for a difference few can see. */
const density = () => Math.min(2, devicePixelRatio || 1);

/**
 * Calls `draw` with the seconds since the last call, every frame while lively and half as often otherwise.
 * Returns true, and stops, if this device can't draw: show a still picture then, never an empty space.
 */
function useFrames(draw: (passed: number) => boolean) {
  const [broken, setBroken] = useState(false);
  const latest = useRef(draw);
  useLayoutEffect(() => { latest.current = draw; });
  useEffect(() => {
    let id = 0;
    let last = performance.now();
    let lively = true;
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      if (!lively && now - last < 30) return;
      // After a pause in another app, carry on from where it was instead of jumping ahead.
      try {
        lively = latest.current(Math.min(0.1, (now - last) / 1000));
      } catch (e) {
        console.error("Animation stopped:", e);
        cancelAnimationFrame(id);
        setBroken(true);
      }
      last = now;
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, []);
  return broken;
}
const pen = (c: HTMLCanvasElement, o?: CanvasRenderingContext2DSettings) => {
  const made = c.getContext("2d", o);
  if (!made) throw new Error("No canvas");
  return made;
};

interface Props {
  scene: Scene;
  /** The scene likely to come next, drawn ahead so the camera can move at once. */
  next?: Scene;
  /** A new key is a new shot, and the camera moves to it. */
  shot: string;
  /** 1 pans forward, -1 back, 0 fades. */
  dir: number;
  label: string;
  motion: Motion;
  paused?: boolean;
}
type Sheet = Reel<HTMLCanvasElement>;
interface Now { key: string; scene: Scene; reel: Sheet; t: number; dir: number; before: { scene: Scene; reel: Sheet; seconds: number } | null }
const free = (reel: Sheet) => { reel.sheet.width = reel.sheet.height = 0; };

/**
 * Plays a scene on one canvas. Every moving part used to be its own layer, and phones ran out of
 * graphics memory: dozens of layers, with blank patches where characters should be.
 */
export default function SceneView({ scene, next, shot, dir, label, motion, paused }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef<Now | null>(null);
  const drawn = useRef<{ reel: Sheet; t: number } | null>(null);
  const sheets = useRef(new Map<Scene, Promise<Sheet>>());
  const failed = useRef<Error | null>(null);

  const sheetFor = async (s: Scene) => {
    // Without a canvas the scenes are still pictures, which need no sheets.
    if (!canvas.current) throw new Error("No canvas");
    let made = sheets.current.get(s);
    if (!made) {
      made = makeSheet(s, motion, (canvas.current.clientWidth * density()) / W);
      sheets.current.set(s, made);
      made.catch(() => sheets.current.delete(s));
    }
    return made;
  };
  /** Gives back the memory of every other sheet. */
  const keepOnly = (...keep: (Scene | undefined)[]) => {
    for (const [s, made] of sheets.current) {
      if (keep.includes(s)) continue;
      sheets.current.delete(s);
      void made.then(free, () => {});
    }
  };

  useEffect(() => {
    let live = true;
    void sheetFor(scene).then((reel) => {
      if (!live) return;
      const old = now.current;
      now.current =
        old?.key === shot
          ? { ...old, scene, reel, before: null } // Laid out again, for a new screen size or fonts that came late.
          : { key: shot, scene, reel, t: 0, dir, before: old && { scene: old.scene, reel: old.reel, seconds: old.t } };
      keepOnly(scene, next, now.current.before?.scene);
    }, (e) => { failed.current = e; });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, shot]);

  useEffect(() => {
    if (!next) return;
    // Once the camera has settled, so drawing ahead never makes it stutter.
    const id = setTimeout(() => void sheetFor(next).catch(() => {}), 1400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next]);

  useEffect(() => () => {
    now.current = null;
    keepOnly();
  }, []);

  const broken = useFrames((passed) => {
    const c = canvas.current;
    const n = now.current;
    if (failed.current) throw failed.current;
    if (!c || !n) return true;
    const calm = still();
    if (calm) n.t = Math.max(n.t, n.reel.settled, CAMERA);
    else if (!paused) n.t += passed;
    if (n.before && n.t >= CAMERA) {
      n.before = null;
      keepOnly(n.scene, next);
    }
    const [w, h] = [Math.round(c.clientWidth * density()), Math.round(c.clientHeight * density())];
    const resized = c.width !== w || c.height !== h;
    if (!resized && drawn.current?.reel === n.reel && drawn.current.t === n.t) return false;
    if (resized) [c.width, c.height] = [w, h];
    moment(pen(c, { alpha: false }), n, n.t, { px: w / W, width: W, motion });
    drawn.current = { reel: n.reel, t: n.t };
    return n.t < Math.max(CAMERA, n.reel.settled) + 0.2;
  });

  const all = useMemo(() => [...scene.back, ...scene.front], [scene]);
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(${scene.sky.top}, ${scene.sky.bottom})` }}>
      <div role="img" aria-label={`${label}. ${scene.text}`} className="absolute inset-0">
        {broken ? <Art nodes={all} h={scene.h} /> : <canvas ref={canvas} className="absolute inset-0 size-full" />}
      </div>
    </div>
  );
}

interface CastProps { nodes: Node[]; h: number; /** Left, top and width of the visible area. */ view: [number, number, number]; motion?: Motion }

/** Characters on a see-through canvas, standing on the bottom edge. For pages outside the film. */
export const Cast = memo(function Cast({ nodes, h, view, motion = "bouncy" }: CastProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<{ nodes: Node[]; px: number; reel: Sheet } | null>(null);
  const t = useRef(0);
  useEffect(() => () => {
    if (sheet.current) sheet.current.reel.sheet.width = sheet.current.reel.sheet.height = 0;
    sheet.current = null;
  }, []);
  const broken = useFrames((passed) => {
    const c = canvas.current;
    if (!c || !c.clientWidth) return true;
    const [w, height] = [Math.round(c.clientWidth * density()), Math.round(c.clientHeight * density())];
    if (c.width !== w || c.height !== height) [c.width, c.height] = [w, height];
    const px = Math.min(w / view[2], height / h);
    if (sheet.current?.nodes !== nodes || sheet.current.px !== px) {
      if (sheet.current) sheet.current.reel.sheet.width = sheet.current.reel.sheet.height = 0;
      sheet.current = { nodes, px, reel: drawSheet([], nodes, new Map(), motion, px) };
    }
    const { reel } = sheet.current;
    const calm = still();
    t.current = calm ? Math.max(t.current, reel.settled) : t.current + passed;
    const ink = pen(c);
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, w, height);
    ink.setTransform(px, 0, 0, px, (w - view[2] * px) / 2 - view[0] * px, height - (view[1] + h) * px);
    play(ink, reel.front, reel.sheet, t.current, 1, motion);
    return !calm && t.current < reel.settled + 0.2;
  });
  // Messages that come and go would all pile up in a still picture.
  if (broken) return <Art nodes={nodes.filter((n) => !JSON.stringify(n).includes('"yap"'))} h={h} view={view} fit="xMidYMax meet" />;
  return <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />;
});

interface ArtProps {
  nodes: Node[];
  h: number;
  className?: string;
  /** Left, top and width of the visible area, when it isn't a whole scene. */
  view?: [number, number, number];
  fit?: string;
}

/** A drawing that stands still, as shapes, so it's sharp at any size. */
export const Art = memo(function Art({ nodes, h, className = "", view = [0, 0, W], fit = "xMidYMax slice" }: ArtProps) {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <svg viewBox={`${view[0]} ${view[1]} ${view[2]} ${h}`} preserveAspectRatio={fit} className={`absolute inset-0 size-full ${className}`} style={{ fontFamily: "var(--font-figtree), var(--font-anek), sans-serif" }} aria-hidden>
      {nodes.map((n, i) => <Shape key={i} n={n} id={`${id}-${i}`} />)}
    </svg>
  );
});

function Shape({ n, id }: { n: Node; id: string }) {
  switch (n.type) {
    case "g": {
      const s = n.s ?? 1;
      const move = [
        n.x || n.y ? `translate(${n.x ?? 0} ${n.y ?? 0})` : "",
        n.rot ? `rotate(${n.rot})` : "",
        s !== 1 || n.flip ? `scale(${n.flip ? -s : s} ${s})` : "",
      ].join(" ").trim();
      return <g transform={move || undefined} opacity={n.opacity}>{n.nodes.map((c, i) => <Shape key={i} n={c} id={`${id}-${i}`} />)}</g>;
    }
    case "path": {
      const gradient = n.fill && typeof n.fill !== "string" ? n.fill : null;
      return (
        <>
          {gradient && (
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={n.span?.[0] ?? 0} y2={n.span?.[1] ?? 1}>
              <stop stopColor={gradient[0]} /><stop offset="1" stopColor={gradient[1]} />
            </linearGradient>
          )}
          <path
            d={n.d} fill={gradient ? `url(#${id})` : ((n.fill as string) ?? "none")} stroke={n.stroke} strokeWidth={n.sw}
            strokeLinecap="round" strokeLinejoin="round" strokeDasharray={n.dash} opacity={n.opacity}
          />
        </>
      );
    }
    case "text":
      return <text x={n.x} y={n.y} fontSize={n.size} fontWeight={n.weight} fill={n.fill} opacity={n.opacity} textAnchor={n.anchor}>{n.text}</text>;
    case "emoji": {
      const s = n.size * EMOJI_BOX;
      return <image href={emojiArt(n.emoji, n.sticker).url} x={n.x - s / 2} y={n.y - s / 2} width={s} height={s} transform={n.rot ? `rotate(${n.rot} ${n.x} ${n.y})` : undefined} />;
    }
    case "image":
      return (
        <svg x={n.x} y={n.y} width={n.w} height={n.h}>
          <image href={n.url} width="100%" height="100%" preserveAspectRatio={`xMidYMid ${n.fit === "cover" ? "slice" : "meet"}`} />
        </svg>
      );
  }
}
