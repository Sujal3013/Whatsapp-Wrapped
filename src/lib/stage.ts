import type { Motion } from "./look";
import { ease, move, PAN, type Moved } from "./motion";
import type { Reel, Step } from "./sprites";

/** Draws a moment of the film from a scene's sheet of pictures. Used on screen and for the video, so both match. */
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const CAMERA = 0.8;
const SKY = 0.6;

export function play(c: Pen, steps: Step[], sheet: CanvasImageSource, t: number, alpha: number, motion: Motion) {
  for (const step of steps) {
    if ("pic" in step) {
      const p = step.pic;
      c.globalAlpha = alpha;
      c.drawImage(sheet, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
      continue;
    }
    const at: Moved = { y: 0, rot: 0, sx: 1, sy: 1, alpha: 1 };
    move(step.anim, t - step.delay, motion, step.from, at);
    if (at.alpha * alpha < 0.004) continue;
    c.save();
    c.transform(...step.m);
    if (at.y) c.translate(0, at.y);
    if (at.rot) c.rotate((at.rot * Math.PI) / 180);
    if (at.sx !== 1 || at.sy !== 1) c.scale(at.sx, at.sy);
    play(c, step.kids, sheet, t, alpha * at.alpha, motion);
    c.restore();
  }
}

export interface Shot {
  reel: Reel<CanvasImageSource>;
  /** Seconds the scene before had played when the camera left it. */
  before: { reel: Reel<CanvasImageSource>; seconds: number } | null;
  /** 1 pans forward, -1 back, 0 fades. */
  dir: number;
}

/** One moment, with the camera move from the scene before. `px` is canvas pixels for each scene unit. */
export function moment(c: Pen, { reel, before, dir }: Shot, t: number, o: { px: number; width: number; motion: Motion }) {
  const { px, width, motion } = o;
  const left = (x: number) => c.setTransform(px, 0, 0, px, x * px, 0);
  left(0);
  if (before && t < SKY) {
    play(c, before.reel.back, before.reel.sheet, before.seconds + t, 1, motion);
    play(c, reel.back, reel.sheet, t, t / SKY, motion);
  } else play(c, reel.back, reel.sheet, t, 1, motion);
  let alpha = 1;
  if (before && dir && t < CAMERA) {
    const x = ease(PAN, t / CAMERA) * width * dir;
    left(-x);
    play(c, before.reel.front, before.reel.sheet, before.seconds + t, 1, motion);
    left(width * dir - x);
  } else if (before && !dir && t < SKY) {
    alpha = t / SKY;
    play(c, before.reel.front, before.reel.sheet, before.seconds + t, 1 - alpha, motion);
  }
  play(c, reel.front, reel.sheet, t, alpha, motion);
}
