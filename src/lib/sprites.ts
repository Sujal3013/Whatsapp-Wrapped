import type { Motion } from "./look";
import { entrance } from "./motion";
import { draw, EMOJI_BOX, loadImages, measure, urlsIn } from "./paint";
import { W, type Scene } from "./scene";
import type { Anim, Node } from "./shapes";

/**
 * Turns a scene into one sheet of ready-drawn pictures and a list of how to move them.
 * Everything that stands still together becomes a single picture, so a video frame is only a
 * few dozen copies from the sheet. No shape, gradient or letter is drawn more than once.
 */
export type Matrix = [number, number, number, number, number, number];
export type Step =
  /** Copy from the sheet (first four, pixels) to the scene (last four, scene units). */
  | { pic: [number, number, number, number, number, number, number, number] }
  | { m: Matrix; anim: Anim; delay: number; from: number; kids: Step[] };
export interface Reel<S = ImageBitmap> {
  sheet: S;
  back: Step[];
  front: Step[];
  /** Seconds until every entrance has finished. */
  settled: number;
}

type Leaf = { node: Node; m: Matrix; alpha: number };
type Box = [left: number, top: number, right: number, bottom: number];

const ID: Matrix = [1, 0, 0, 1, 0, 0];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

let ruler: SVGPathElement | null = null;
const boxes = new Map<string, Box>();
/** The browser measures outlines exactly, curves included. */
function pathBox(d: string): Box {
  const hit = boxes.get(d);
  if (hit) return hit;
  if (!ruler) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("style", "position:absolute;width:0;height:0;visibility:hidden");
    svg.setAttribute("aria-hidden", "true");
    ruler = svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path"));
    document.body.append(svg);
  }
  ruler.setAttribute("d", d);
  const b = ruler.getBBox();
  const box: Box = [b.x, b.y, b.x + b.width, b.y + b.height];
  boxes.set(d, box);
  return box;
}

function leafBox(n: Node): Box {
  switch (n.type) {
    case "path": {
      const [l, t, r, b] = pathBox(n.d);
      const edge = n.stroke ? (n.sw ?? 1) / 2 : 0;
      return [l - edge, t - edge, r + edge, b + edge];
    }
    case "text": {
      const w = measure(n.text, n.size, n.weight);
      const x = n.x - (n.anchor === "middle" ? w / 2 : n.anchor === "end" ? w : 0);
      return [x - n.size * 0.1, n.y - n.size * 1.05, x + w + n.size * 0.1, n.y + n.size * 0.4];
    }
    case "emoji": {
      const r = (n.size * EMOJI_BOX * (n.rot ? 1.42 : 1)) / 2;
      return [n.x - r, n.y - r, n.x + r, n.y + r];
    }
    case "image":
      return [n.x, n.y, n.x + n.w, n.y + n.h];
    case "g":
      return [0, 0, 0, 0];
  }
}

const SHEET = 1600;
const GAP = 2;

/** For the video: a sheet that can be handed to another thread. */
export async function makeReel(scene: Scene, extra: Node[], images: Map<string, HTMLImageElement>, motion: Motion, px: number): Promise<Reel> {
  const { sheet: canvas, ...reel } = drawSheet([...scene.back, ...extra], scene.front, images, motion, px, scene.h);
  const sheet = await createImageBitmap(canvas);
  // Hand the memory back now: phones allow only so much canvas at once.
  canvas.width = canvas.height = 0;
  return { sheet, ...reel };
}

/** For the screen. A picture that can't be opened is left out, so the scene still plays. */
export async function makeSheet(scene: Scene, motion: Motion, px: number): Promise<Reel<HTMLCanvasElement>> {
  return drawSheet(scene.back, scene.front, await loadImages(urlsIn(scene.front)), motion, px, scene.h);
}

/** `px` is pixels for each scene unit. With `h`, whatever never moves is cut to the frame. */
export function drawSheet(behind: Node[], before: Node[], images: Map<string, HTMLImageElement>, motion: Motion, px: number, h?: number): Reel<HTMLCanvasElement> {
  const pictures: { leaves: Leaf[]; box: Box; s: number; w: number; h: number; pic: number[] }[] = [];
  let settled = 0;

  function film(nodes: Node[], s: number, root: boolean): Step[] {
    const steps: Step[] = [];
    let still: Leaf[] = [];
    const flush = () => {
      if (!still.length) return;
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const { node, m } of still) {
        const [l, t, r, b] = leafBox(node);
        for (const [x, y] of [[l, t], [r, t], [l, b], [r, b]]) {
          const X = m[0] * x + m[2] * y + m[4];
          const Y = m[1] * x + m[3] * y + m[5];
          box[0] = Math.min(box[0], X);
          box[1] = Math.min(box[1], Y);
          box[2] = Math.max(box[2], X);
          box[3] = Math.max(box[3], Y);
        }
      }
      // Whatever never moves can be cut to the frame.
      if (root && h) [box[0], box[1], box[2], box[3]] = [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(W, box[2]), Math.min(h, box[3])];
      const leaves = still;
      still = [];
      if (box[2] <= box[0] || box[3] <= box[1]) return;
      const w = Math.ceil((box[2] - box[0]) * s);
      const tall = Math.ceil((box[3] - box[1]) * s);
      const pic = [0, 0, w, tall, box[0], box[1], w / s, tall / s];
      pictures.push({ leaves, box, s, w, h: tall, pic });
      steps.push({ pic: pic as [number, number, number, number, number, number, number, number] });
    };
    const walk = (list: Node[], m: Matrix, alpha: number) => {
      for (const node of list) {
        if (node.type !== "g") {
          still.push({ node, m, alpha });
          continue;
        }
        const turn = ((node.rot ?? 0) * Math.PI) / 180;
        const size = node.s ?? 1;
        const [sin, cos] = [Math.sin(turn) * size, Math.cos(turn) * size];
        const side = node.flip ? -1 : 1;
        const inner = times(m, [cos * side, sin * side, -sin, cos, node.x ?? 0, node.y ?? 0]);
        const clear = alpha * (node.opacity ?? 1);
        if (!node.anim) {
          walk(node.nodes, inner, clear);
          continue;
        }
        flush();
        const delay = node.delay ?? 0;
        const length = entrance(node.anim, motion);
        if (length) settled = Math.max(settled, delay + length);
        // Groups that move are never see-through themselves, so `clear` is always 1 here.
        steps.push({ m: inner, anim: node.anim, delay, from: node.from ?? 0, kids: film(node.nodes, s * scaleOf(inner), false) });
      }
    };
    walk(nodes, ID, 1);
    flush();
    return steps;
  }

  const back = film(behind, px, true);
  const front = film(before, px, true);

  // Pack the pictures in rows, tallest first.
  let [x, y, row] = [0, 0, 0];
  const width = Math.max(SHEET, ...pictures.map((p) => p.w));
  for (const p of [...pictures].sort((a, b) => b.h - a.h)) {
    if (x + p.w > width) {
      x = 0;
      y += row + GAP;
      row = 0;
    }
    p.pic[0] = x;
    p.pic[1] = y;
    x += p.w + GAP;
    row = Math.max(row, p.h);
  }
  const canvas = Object.assign(document.createElement("canvas"), { width, height: y + row });
  // Kept in ordinary memory: the graphics chip copies it once, and the main processor can read it directly.
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  for (const { leaves, box, s, w, h, pic } of pictures) {
    c.save();
    c.beginPath();
    c.rect(pic[0], pic[1], w, h);
    c.clip();
    for (const { node, m, alpha } of leaves) {
      c.setTransform(s, 0, 0, s, pic[0] - box[0] * s, pic[1] - box[1] * s);
      c.transform(...m);
      c.globalAlpha = alpha;
      draw(c, node, images);
    }
    c.restore();
  }
  return { sheet: canvas, back, front, settled };
}
