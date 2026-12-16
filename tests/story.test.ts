import { describe, expect, it } from "vitest";
import { CAPTION_KEYS, LANGUAGES, mergeAi, PayloadSchema, templateCaptions, TONES, type Captions } from "../src/lib/captions";
import { pickMusic, ruleLook, SKIES, TINTS, YOU, PINE } from "../src/lib/look";
import { buildScene } from "../src/lib/scene";
import type { Node } from "../src/lib/shapes";
import { suggestNames } from "../src/lib/names";
import { parseChat } from "../src/lib/parser";
import { sampleChat } from "../src/lib/sample";
import { computeStats } from "../src/lib/stats";
import { buildPayload, buildSlides } from "../src/lib/story";

function setup(kind: "duo" | "group") {
  const { messages } = parseChat(sampleChat(kind));
  const rename = suggestNames([...new Set(messages.map((m) => m.sender))]);
  const stats = computeStats(messages, rename)!;
  const relation = kind === "duo" ? ("friend" as const) : ("group" as const);
  const payload = buildPayload(stats, "Aarav", { relation, tone: "savage", language: "hinglish" });
  return { stats, relation, payload };
}

describe.each(["duo", "group"] as const)("%s story", (kind) => {
  const { stats, relation, payload } = setup(kind);
  const others = stats.people.map((p) => p.key).filter((k) => k !== "Aarav");

  it("sends no names, words or messages", () => {
    expect(PayloadSchema.safeParse(payload).success).toBe(true);
    // Compare values only: a field name like "startsMost" may contain a common word.
    const values: unknown[] = [];
    JSON.stringify(payload, (_, v) => (typeof v === "object" ? v : (values.push(v), v)));
    const sent = values.join(" ");
    for (const secret of [...stats.people.map((p) => p.key), ...stats.topWords.map((w) => w.word)]) {
      expect(sent).not.toContain(secret);
    }
    expect(PayloadSchema.safeParse({ ...payload, name: "Rahul" }).success).toBe(false);
    expect(PayloadSchema.safeParse({ ...payload, topEmojis: ["Rahul"] }).success).toBe(false);
  });

  it("ignores extra data passed in by the screen", () => {
    const fromScreen = { relation, tone: "funny" as const, language: "english" as const, me: "Aarav", rename: { "Rahul Sharma": "Rahul" }, useAi: true };
    const sent = JSON.stringify(buildPayload(stats, "Aarav", fromScreen));
    expect(sent).not.toMatch(/Rahul|Aarav|rename|useAi/);
  });

  it("hides every other name when asked", () => {
    const build = (hideNames: boolean) => JSON.stringify(buildSlides(stats, "Aarav", relation, templateCaptions(payload), { hideNames }));
    for (const o of others) expect(build(true)).not.toContain(o);
    expect(build(false)).toContain(others[0]);
  });

  it("builds 12 complete slides in every tone and language", () => {
    for (const tone of TONES) for (const language of LANGUAGES) {
      const slides = buildSlides(stats, "Aarav", relation, templateCaptions({ ...payload, tone, language }), { hideNames: false });
      expect(slides).toHaveLength(12);
      expect(JSON.stringify(slides)).not.toMatch(/\{[A-Z]\}|undefined|NaN/);
    }
  });
});

it("gives each month the emoji that stands out, not the overall favourite", () => {
  const { messages } = parseChat(sampleChat("duo"));
  const stats = computeStats(messages, {})!;
  expect(stats.topEmojis[0].emoji).toBe("😂");
  expect(stats.months[9].emoji).toBe("🪔");
  expect(new Set(stats.months.map((m) => m.emoji)).size).toBeGreaterThan(8);
});

it("never claims a whole year for part of one", () => {
  const { messages } = parseChat(sampleChat("duo"));
  const stats = computeStats(messages.filter((m) => m.t > Date.UTC(2026, 8, 1)), {})!;
  const me = stats.people[0].key;
  for (const tone of TONES) for (const language of LANGUAGES) {
    const payload = buildPayload(stats, me, { relation: "friend", tone, language });
    expect(payload.fullYear).toBe(false);
    const slides = buildSlides(stats, me, "friend", templateCaptions(payload), { hideNames: true, media: { photos: ["x"], stickers: [] } });
    const text = slides.flatMap((s) => [s.caption, s.id === "opening" ? "" : s.label]).join(" ").replace(/next year|agle saal/gi, "");
    expect(text).not.toMatch(/\byear\b|\bsaal\b/i);
  }
});

it("drops unsafe AI lines", () => {
  const { payload } = setup("duo");
  const fill = (line: string) => ({ personalityId: "night" as const, captions: Object.fromEntries(CAPTION_KEYS.map((k) => [k, line])) as Captions, look: ruleLook(payload, "night") });
  const base = templateCaptions(payload);
  const other = payload.people.find((p) => !p.isUser)!.id;
  const user = payload.people.find((p) => p.isUser)!.id;
  expect(mergeAi(payload, fill(`{${other}} never stops`)).captions.total).toBe(`{${other}} never stops`);
  for (const bad of ["You sent 99 texts", `{${user}} rules`, "{E} who?", "{name} hi there", "x".repeat(91)]) {
    expect(mergeAi(payload, fill(bad)).captions.total).toBe(base.captions.total);
    expect(mergeAi(payload, fill(bad)).source).toBe("templates");
  }
});

describe("film", () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const mix = (a: string, b: string, t: number) =>
    "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

  it("has readable text in every light", () => {
    for (const [name, sky] of Object.entries(SKIES)) {
      for (const t of [0, 0.2, 0.4]) expect(contrast(sky.ink, mix(sky.top, sky.bottom, t)), `${name} at ${t}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(sky.groundInk, sky.ground), name).toBeGreaterThanOrEqual(4.5);
    }
    for (const c of [YOU, ...Object.values(TINTS)]) for (const shade of c) expect(contrast(PINE, shade), shade).toBeGreaterThanOrEqual(4.5);
  });

  it("uses the AI's music and ignores a title it shouldn't use", () => {
    const { payload } = setup("duo");
    const base = ruleLook(payload, "night");
    const ai = (film: string) => ({ personalityId: "night" as const, captions: templateCaptions(payload).captions, look: { ...base, music: "upbeat" as const, film } });
    expect(mergeAi(payload, ai("Call 98000!")).look).toMatchObject({ music: "upbeat", film: base.film });
    expect(mergeAi(payload, ai("Raat Ki Baatein")).look).toMatchObject({ music: "upbeat", film: "Raat Ki Baatein" });
    expect(mergeAi({ ...payload, fullYear: false }, ai("Our Whole Year")).look.film).toBe(base.film);
  });

  it("leaves out months the file doesn't reach", () => {
    const { messages } = parseChat(sampleChat("duo"));
    const stats = computeStats(messages.filter((m) => m.t > Date.UTC(2026, 5, 20)), {})!;
    const o = { relation: "friend" as const, tone: "funny" as const, language: "english" as const };
    const payload = buildPayload(stats, stats.people[0].key, o);
    expect(payload.months.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(payload.months.slice(5).every((m) => m! > 0)).toBe(true);
    const cards = buildSlides(stats, stats.people[0].key, "friend", templateCaptions(payload), { hideNames: false }).find((s) => s.id === "months")!.months!;
    expect(cards.map((m) => m.label)).toEqual(["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  it("drops AI lines that spell out a number", () => {
    const { payload } = setup("duo");
    const base = templateCaptions(payload);
    const ai = (streak: string) => mergeAi(payload, { personalityId: base.personalityId, look: base.look, captions: { ...base.captions, streak } }).captions.streak;
    expect(ai("Fifty days straight without a breath.")).toBe(base.captions.streak);
    expect(ai("Two people, no days off.")).toBe("Two people, no days off.");
  });

  it("picks music that suits the chat", () => {
    const { payload } = setup("duo");
    const quiet = { ...payload, language: "english" as const, tone: "funny" as const, relation: "friend" as const, groupSize: 2, nightShare: 5, peakHour: 18, perDay: 20, avgWords: 5, topEmojis: ["🙂"] };
    expect(pickMusic({ ...quiet, topEmojis: ["😂"] }, "reels")).toBe("playful");
    expect(pickMusic({ ...quiet, nightShare: 35, peakHour: 1, avgWords: 12 }, "night")).toBe("dreamy");
    expect(pickMusic({ ...quiet, relation: "partner", tone: "sweet", topEmojis: ["❤️"] }, "morning")).toBe("warm");
    expect(pickMusic({ ...quiet, relation: "work", groupSize: 6, peakHour: 11 }, "office")).toBe("upbeat");
    expect(pickMusic({ ...quiet, relation: "family", language: "hinglish", groupSize: 8, topEmojis: ["🙏", "🎂"] }, "planning")).toBe("festive");
    // The same friends at a different hour, or with different emojis, sound different.
    expect(pickMusic({ ...quiet, relation: "group", groupSize: 9, perDay: 90, topEmojis: ["🔥"] }, "streak")).toBe("upbeat");
    expect(pickMusic({ ...quiet, relation: "group", groupSize: 9, perDay: 30, topEmojis: ["🥳"] }, "planning")).toBe("festive");
  });

  /** Where every piece of text ends up on the canvas. */
  const measure = (text: string, size: number) => text.length * size * 0.55;
  type Box = { text: string; x: number; y: number; w: number; h: number };
  function texts(nodes: Node[], x = 0, y = 0, s = 1, rot = 0): Box[] {
    return nodes.flatMap((n): Box[] => {
      const turn = (nx: number, ny: number) => {
        const a = (rot * Math.PI) / 180;
        return [x + s * (nx * Math.cos(a) - ny * Math.sin(a)), y + s * (nx * Math.sin(a) + ny * Math.cos(a))];
      };
      if (n.type === "g") {
        const [gx, gy] = turn(n.x ?? 0, n.y ?? 0);
        return texts(n.nodes, gx, gy, s * (n.s ?? 1), rot + (n.rot ?? 0));
      }
      if (n.type !== "text") return [];
      const w = measure(n.text, n.size);
      const [tx, ty] = turn(n.anchor === "middle" ? n.x - w / 2 : n.anchor === "end" ? n.x - w : n.x, n.y - n.size * 0.7);
      return [{ text: n.text, x: tx, y: ty, w: w * s, h: n.size * 0.7 * s }];
    });
  }

  it.each([["duo", 1920], ["duo", 1593], ["duo", 2340], ["group", 1920], ["group", 1593], ["group", 2340]] as const)("%s fits a screen %i tall, even with long names", (kind, h) => {
    const { messages } = parseChat(sampleChat(kind));
    const senders = [...new Set(messages.map((m) => m.sender))];
    const rename = Object.fromEntries(senders.map((s, i) => [s, i ? `Maximiliana Wolfe ${i}`.slice(0, 18) : "Aarav"]));
    const stats = computeStats(messages, rename)!;
    const result = templateCaptions(buildPayload(stats, "Aarav", { relation: "friend", tone: "savage", language: "english" }));
    const media = { photos: ["a", "b", "c"], stickers: [{ url: "s", count: 12 }, { url: "t", count: 5 }] };
    for (const slide of buildSlides(stats, "Aarav", "friend", result, { hideNames: false, media })) {
      for (const asking of slide.guess ? [false, true] : [false]) {
        const scene = buildScene(slide, result.look, measure, { h, asking, prefix: "Not quite!" });
        const boxes = texts(scene.front);
        for (const b of boxes) {
          expect(b.x >= 8 && b.x + b.w <= 1072 && b.y >= 180 && b.y + b.h <= h - 180, `${slide.id} ${JSON.stringify(b)}`).toBe(true);
          const on = boxes.find((o) => o !== b && o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h);
          expect(on && `${slide.id}: "${b.text}" on "${on.text}"`).toBeUndefined();
        }
        if (asking) expect(scene.pollY + slide.guess!.options.length * 185).toBeLessThan(h - 120);
      }
    }
  });
});

it("drops AI lines that claim a year the chat doesn't cover", () => {
  const { messages } = parseChat(sampleChat("duo"));
  const stats = computeStats(messages.filter((m) => m.t > Date.UTC(2026, 8, 1)), {})!;
  const payload = buildPayload(stats, stats.people[0].key, { relation: "friend", tone: "funny", language: "english" });
  const base = templateCaptions(payload);
  const result = mergeAi(payload, { ...base, captions: { ...base.captions, total: "What a year of typing", closing: "See you next year" } });
  expect(result.captions.total).toBe(base.captions.total);
  expect(result.captions.closing).toBe("See you next year");
});
