/**
 * Shapes shared by the story (SVG) and the share image (canvas), so both look the same.
 * A group's children are drawn around its own (0, 0), which is also the point it turns around.
 */
export type Fill = string | [top: string, bottom: string];
/** Looping moves and entrances, defined in globals.css. The share image shows everything at rest. */
export type Anim =
  | "rise" | "pop" | "fade" | "drop" | "tip" | "grow"
  | "bob" | "sway" | "blink" | "wave" | "float" | "twinkle" | "glow"
  /** Landing page only, so videos don't know them. */
  | "clap" | "yap";

export interface G {
  type: "g";
  x?: number;
  y?: number;
  s?: number;
  flip?: boolean;
  rot?: number;
  anim?: Anim;
  /** Seconds. */
  delay?: number;
  /** For "tip": degrees to start from. */
  from?: number;
  opacity?: number;
  nodes: Node[];
}
export type Node =
  | G
  | { type: "path"; d: string; fill?: Fill; /** Top and bottom of a gradient fill. */ span?: [number, number]; stroke?: string; sw?: number; dash?: string; opacity?: number }
  | { type: "text"; x: number; y: number; text: string; size: number; weight: number; fill: string; anchor?: "start" | "middle" | "end"; opacity?: number }
  | { type: "emoji"; x: number; y: number; size: number; emoji: string; rot?: number; sticker?: boolean }
  | { type: "image"; x: number; y: number; w: number; h: number; url: string; fit: "cover" | "contain" };

export const g = (nodes: Node[], o: Omit<G, "type" | "nodes"> = {}): G => ({ type: "g", nodes, ...o });
export const path = (d: string, fill?: Fill, o: { span?: [number, number]; stroke?: string; sw?: number; dash?: string; opacity?: number } = {}): Node => ({ type: "path", d, fill, ...o });
export const line = (d: string, stroke: string, sw: number, o: { dash?: string; opacity?: number } = {}): Node => ({ type: "path", d, stroke, sw, ...o });

const r1 = (n: number) => Math.round(n * 10) / 10;
export const oval = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${r1(cx - rx)} ${r1(cy)}A${r1(rx)} ${r1(ry)} 0 1 1 ${r1(cx + rx)} ${r1(cy)}A${r1(rx)} ${r1(ry)} 0 1 1 ${r1(cx - rx)} ${r1(cy)}Z`;

export function rect(x: number, y: number, w: number, h: number, r: number | [number, number, number, number] = 0): string {
  const max = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.min(v, max));
  return `M${r1(x + tl)} ${r1(y)}H${r1(x + w - tr)}A${tr} ${tr} 0 0 1 ${r1(x + w)} ${r1(y + tr)}V${r1(y + h - br)}A${br} ${br} 0 0 1 ${r1(x + w - br)} ${r1(y + h)}H${r1(x + bl)}A${bl} ${bl} 0 0 1 ${r1(x)} ${r1(y + h - bl)}V${r1(y + tl)}A${tl} ${tl} 0 0 1 ${r1(x + tl)} ${r1(y)}Z`;
}

/** A small message bubble with a tail. */
export function bubble(x: number, y: number, w: number, h: number, mine: boolean): string {
  const r = Math.min(h / 2, 30);
  const t = h * 0.28;
  return mine
    ? `M${r1(x + r)} ${r1(y)}H${r1(x + w - r)}Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + r)}V${r1(y + h - t)}Q${r1(x + w + t * 0.2)} ${r1(y + h)} ${r1(x + w + t)} ${r1(y + h + t * 0.3)}Q${r1(x + w - t * 0.6)} ${r1(y + h + t * 0.3)} ${r1(x + w - t)} ${r1(y + h)}H${r1(x + r)}Q${r1(x)} ${r1(y + h)} ${r1(x)} ${r1(y + h - r)}V${r1(y + r)}Q${r1(x)} ${r1(y)} ${r1(x + r)} ${r1(y)}Z`
    : `M${r1(x + w - r)} ${r1(y)}H${r1(x + r)}Q${r1(x)} ${r1(y)} ${r1(x)} ${r1(y + r)}V${r1(y + h - t)}Q${r1(x - t * 0.2)} ${r1(y + h)} ${r1(x - t)} ${r1(y + h + t * 0.3)}Q${r1(x + t * 0.6)} ${r1(y + h + t * 0.3)} ${r1(x + t)} ${r1(y + h)}H${r1(x + w - r)}Q${r1(x + w)} ${r1(y + h)} ${r1(x + w)} ${r1(y + h - r)}V${r1(y + r)}Q${r1(x + w)} ${r1(y)} ${r1(x + w - r)} ${r1(y)}Z`;
}

/** Same seed, same drawing: the share image has to match the screen. */
export function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Line drawings for the sky, each in a 64 x 64 box around (0, 0). */
const DOODLES = [
  "M0 22C-30 4 -22 -22 -8 -20C-2 -19 0 -12 0 -10C0 -12 2 -19 8 -20C22 -22 30 4 0 22Z",
  "M-20 -14H14V8A14 14 0 0 1 0 22H-6A14 14 0 0 1 -20 8ZM14 -8H20A8 8 0 0 1 20 8H14M-12 -30Q-8 -25 -12 -20M0 -30Q4 -25 0 -20",
  "M-26 4L26 -22L8 24L-2 6ZM26 -22L-2 6",
  "M-10 18V-20L18 -26V12M-10 18A8 6 0 1 1 -26 18A8 6 0 1 1 -10 18M18 12A8 6 0 1 1 2 12A8 6 0 1 1 18 12",
  "M-26 -14H-12L-6 -22H8L14 -14H26V20H-26ZM11 3A11 11 0 1 1 -11 3A11 11 0 1 1 11 3",
  "M-24 -18H24V10H0L-12 22V10H-24ZM-10 -4H-9M0 -4H1M10 -4H11",
  "M0 -26L7 -8L26 -7L11 5L16 24L0 13L-16 24L-11 5L-26 -7L-7 -8Z",
  "M-22 16A12 12 0 0 1 -18 -6A16 16 0 0 1 12 -10A13 13 0 0 1 18 16Z",
  "M12 -24A26 26 0 1 0 24 12A22 22 0 0 1 12 -24Z",
  "M-24 0H24V24H-24ZM-24 10Q-18 16 -12 10T0 10T12 10T24 10M0 0V-12M0 -22Q6 -14 0 -12Q-6 -14 0 -22",
  "M-26 -16H26V18H-26ZM-26 -16L0 6L26 -16",
  "M4 -28L-16 4H0L-6 28L18 -6H2Z",
  "M0 26V-4M0 -4Q-24 -4 -22 -26Q0 -26 0 -4Q0 -18 20 -20Q22 -2 0 4",
  "M24 0A24 24 0 1 1 -24 0A24 24 0 1 1 24 0M-9 -6V-5M9 -6V-5M-11 7Q0 18 11 7",
  "M-20 22V-2A20 20 0 0 1 20 -2V22M-28 4H-18V22H-28ZM18 4H28V22H18Z",
  "M-28 0Q-14 -18 0 0T28 0M-28 14Q-14 -4 0 14T28 14",
];

export function doodles(seed: string, ink: string, h: number): Node[] {
  const rand = random(seed);
  const nodes: Node[] = [];
  for (let row = 0; row * 168 < h; row++) {
    for (let col = 0; col < 6; col++) {
      const x = (col + (row % 2 ? 0.8 : 0.3)) * 190 + (rand() - 0.5) * 50;
      const y = row * 168 + 70 + (rand() - 0.5) * 50;
      const d = DOODLES[Math.floor(rand() * DOODLES.length)];
      nodes.push(g([line(d, ink, 4)], { x: r1(x), y: r1(y), rot: Math.round((rand() - 0.5) * 50), s: r1(1 + rand() * 0.4), opacity: 0.09 }));
    }
  }
  return nodes;
}
