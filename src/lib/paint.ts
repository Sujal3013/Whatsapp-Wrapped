import { footer, W, type Measure, type Scene } from "./scene";
import type { Fill, Node } from "./shapes";

let ruler: CanvasRenderingContext2D | null = null;
let family = "";

export function storyFont() {
  if (!family) {
    const css = getComputedStyle(document.documentElement);
    family = [css.getPropertyValue("--font-figtree"), css.getPropertyValue("--font-anek")].map((f) => f.trim()).filter(Boolean).join(", ") || "sans-serif";
  }
  return family;
}
let loading: Promise<boolean> | null = null;
/** Whether every weight used in the scenes came through. Never fails, however bad the connection. */
export const fontsArrived = () => (loading ??= Promise.all([500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px ${storyFont()}`, "Aa"))).then(() => true, () => false));
/** Waits for the fonts, but not for long: the phone's own font is better than an empty screen. */
export const fontsReady = () => Promise.race([fontsArrived(), new Promise((r) => setTimeout(r, 2500))]).then(() => undefined);

export const measure: Measure = (text, size, weight) => {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `${weight} ${size}px ${storyFont()}`;
  return ruler.measureText(text).width;
};

const cache = new Map<string, { canvas: HTMLCanvasElement; url: string }>();
const layer = (size: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  draw(canvas.getContext("2d")!);
  return canvas;
};

/** An emoji drawn once and centred on its own ink, optionally with a white sticker edge. */
export function emojiArt(emoji: string, sticker = false) {
  const key = emoji + sticker;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 320;
  const art = layer(S, (c) => {
    c.font = `230px ${storyFont()}`;
    c.textAlign = "center";
    const m = c.measureText(emoji);
    c.fillText(emoji, S / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, S / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  });
  let canvas = art;
  if (sticker) {
    const white = layer(S, (c) => {
      c.drawImage(art, 0, 0);
      c.globalCompositeOperation = "source-in";
      c.fillStyle = "#fff";
      c.fillRect(0, 0, S, S);
    });
    canvas = layer(S, (c) => {
      for (let i = 0; i < 24; i++) c.drawImage(white, Math.cos((i / 24) * Math.PI * 2) * 13, Math.sin((i / 24) * Math.PI * 2) * 13);
      c.drawImage(art, 0, 0);
    });
  }
  const made = { canvas, url: canvas.toDataURL("image/png") };
  cache.set(key, made);
  return made;
}
/** Drawn size of the emoji picture for a wanted emoji size. */
export const EMOJI_BOX = 320 / 230;

export const urlsIn = (nodes: Node[]): string[] => nodes.flatMap((n) => (n.type === "g" ? urlsIn(n.nodes) : n.type === "image" ? [n.url] : []));

/** Opens pictures. One that won't open is left out. */
export async function loadImages(urls: string[]) {
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    urls.map(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode().then(() => images.set(url, image), () => {});
    }),
  );
  return images;
}

/** Paints a whole scene as the image people share. */
export async function paint(canvas: HTMLCanvasElement, scene: Scene, site: string) {
  await fontsReady();
  const images = await loadImages(urlsIn(scene.front));
  canvas.width = W;
  canvas.height = scene.h;
  const c = canvas.getContext("2d")!;
  for (const node of [...scene.back, ...scene.front, footer(scene, site)]) draw(c, node, images);
}

export function draw(c: CanvasRenderingContext2D, n: Node, images: Map<string, HTMLImageElement>) {
  c.save();
  if (n.type !== "image" && n.type !== "emoji") c.globalAlpha *= n.opacity ?? 1;
  if (n.type === "g") {
    c.translate(n.x ?? 0, n.y ?? 0);
    c.rotate(((n.rot ?? 0) * Math.PI) / 180);
    c.scale((n.s ?? 1) * (n.flip ? -1 : 1), n.s ?? 1);
    for (const child of n.nodes) draw(c, child, images);
  } else if (n.type === "path") {
    const p = new Path2D(n.d);
    if (n.fill) {
      c.fillStyle = fillFor(c, n.fill, n.span);
      c.fill(p);
    }
    if (n.stroke) {
      c.strokeStyle = n.stroke;
      c.lineWidth = n.sw ?? 1;
      c.lineCap = c.lineJoin = "round";
      if (n.dash) c.setLineDash(n.dash.split(" ").map(Number));
      c.stroke(p);
    }
  } else if (n.type === "text") {
    c.font = `${n.weight} ${n.size}px ${storyFont()}`;
    c.textAlign = n.anchor === "middle" ? "center" : n.anchor === "end" ? "right" : "left";
    c.fillStyle = n.fill;
    c.fillText(n.text, n.x, n.y);
  } else if (n.type === "emoji") {
    c.translate(n.x, n.y);
    c.rotate(((n.rot ?? 0) * Math.PI) / 180);
    const s = n.size * EMOJI_BOX;
    c.drawImage(emojiArt(n.emoji, n.sticker).canvas, -s / 2, -s / 2, s, s);
  } else {
    const image = images.get(n.url);
    if (!image) return c.restore();
    c.beginPath();
    c.rect(n.x, n.y, n.w, n.h);
    c.clip();
    const scale = Math[n.fit === "cover" ? "max" : "min"](n.w / image.naturalWidth, n.h / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    c.drawImage(image, n.x + (n.w - w) / 2, n.y + (n.h - h) / 2, w, h);
  }
  c.restore();
}

function fillFor(c: CanvasRenderingContext2D, fill: Fill, span: [number, number] = [0, 1]) {
  if (typeof fill === "string") return fill;
  const g = c.createLinearGradient(0, span[0], 0, span[1]);
  g.addColorStop(0, fill[0]);
  g.addColorStop(1, fill[1]);
  return g;
}
