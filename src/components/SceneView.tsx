"use client";

import { memo, useEffect, useId, useState } from "react";
import type { Motion } from "@/lib/look";
import { emojiArt, EMOJI_BOX, fontsReady, storyFont } from "@/lib/paint";
import { W, type Scene } from "@/lib/scene";
import type { Node } from "@/lib/shapes";

/** True once the fonts are in, because text is measured before it's placed. */
export function useFonts() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void fontsReady().then(() => live && setReady(true));
    return () => { live = false; };
  }, []);
  return ready;
}

interface Shot { id: number; key: string; scene: Scene; dir: number }

interface Props {
  scene: Scene;
  /** A new key is a new shot, and the camera moves to it. */
  shot: string;
  /** 1 pans forward, -1 back, 0 fades. */
  dir: number;
  label: string;
  motion: Motion;
  paused?: boolean;
}

/** Shows a scene. The sky and ground fade from one to the next while the camera pans between the characters. */
export default function SceneView({ scene, shot, dir, label, motion, paused }: Props) {
  const [shots, setShots] = useState<Shot[]>([{ id: 0, key: shot, scene, dir: 0 }]);
  const latest = shots[shots.length - 1];
  if (latest.key !== shot) setShots([latest, { id: latest.id + 1, key: shot, scene, dir }]);
  else if (latest.scene !== scene) setShots([...shots.slice(0, -1), { ...latest, scene }]);

  useEffect(() => {
    if (shots.length < 2) return;
    const id = setTimeout(() => setShots((s) => s.slice(-1)), 900);
    return () => clearTimeout(id);
  }, [latest.id, shots.length]);

  return (
    <div className={`film absolute inset-0 overflow-hidden motion-${motion} ${paused ? "paused" : ""}`} style={{ background: latest.scene.sky.ground }}>
      {shots.map((s, i) => <Art key={`b${s.id}`} h={s.scene.h} nodes={s.scene.back} className={i ? "cut-in" : ""} />)}
      {shots.map((s, i) => {
        const leaving = i < shots.length - 1;
        return (
          <Art
            key={`f${s.id}`} h={s.scene.h} nodes={s.scene.front} label={leaving ? undefined : `${label}. ${s.scene.text}`}
            className={leaving ? (latest.dir ? "pan-out" : "cut-out") : s.id === 0 ? "" : s.dir ? "pan-in" : "cut-in"}
            style={{ "--dir": leaving ? latest.dir : s.dir } as React.CSSProperties}
          />
        );
      })}
    </div>
  );
}

interface ArtProps {
  nodes: Node[];
  h: number;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
  /** Left, top and width of the visible area, when it isn't a whole scene. */
  view?: [number, number, number];
  fit?: string;
}

export const Art = memo(function Art({ nodes, h, className = "", style, label, view = [0, 0, W], fit = "xMidYMax slice" }: ArtProps) {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <svg
      viewBox={`${view[0]} ${view[1]} ${view[2]} ${h}`} preserveAspectRatio={fit} className={`art absolute inset-0 size-full ${className}`}
      style={{ fontFamily: storyFont(), ...style }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    >
      {nodes.map((n, i) => <Shape key={i} n={n} id={`${id}-${i}`} />)}
    </svg>
  );
});

function Shape({ n, id }: { n: Node; id: string }) {
  switch (n.type) {
    case "g": {
      const s = n.s ?? 1;
      const inside = n.nodes.map((c, i) => <Shape key={i} n={c} id={`${id}-${i}`} />);
      const move = [
        n.x || n.y ? `translate(${n.x ?? 0} ${n.y ?? 0})` : "",
        n.rot ? `rotate(${n.rot})` : "",
        s !== 1 || n.flip ? `scale(${n.flip ? -s : s} ${s})` : "",
      ].join(" ").trim();
      return (
        <g transform={move || undefined} opacity={n.opacity}>
          {n.anim ? <g className={`a-${n.anim}`} style={{ animationDelay: `${n.delay ?? 0}s`, "--from": `${n.from ?? 0}deg` } as React.CSSProperties}>{inside}</g> : inside}
        </g>
      );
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
