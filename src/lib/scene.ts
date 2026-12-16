import { buddy, BUDDY_H, colours, HAT, wears, type Pose } from "./buddy";
import { APP_NAME, YEAR } from "./config";
import { CREAM, LEAF, PINE, SKIES, type Look, type Sky, type SkyId } from "./look";
import { bubble, doodles, g, line, oval, path, random, rect, type Node } from "./shapes";
import type { Person, Slide } from "./story";

/** Every scene is 1080 wide. Its height follows the screen, and is 1920 for share images. */
export const W = 1080;
export const H = 1920;
/** Room under the horizon for the subtitle and the buttons. */
const BAND = 430;
const EDGE = 76;
/** Height of one poll answer with its gap, on a narrow phone. */
const POLL_ROW = 185;

export type Measure = (text: string, size: number, weight: number) => number;

interface Art {
  /** Height it wants. */
  need: number;
  /** Most it may grow before it touches the sides. */
  max: number;
  nodes: Node[];
  /** Part of the sky, so the ground covers its lower edge. */
  far?: Node[];
}

export interface Scene {
  h: number;
  sky: Sky;
  /** Sky, doodles and ground. Stays put while the camera moves. */
  back: Node[];
  /** Words and characters. */
  front: Node[];
  /** Where the answers of a guess start. */
  pollY: number;
  /** For screen readers. */
  text: string;
}

const skyOf = (slide: Slide): SkyId => {
  switch (slide.id) {
    case "opening": case "streak": case "stickers": return "dawn";
    case "day": case "words": case "photos": return "golden";
    case "months": return "dusk";
    case "awards": case "personality": case "summary": return "night";
    case "hour": {
      const hour = slide.hours!.indexOf(Math.max(...slide.hours!));
      return hour < 5 || hour > 21 ? "night" : hour < 10 ? "dawn" : hour < 17 ? "day" : hour < 19 ? "golden" : "dusk";
    }
    default: return "day";
  }
};

export function buildScene(slide: Slide, look: Look, measure: Measure, o: { h?: number; asking?: boolean; prefix?: string } = {}): Scene {
  const h = Math.round(o.h ?? H);
  const ground = h - BAND;
  const skyId = skyOf(slide);
  const sky = SKIES[skyId];
  const dark = sky.ink === CREAM;
  const said: string[] = [];

  // ---- Type
  const wrap = (text: string, size: number, weight: number, width: number) => {
    const lines: string[] = [];
    let current = "";
    for (const word of text.split(" ")) {
      const next = current ? `${current} ${word}` : word;
      if (current && measure(next, size, weight) > width) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    return [...lines, current];
  };
  /** Largest size at which the text fits the width in at most `lines` lines. */
  const fit = (text: string, start: number, width: number, lines = 1, weight = 800) => {
    let size = start;
    while (size > 22 && (text.split(" ").some((w) => measure(w, size, weight) > width) || wrap(text, size, weight, width).length > lines)) size -= 2;
    return size;
  };
  const say = (text: string, x: number, y: number, size: number, weight: number, fill: string, anchor: "start" | "middle" | "end" = "start", opacity?: number): Node => {
    said.push(text);
    return { type: "text", x, y, text, size, weight, fill, anchor, opacity };
  };

  // ---- Heading: what the scene is about, like a chapter card.
  let y = 196;
  const heading: Node[] = [];
  const centred = slide.id === "opening" || slide.id === "summary";
  const tx = centred ? W / 2 : EDGE;
  const anchor = centred ? "middle" : "start";
  const add = (text: string, size: number, weight: number, o2: { lines?: number; gap?: number; leading?: number; delay?: number; opacity?: number } = {}) => {
    const s = fit(text, size, W - EDGE * 2, o2.lines ?? 1, weight);
    const leading = o2.leading ?? 1.02;
    const rows = wrap(text, s, weight, W - EDGE * 2).map((t, i) => say(t, tx, y + s * 0.8 + i * s * leading, s, weight, sky.ink, anchor, o2.opacity));
    heading.push(g(rows, { anim: "rise", delay: o2.delay ?? 0 }));
    y += rows.length * s * leading + (o2.gap ?? 18);
  };

  const pair = [...slide.members].sort((a, b) => Number(a.you) - Number(b.you));
  const stand = (people: Person[], at: number, s: number, pose: (p: Person, i: number) => Pose = () => ({})): Node[] =>
    people.map((p, i) => buddy(p, look, (i - (people.length - 1) / 2) * at, 0, s, { delay: i * 0.35, look: people.length > 1 ? (i < people.length / 2 ? 0.8 : -0.8) : 0, ...pose(p, i) }));
  const two = pair.length > 2 ? [pair[0], pair[pair.length - 1]] : pair;

  /** Art is drawn around the middle of the horizon, then sized to the space that's left. */
  let art: Art;

  if (o.asking && slide.guess) {
    add("Take a guess", 50, 700);
    add(slide.guess.question, 116, 800, { lines: 2, delay: 0.1 });
    art = { need: 330, max: 1.3, nodes: stand(two, 330, 0.95, (_, i) => ({ face: "think", lookUp: 1, arms: i ? ["hip", "hold"] : ["hold", "hip"] })) };
  } else {
    switch (slide.id) {
      case "opening":
        add(`${APP_NAME} presents`, 46, 600, { gap: 26 });
        add(look.film, 150, 800, { lines: 2, gap: 26, delay: 0.25, leading: 0.98 });
        add(`starring ${slide.members.length > 2 ? "the whole group" : slide.big}`, 62, 700, { lines: 2, gap: 14, delay: 0.6 });
        add(`${slide.label}, ${slide.sub}`, 44, 500, { delay: 0.8 });
        break;
      case "summary":
        add(slide.label, 150, 800, { gap: 14 });
        add(slide.sub!, 50, 600, { lines: 2, gap: 30, delay: 0.25, leading: 1.15 });
        break;
      default:
        if (slide.big && slide.id !== "personality") {
          add(slide.label, 54, 700, { gap: 4 });
          add(slide.big, 250, 800, { delay: 0.12, gap: 10, leading: 0.9 });
          if (slide.sub) add(slide.sub, 54, 600, { delay: 0.25 });
        } else add(slide.label, 112, 800, { lines: 2 });
    }
    art = draw();
  }
  const pollY = y + 34;

  function draw(): Art {
    const rand = random(slide.id + slide.big + slide.chatTitle);
    const you = pair.find((p) => p.you) ?? pair[0];
    const paper = CREAM;

    switch (slide.id) {
      case "opening": {
        const step = [0, 0, 320, 270, 225, 200][pair.length] || 200;
        const s = pair.length > 2 ? 0.86 : 1.2;
        return {
          need: 560,
          max: pair.length > 2 ? 1.02 : 1.14,
          far: [g([path(oval(0, 0, 370), "#FFC247", { opacity: 0.35 }), path(oval(0, 0, 285), ["#FFD56B", "#FFB64A"], { span: [-285, 285] })], { y: -230, anim: "grow" })],
          nodes: [
            ...stand(pair, step, s, (_, i) => ({
              face: i % 2 ? "grin" : "smile",
              arms: i === 0 ? ["wave", "down"] : i === pair.length - 1 ? ["down", "wave"] : ["down", "down"],
            })),
          ],
        };
      }

      case "total": {
        // A hill made of messages, coloured by who sent them.
        const share = (slide.people!.find((p) => p.you)?.share ?? 50) / 100;
        const nodes: Node[] = [];
        const other = pair.find((p) => !p.you) ?? you;
        for (let row = 6; row >= 0; row--) {
          const half = 500 * (1 - row / 8.2);
          const bits: Node[] = [];
          for (let x = -half; x < half - 40; ) {
            const w = Math.min(84 + rand() * 130, half - x);
            const mine = rand() < share;
            const c = colours(mine ? you : other, look);
            bits.push(path(bubble(x, -(row + 1) * 62 + rand() * 8, w, 54, mine), c[rand() > 0.5 ? 0 : 1]));
            bits.push(line(`M${x + 22} ${-(row + 1) * 62 + 30}h${Math.max(8, w - 50)}`, PINE, 6, { opacity: 0.16 }));
            x += w + 14;
          }
          nodes.push(g(bits, { anim: "drop", delay: 0.1 + row * 0.09 }));
        }
        return {
          need: 660,
          max: 1.04,
          nodes: [...nodes.reverse(), g(stand(two, 190, 0.68, (_, i) => ({ sit: true, face: "grin", arms: i ? ["down", "up"] : ["up", "down"] })), { y: -410, anim: "drop", delay: 0.75 })],
        };
      }

      case "split": {
        if (slide.people!.length === 2) {
          const [left, right] = [...slide.people!].sort((a, b) => Number(a.you) - Number(b.you));
          const tilt = Math.max(-12, Math.min(12, (right.share - left.share) * 0.5));
          const rad = (tilt * Math.PI) / 180;
          const R = 330;
          const size = (p: { share: number }) => 0.66 + (p.share / 100) * 0.62;
          const rider = (p: Person & { share: number }, side: -1 | 1) =>
            buddy(p, look, side * R, -4, size(p), { sit: true, face: p.share >= 50 ? "grin" : "wow", arms: p.share >= 50 ? ["hip", "hip"] : ["up", "up"], look: -side * 0.8 });
          const label = (p: Person & { share: number }, side: -1 | 1) => {
            const nameSize = fit(p.name, 54, 360, 1, 700);
            // Long names move in from the edge.
            const x = side * Math.min(R * Math.cos(rad), 462 - measure(p.name, nameSize, 700) / 2);
            const top = -150 + side * R * Math.sin(rad) - (BUDDY_H + HAT[wears(p, look)] + 8) * size(p) - 24;
            return g([say(`${p.share}%`, 0, 0, 128, 800, sky.ink, "middle"), say(p.name, 0, -116, nameSize, 700, sky.ink, "middle")], { x, y: top, anim: "fade", delay: 1 });
          };
          return {
            need: 850,
            max: 1.02,
            nodes: [
              path("M-76 0L-20 -140H20L76 0Z", ["#FF9E86", "#E9684F"], { span: [-140, 0] }),
              g([g([path(rect(-470, -18, 940, 34, 17), PINE), rider(left, -1), rider(right, 1)], { anim: "tip", from: -tilt })], { y: -150, rot: tilt }),
              label(left, -1), label(right, 1),
            ],
          };
        }
        // A race: everyone runs as far as they talked.
        const rows = slide.people!;
        const max = rows[0].share || 1;
        const step = 158;
        return {
          need: rows.length * step + 90,
          max: 1.06,
          nodes: rows.map((p, i) => {
            const w = 420 + (p.share / max) * 370;
            const top = -(rows.length - i) * step;
            const c = colours(p, look);
            return g([
              path(rect(-470, top + 36, w, 108, 54), c, { span: [top + 36, top + 144] }),
              say(p.name, -424, top + 107, fit(p.name, 52, w - 200, 1, 700), 700, PINE),
              say(`${p.share}%`, -470 + w - 34, top + 109, 60, 800, PINE, "end"),
              buddy(p, look, -470 + w + 72, top + 144, 0.46, { wear: i ? undefined : "crown", face: i ? "smile" : "grin", arms: i ? ["hip", "hip"] : ["up", "up"], look: i ? -0.6 : 0, delay: i * 0.2 }),
            ], { anim: "rise", delay: 0.15 + i * 0.12 });
          }),
        };
      }

      case "hour": {
        // A street with one building per hour. The busiest one is lit.
        const hours = slide.hours!;
        const peak = Math.max(...hours);
        const at = hours.indexOf(peak);
        const bw = 43;
        const x0 = -(bw * 24) / 2;
        const tall = (v: number) => Math.round(54 + (v / peak) * 400);
        const px = Math.max(-380, Math.min(380, x0 + at * bw + bw / 2));
        const day = !dark;
        const sunX = at < 12 ? 340 : -340;
        const nodes: Node[] = [
          day
            ? g([path(oval(0, 0, 92), "#FFC247"), path(oval(0, 0, 128), "#FFC247", { opacity: 0.25 })], { x: sunX, y: -600, anim: "glow" })
            : g([path("M20 -88A90 90 0 1 0 88 36A76 76 0 0 1 20 -88Z", "#FFE9B8")], { x: sunX, y: -590, anim: "glow" }),
        ];
        hours.forEach((v, i) => {
          const top = tall(v);
          const x = x0 + i * bw;
          const lit = i === at;
          const windows: Node[] = [];
          for (let wy = 20; wy < top - 22; wy += 40) {
            for (const wx of [8, 23]) if (lit || rand() > 0.45) windows.push(path(rect(x + wx, -top + wy, 10, 16, 3), lit ? "#FFFFFF" : dark ? "#FFD877" : "#FFF8EA", { opacity: lit ? 0.95 : 0.7 }));
          }
          nodes.push(g([path(rect(x + 2, -top, bw - 4, top + 14, [9, 9, 0, 0]), lit ? ["#FFD25F", "#F59E3B"] : dark ? ["#3C7A6C", "#21504A"] : ["#5DAE86", "#3F8F6C"], { span: [-top, 0] }), ...windows], { anim: "rise", delay: 0.1 + i * 0.025 }));
        });
        (["12 AM", "noon", "11 PM"] as const).forEach((t, i) => nodes.push(say(t, [x0 + 22, x0 + 12.5 * bw, -x0 - 22][i], 52, 36, 600, sky.groundInk, (["start", "middle", "end"] as const)[i])));
        // A little roof terrace for the two of them.
        nodes.push(g([path(rect(-150, 0, 300, 18, 9), PINE), line("M-120 18L-14 96M120 18L14 96", PINE, 8)], { x: px, y: -tall(peak) - 8, anim: "drop", delay: 0.8 }));
        nodes.push(g(stand(two, 136, 0.46, (_, i) => ({ sit: true, face: at >= 22 || at < 5 ? (i ? "cheeky" : "sleepy") : "smile" })), { x: px, y: -tall(peak) - 4, anim: "drop", delay: 0.9 }));
        return { need: 720, max: 1.02, nodes };
      }

      case "day": {
        // It rained messages that day.
        const nodes: Node[] = [];
        for (let i = 0; i < 30; i++) {
          const x = -500 + (i % 6) * 178 + rand() * 60;
          const top = -790 + Math.floor(i / 6) * 158 + rand() * 70;
          const w = 76 + rand() * 74;
          if (Math.abs(x + w / 2) < 345 && top > -560) continue;
          const mine = rand() > 0.5;
          const c = colours(mine ? you : pair[Math.floor(rand() * Math.max(1, pair.length - 1))], look);
          nodes.push(g([g([path(bubble(-w / 2, -24, w, 48, mine), c, { span: [-24, 24] }), line(`M${-w / 2 + 20} 2h${w - 44}`, PINE, 6, { opacity: 0.18 })], { anim: "float", delay: rand() * 2 })], { x: Math.min(x + w / 2, 490 - w / 2), y: top, rot: (rand() - 0.5) * 24 }));
        }
        const rib = (a: number, b: number) => `Q${(a + b) / 2} -318 ${b} -350`;
        return {
          need: 800,
          max: 1.06,
          nodes: [
            g(nodes, { anim: "drop" }),
            line("M0 -350V-120", PINE, 14),
            path(`M-330 -350C-310 -560 310 -560 330 -350${rib(330, 165)}${rib(165, 0)}${rib(0, -165)}${rib(-165, -330)}Z`, ["#FF9E86", "#EE6A51"], { span: [-510, -340] }),
            path(`M-165 -350C-150 -480 -70 -508 0 -508C70 -508 150 -480 165 -350${rib(165, 0)}${rib(0, -165)}Z`, "#FFFFFF", { opacity: 0.28 }),
            path(oval(0, -516, 14), PINE),
            ...stand(two, 250, 0.82, (_, i) => ({ face: i ? "wow" : "grin", lookUp: 1, arms: i ? ["hold", "down"] : ["down", "hold"] })),
          ],
        };
      }

      case "months": {
        // Strings of lights with a card for every month, four to a string.
        const months = slide.months!;
        const peak = Math.max(...months.map((m) => m.count)) || 1;
        const nodes: Node[] = [];
        const strings = Math.ceil(months.length / 4);
        for (let row = 0; row < strings; row++) {
          const ry = -196 - (strings - row) * 228;
          const cards = Math.min(4, months.length - row * 4);
          nodes.push(line(`M-540 ${ry - 16}Q-405 ${ry + 18} -270 ${ry}T0 ${ry}T270 ${ry}T540 ${ry - 16}`, sky.ink, 5, { opacity: 0.5 }));
          for (let c = 0; c < cards; c++) {
            const m = months[row * 4 + c];
            const top = m.count === peak;
            const size = 58 + Math.sqrt(m.count / peak) * 46;
            const card: Node[] = [
              path(rect(-96, 14, 192, 186, 34), top ? ["#FFD877", "#F7B23C"] : m.count ? paper : "#2C5750", { span: [14, 200] }),
              path(rect(-13, -10, 26, 34, 8), top ? "#FF7A5C" : LEAF),
              say(m.label, 0, 70, 38, 700, m.count ? PINE : CREAM, "middle"),
            ];
            if (m.emoji) card.push({ type: "emoji", emoji: m.emoji, x: 0, y: 134, size });
            else card.push(path(oval(0, 132, 9), m.count ? PINE : CREAM, { opacity: 0.4 }));
            nodes.push(g([g(card, { anim: "sway", delay: (row * 4 + c) * 0.23 })], { x: (c - (cards - 1) / 2) * 270, y: ry + (c % 2 ? 4 : 0), anim: "pop", delay: 0.15 + (row * 4 + c) * 0.06 }));
          }
        }
        return { need: 216 + strings * 228, max: 1.04, nodes: [...nodes, ...stand(two, 210, 0.55, () => ({ lookUp: 1, face: "smile", arms: ["down", "down"] }))] };
      }

      case "emojis": {
        const spots = [[10, -690, 158], [-285, -640, 118], [300, -655, 116], [-400, -385, 96], [405, -400, 96]];
        const tints: [string, string][] = [["#FFD877", "#F7B23C"], ["#FFB3A0", "#F2836B"], ["#BFE6FA", "#7FC3EA"], ["#DCD0FF", "#B19CF0"], ["#FFCFDD", "#F3A0BB"]];
        const hands = [[300, -222], [-300, -222]];
        const strings: Node[] = [];
        const balloons = slide.emojis!.slice(0, 5).map((e, i) => {
          const [bx, by, r] = spots[i];
          const [hx, hy] = hands[i % 2 ? 1 : 0];
          strings.push(line(`M${bx} ${by + r * 1.16}Q${(bx + hx) / 2 + (i % 2 ? -30 : 30)} ${(by + hy) / 2 + 60} ${hx} ${hy}`, PINE, 4, { opacity: 0.55 }));
          return g([g([
            path(`M0 ${r * 1.02}l-14 ${r * 0.16}h28Z`, tints[i][1]),
            path(oval(0, 0, r, r * 1.08), tints[i], { span: [-r, r] }),
            path(oval(-r * 0.46, -r * 0.6, r * 0.16, r * 0.26), "#FFFFFF", { opacity: 0.55 }),
            { type: "emoji", emoji: e.emoji, x: 0, y: -r * 0.16, size: r * 0.98 },
            say(e.count, 0, r * 0.76, Math.max(40, r * 0.36), 800, PINE, "middle"),
          ], { anim: "float", delay: i * 0.4 })], { x: bx, y: by, anim: "pop", delay: 0.2 + i * 0.12 });
        });
        return {
          need: 870,
          max: 1.04,
          nodes: [g(strings, { anim: "fade", delay: 0.5 }), ...stand(two, two.length > 1 ? 290 : 0, 0.92, (_, i) => ({ face: "grin", lookUp: 1, arms: i || two.length < 2 ? ["down", "up"] : ["up", "down"] })), ...balloons],
        };
      }

      case "stickers": {
        // Framed, like the art they are.
        const items = slide.stickers!.slice(0, 3);
        const s = items.length === 1 ? 460 : items.length === 2 ? 400 : 306;
        const frames = items.map((item, i) => {
          const tint = [["#FFD877", "#F5B12E"], ["#A6DBF7", "#62B1E0"], ["#FF9E86", "#F26F57"]][i] as [string, string];
          return g([g([
            line(`M${-s * 0.28} ${-s / 2}L0 ${-s / 2 - 54}L${s * 0.28} ${-s / 2}`, PINE, 5, { opacity: 0.5 }),
            path(rect(-s / 2, -s / 2, s, s, 34), tint, { span: [-s / 2, s / 2] }),
            path(rect(-s / 2 + 20, -s / 2 + 20, s - 40, s - 40, 20), paper),
            { type: "image", url: item.url, x: -s * 0.34, y: -s * 0.34, w: s * 0.68, h: s * 0.68, fit: "contain" },
            path(rect(-62, s / 2 - 34, 124, 72, 36), PINE),
            say(item.count, 0, s / 2 + 18, 46, 800, CREAM, "middle"),
          ], { anim: "sway", delay: i * 0.5 })], { x: (i - (items.length - 1) / 2) * (s + 34), y: -300 - s / 2, anim: "pop", delay: 0.2 + i * 0.15 });
        });
        return { need: 300 + s + 70, max: 1.04, nodes: [...frames, ...stand(two, 300, 0.78, (_, i) => ({ lookUp: 1, face: i ? "grin" : "wow", arms: i ? ["down", "up"] : ["hip", "down"] }))] };
      }

      case "words": {
        // Bricks in a wall, the most used word on top.
        const words = slide.words!.slice(0, 10);
        const rows: { w: number; h: number; items: { word: string; size: number; w: number }[] }[] = [];
        words.forEach((word, i) => {
          const size = i === 0 ? 150 : i < 3 ? 92 : i < 6 ? 72 : 58;
          const s = fit(word, size, 840);
          const w = measure(word, s, 800) + s * 0.8;
          const row = rows.at(-1);
          if (!row || i === 1 || row.w + w + 18 > 940 || row.h < s * 1.2) rows.push({ w, h: s * 1.5, items: [{ word, size: s, w }] });
          else {
            row.items.push({ word, size: s, w });
            row.w += w + 18;
          }
        });
        const total = rows.reduce((n, r) => n + r.h + 16, 0);
        const fills: (string | [string, string])[] = [["#4FDB8A", "#2BC46D"], paper, colours(pair[0], look), paper];
        let at = -total;
        let n = 0;
        const wall = rows.map((r, ri) => {
          let x = -r.w / 2;
          const bricks = r.items.map((it) => {
            const fill = fills[n++ % fills.length];
            const node = g([path(rect(x, at, it.w, r.h, r.h * 0.3), fill, { span: [at, at + r.h] }), say(it.word, x + it.w / 2, at + r.h / 2 + it.size * 0.33, it.size, 800, PINE, "middle")]);
            x += it.w + 18;
            return node;
          });
          at += r.h + 16;
          return g(bricks, { anim: "drop", delay: 0.1 + (rows.length - ri) * 0.12 });
        });
        const top = rows[0].w / 2;
        return {
          need: total + 210,
          max: 1.08,
          nodes: [...wall, g([
            buddy(two[0], look, Math.min(-100, -top + 90), 0, 0.58, { sit: true, face: "grin", arms: ["down", "up"], look: 0.8 }),
            ...(two[1] ? [buddy(two[1], look, Math.max(100, top - 90), 0, 0.58, { sit: true, face: "smile", arms: ["up", "down"], look: -0.8, delay: 0.4 })] : []),
          ], { y: -total + 12, anim: "drop", delay: 0.8 })],
        };
      }

      case "streak": {
        // One stepping stone for every day, all the way up.
        const days = Math.min(slide.number!, 180);
        const stones = Array.from({ length: days }, (_, i): Node => {
          const t = days > 1 ? i / (days - 1) : 1;
          const sx = -300 + 470 * t + Math.sin(t * Math.PI * 3) * 190 * (1 - t);
          const size = (17 - 9 * t) * (days > 90 ? 0.7 : 1);
          return path(oval(sx, -64 - 460 * t, size * 1.25, size * 0.8), i % 2 ? "#FF7A5C" : paper);
        });
        return {
          need: 800,
          max: 1.1,
          nodes: [
            path("M-640 40C-420 -120 -120 -330 30 -490C90 -560 260 -570 330 -490C430 -370 560 -260 640 -200V40Z", ["#5FC283", sky.ground], { span: [-560, -40] }),
            path("M30 -490C90 -560 260 -570 330 -490C250 -530 110 -530 30 -490Z", "#FFFFFF", { opacity: 0.35 }),
            ...stones.map((n, i) => g([n], { anim: "fade", delay: 0.15 + (i / days) * 1.1 })),
            g([line("M0 0V-250", PINE, 12), g([path("M4 -250Q70 -280 130 -246T236 -250V-150Q190 -126 130 -150T4 -150Z", ["#FF9E86", "#EE6A51"], { span: [-260, -130] }), say(`${slide.number}`, 112, -174, 70, 800, PINE, "middle")], { anim: "sway" })], { x: 270, y: -520, s: 0.9, anim: "pop", delay: 1.2 }),
            g(stand(two, 168, 0.62, (_, i) => ({ face: "grin", arms: i ? ["hold", "up"] : ["up", "hold"] })), { x: 105, y: -520 }),
          ],
        };
      }

      case "starter": {
        // Whoever texts first throws the paper plane.
        const lead = slide.people![0];
        const other = pair.find((p) => p.you !== lead.you) ?? lead;
        const dir = lead.you ? -1 : 1;
        return {
          need: 620,
          max: 1.06,
          nodes: [
            path(`M${dir * 60} 30Q${dir * 330} -170 ${dir * 640} -90V30Z`, [sky.hill, sky.ground], { span: [-120, -14] }),
            line(`M${-dir * 130} -330Q${dir * 10} -560 ${dir * 190} -420`, PINE, 7, { dash: "4 24", opacity: 0.5 }),
            g([g([path("M-84 -8L86 -62L34 70L-6 22Z", "#FFFFFF"), path("M86 -62L-6 22L-22 64L-34 6Z", "#CFE3DA"), line("M-84 -8L86 -62L34 70L-6 22ZM86 -62L-6 22", PINE, 6)], { anim: "float" })], { x: dir * 236, y: -408, flip: dir < 0, rot: dir * 14, anim: "pop", delay: 0.5 }),
            buddy(lead, look, -dir * 270, 0, 1.25, { face: "grin", arms: dir > 0 ? ["hip", "up"] : ["up", "hip"], look: dir }),
            buddy(other, look, dir * 350, -112, 0.72, { face: "wow", arms: ["up", "up"], look: -dir, lookUp: 0.5, delay: 0.5 }),
          ],
        };
      }

      case "awards": {
        const icon: Record<string, string> = { "Emoji Minister": "🤩", "Chief Meme Officer": "🎬", "Night Owl": "🦉", Storyteller: "📖" };
        const rows = slide.rows!;
        const step = 196;
        return {
          need: rows.length * step + 50,
          max: 1.08,
          nodes: [
            path("M-620 -1500L-300 0H-40Z", CREAM, { opacity: 0.06 }),
            path("M620 -1500L300 0H40Z", CREAM, { opacity: 0.06 }),
            ...rows.map((row, i) => {
              const top = -(rows.length - i) * step;
              return g([
                path(rect(-464, top, 928, 172, 46), paper),
                buddy(row.person!, look, -366, top + 162, 0.48, { face: "grin", arms: ["hip", "up"], wear: i ? undefined : "crown", delay: i * 0.3 }),
                say(row.label, -254, top + 68, 44, 600, PINE),
                say(row.value, -254, top + 134, fit(row.value, 66, 520), 800, PINE),
                { type: "emoji", emoji: icon[row.label] ?? "🏆", x: 376, y: top + 86, size: 104, rot: i % 2 ? 8 : -8, sticker: true },
              ], { anim: "rise", delay: 0.2 + i * 0.16 });
            }),
          ],
        };
      }

      case "photos": {
        const urls = slide.photos!.slice(0, 4);
        const rows = urls.length > 2 ? [urls.slice(0, 2), urls.slice(2)] : [urls];
        const ph = rows.length === 1 ? 560 : 356;
        const nodes: Node[] = [];
        rows.forEach((row, ri) => {
          const top = -(rows.length - ri) * (ph + 96) - 130;
          nodes.push(line(`M-540 ${top - 20}Q0 ${top + 36} 540 ${top - 20}`, PINE, 6, { opacity: 0.6 }));
          row.forEach((url, i) => {
            const w = row.length === 1 ? Math.min(620, ph * 1.15) : 440;
            nodes.push(g([g([
              path(rect(-w / 2 + 8, 12, w, ph + 26, 18), PINE, { opacity: 0.14 }),
              path(rect(-w / 2, 0, w, ph + 26, 18), "#FFFFFF"),
              { type: "image", url, x: -w / 2 + 18, y: 18, w: w - 36, h: ph - 30, fit: "cover" },
              path(rect(-13, -26, 26, 56, 8), LEAF),
            ], { anim: "sway", delay: i * 0.6 + ri })], { x: row.length === 1 ? 0 : (i - 0.5) * 490, y: top + 14, rot: [(-2), 2.5, 2, -2][ri * 2 + i], anim: "pop", delay: 0.2 + (ri * 2 + i) * 0.18 }));
          });
        });
        return { need: rows.length * (ph + 96) + 170, max: 1.04, nodes: [...nodes, ...stand(two, 260, 0.46, () => ({ lookUp: 1, face: "grin" }))] };
      }

      case "personality": {
        // The film's poster.
        const pw = 760;
        const ph = 1010;
        const size = fit(slide.big!, 118, pw - 110, 3);
        const title = wrap(slide.big!, size, 800, pw - 110);
        const names = fit(`${slide.chatTitle} in`, 48, pw - 120, 1, 700);
        const base = -118;
        return {
          need: ph + 60,
          max: 1.14,
          nodes: [
            g([
              path(rect(-pw / 2 - 22, -ph - 22, pw + 44, ph + 44, 34), CREAM),
              path(rect(-pw / 2, -ph, pw, ph, 20), ["#FFB45E", "#FFE9BF"], { span: [-ph, 0] }),
              path(oval(0, -330, 232), "#FFF3D2", { opacity: 0.75 }),
              path(`M${-pw / 2} ${base - 60}Q0 ${base - 130} ${pw / 2} ${base - 60}V-20Q${pw / 2} 0 ${pw / 2 - 20} 0H${-pw / 2 + 20}Q${-pw / 2} 0 ${-pw / 2} -20Z`, ["#74C48D", "#3F9D69"], { span: [base - 130, 0] }),
              say(`${slide.chatTitle} in`, 0, -ph + 92, names, 700, PINE, "middle"),
              ...title.map((t, i) => say(t, 0, -ph + 112 + size * 0.86 + i * size * 0.98, size, 800, PINE, "middle")),
              g(stand(two, 290, 0.92, (_, i) => ({ face: i ? "cheeky" : "grin", arms: i ? ["hold", "hip"] : ["hip", "hold"] })), { y: base }),
              { type: "emoji", emoji: slide.sticker!, x: 0, y: base - 300, size: 150, rot: -8, sticker: true },
              say(`${look.film}, ${YEAR}`, 0, -42, fit(`${look.film}, ${YEAR}`, 42, pw - 100, 1, 700), 700, CREAM, "middle"),
            ], { rot: -1.5, anim: "pop", delay: 0.2 }),
          ],
        };
      }

      case "summary": {
        // End credits, then the two of them under the moon.
        const rows = slide.rows!;
        const mid = 418;
        heading.push(g(rows.flatMap((r, i) => {
          const ry = y + 46 + i * 76;
          return [
            say(r.label, mid - 20, ry, 42, 500, sky.ink, "end", 0.85),
            say(r.value, mid + 20, ry, fit(r.value, 46, W - mid - 20 - EDGE, 1, 800), 800, sky.ink),
          ];
        }), { anim: "rise", delay: 0.4 }));
        y += rows.length * 76 + 40;
        const stars = Array.from({ length: 16 }, (): Node => g([path("M0 -13L3 -3L13 0L3 3L0 13L-3 3L-13 0L-3 -3Z", CREAM)], { x: -500 + rand() * 1000, y: -120 - rand() * 480, s: 0.6 + rand() * 0.9, anim: "twinkle", delay: rand() * 3 }));
        return {
          need: 500,
          max: 1.1,
          far: [
            ...stars,
            g([path(oval(0, 0, 176), "#FFE9B8"), path(oval(0, 0, 226), "#FFE9B8", { opacity: 0.14 }), path(oval(-56, -40, 26), "#F3D591"), path(oval(50, 34, 36), "#F3D591"), path(oval(30, -84, 16), "#F3D591")], { y: -230, anim: "glow" }),
          ],
          nodes: [
            path("M-560 -20Q0 -110 560 -20V30H-560Z", sky.ground),
            g(stand(pair, pair.length > 2 ? 190 : 230, pair.length > 2 ? 0.62 : 0.86, () => ({ sit: true, face: "smile", arms: ["out", "out"] })), { y: -34 }),
          ],
        };
      }
    }
  }

  // The answers sit over the scene. On a short screen the characters step forward on the grass to make room.
  const above = o.asking && slide.guess ? pollY + slide.guess.options.length * POLL_ROW : y;
  const feet = ground + (o.asking ? Math.min(BAND - 110, Math.max(0, 400 - (ground - above))) : 0);
  const room = feet - above - 24;
  const scale = Math.max(0.35, Math.min(art.max, room / art.need));
  // On tall screens the heading comes down towards the picture instead of leaving a gap.
  const lower = o.asking ? 0 : Math.min(200, Math.max(0, room - art.need * scale) * 0.4);
  const front: Node[] = [g(art.nodes, { x: W / 2, y: feet, s: scale }), g(heading, { y: lower })];

  // ---- Subtitle, as in a film.
  const line1 = o.asking ? "" : [o.prefix, slide.caption].filter(Boolean).join(" ");
  if (line1) {
    const size = fit(line1, 58, 930, 2, 700) < 46 ? 46 : fit(line1, 58, 930, 2, 700);
    // Even lines, with no single word left over.
    let width = 930;
    const count = wrap(line1, size, 700, width).length;
    while (count > 1 && width > 400 && wrap(line1, size, 700, width - 20).length === count) width -= 20;
    front.push(g(wrap(line1, size, 700, width).map((t, i) => say(t, W / 2, ground + 120 + i * size * 1.16, size, 700, sky.groundInk, "middle")), { anim: "fade", delay: 1.3 }));
  }

  return {
    h,
    sky,
    back: [
      path(rect(0, 0, W, h), [sky.top, sky.bottom], { span: [0, ground] }),
      ...doodles(skyId, sky.ink, ground - 60),
      path(`M0 ${ground - 60}Q300 ${ground - 170} 620 ${ground - 70}T${W} ${ground - 96}V${h}H0Z`, sky.hill),
      ...(art.far ? [g(art.far, { x: W / 2, y: ground, s: scale })] : []),
      path(`M0 ${ground - 14}Q540 ${ground - 50} ${W} ${ground - 14}V${h}H0Z`, sky.ground),
    ],
    front,
    pollY,
    text: said.join(" "),
  };
}

/** The app's name on the share image, where the buttons sit on screen. */
export const footer = (scene: Scene, site: string): Node =>
  ({ type: "text", x: W / 2, y: scene.h - 84, text: site ? `${APP_NAME}  |  ${site}` : APP_NAME, size: 44, weight: 700, fill: scene.sky.groundInk, anchor: "middle" });
