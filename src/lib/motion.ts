import type { Motion } from "./look";
import type { Anim } from "./shapes";

/**
 * The film's movements as plain maths, so a video frame can be drawn for any moment.
 */
type Curve = [number, number, number, number];
const EASE: Curve = [0.25, 0.1, 0.25, 1];
const IN_OUT: Curve = [0.42, 0, 0.58, 1];
export const PAN: Curve = [0.65, 0, 0.2, 1];
const PACE: Record<Motion, { ease: Curve; seconds: number }> = {
  bouncy: { ease: [0.3, 1.5, 0.5, 1], seconds: 0.6 },
  calm: { ease: [0.2, 0.7, 0.2, 1], seconds: 1 },
  snappy: { ease: [0.2, 0.9, 0.3, 1.1], seconds: 0.35 },
};

/** Same as CSS cubic-bezier(). */
export function ease([x1, y1, x2, y2]: Curve, x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (at(x1, x2, mid) < x) low = mid;
    else high = mid;
  }
  return at(y1, y2, (low + high) / 2);
}

export interface Moved { y: number; rot: number; sx: number; sy: number; alpha: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** There and back again, easing at both ends. */
const swing = (t: number, seconds: number) => {
  const p = (t / seconds) % 2;
  return p < 1 ? ease(IN_OUT, p) : 1 - ease(IN_OUT, p - 1);
};

/** Seconds an entrance lasts. 0 for the loops, which never end. */
export function entrance(anim: Anim, motion: Motion) {
  const pace = PACE[motion].seconds;
  return { rise: pace, pop: pace, drop: pace * 1.1, fade: 0.5, grow: 1.2, tip: 1.6 }[anim as string] ?? 0;
}

/** Where a group is `t` seconds after its own delay. */
export function move(anim: Anim, t: number, motion: Motion, from: number, out: Moved) {
  out.y = out.rot = 0;
  out.sx = out.sy = out.alpha = 1;
  const length = entrance(anim, motion);
  if (length) {
    if (t >= length) return;
    const curve = anim === "fade" ? EASE : anim === "grow" ? PACE.calm.ease : anim === "tip" ? ([0.4, 1.8, 0.5, 1] as Curve) : PACE[motion].ease;
    const p = ease(curve, t / length);
    if (anim === "tip") out.rot = mix(from, 0, p);
    else if (anim === "grow") {
      out.y = mix(160, 0, p);
      out.sx = out.sy = mix(0.7, 1, p);
    } else {
      out.alpha = Math.min(1, Math.max(0, p));
      if (anim === "rise") out.y = mix(70, 0, p);
      if (anim === "drop") out.y = mix(-220, 0, p);
      if (anim === "pop") out.sx = out.sy = mix(0.4, 1, p);
    }
    return;
  }
  if (t < 0) {
    if (anim === "yap") out.alpha = 0;
    return;
  }
  if (anim === "bob") out.y = -7 * swing(t, 1.2);
  else if (anim === "sway") out.rot = mix(-1.8, 1.8, swing(t, 3.6));
  else if (anim === "float") out.y = mix(8, -12, swing(t, 3.4));
  else if (anim === "wave") out.rot = mix(-14, 18, swing(t, 0.7));
  else if (anim === "twinkle") out.alpha = mix(0.25, 1, swing(t, 2.4));
  else if (anim === "glow") out.sx = out.sy = mix(1, 1.04, swing(t, 4));
  else if (anim === "clap") {
    // Snaps shut, waits, and opens again.
    const p = (t % 3.6) / 3.6;
    out.rot = p < 0.62 ? -24 : p < 0.68 ? mix(-24, 0, ease(EASE, (p - 0.62) / 0.06)) : p < 0.74 ? 0 : p < 0.88 ? mix(0, -24, ease(EASE, (p - 0.74) / 0.14)) : -24;
  } else if (anim === "yap") {
    // A message pops up, stays a moment and drifts away.
    const p = (t % 8) / 8;
    const up = ease(PAN, Math.min(1, p / 0.06));
    const gone = ease(EASE, Math.max(0, Math.min(1, (p - 0.26) / 0.07)));
    out.alpha = up * (1 - gone);
    out.sx = out.sy = mix(0.3, 1, up);
    out.y = mix(40, 0, up) - 120 * gone;
  } else if (anim === "blink") {
    const p = (t % 4.6) / 4.6;
    if (p > 0.94) out.sy = p < 0.97 ? mix(1, 0.08, ease(EASE, (p - 0.94) / 0.03)) : mix(0.08, 1, ease(EASE, (p - 0.97) / 0.03));
  }
}
