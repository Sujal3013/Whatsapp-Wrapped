import { describe, expect, it } from "vitest";
import { MUSIC_IDS } from "../src/lib/look";
import { ease, move, PAN } from "../src/lib/motion";
import { writeMp4 } from "../src/lib/mp4";
import { beat } from "../src/lib/music";
import type { Slide } from "../src/lib/story";
import { timings } from "../src/lib/video";

const ALL: Slide["id"][] = ["opening", "total", "split", "hour", "day", "months", "emojis", "stickers", "words", "streak", "starter", "photos", "personality", "summary"];

describe("video", () => {
  it.each(MUSIC_IDS)("keeps every film under a minute and cuts on the beat: %s", (music) => {
    for (const ids of [ALL, ALL.slice(0, 5), ALL.filter((x) => x !== "photos" && x !== "stickers")]) {
      const lengths = timings(ids, music);
      expect(lengths.reduce((a, b) => a + b)).toBeLessThanOrEqual(58);
      for (const s of lengths) {
        expect(s).toBeGreaterThan(2);
        expect(Math.abs(s / beat(music) / 2 - Math.round(s / beat(music) / 2))).toBeLessThan(1e-9);
      }
    }
  });
  it("moves like the film on screen", () => {
    expect([ease(PAN, 0), ease(PAN, 1)]).toEqual([0, 1]);
    const at = (t: number) => {
      const out = { y: 0, rot: 0, sx: 1, sy: 1, alpha: 1 };
      move("drop", t, "bouncy", 0, out);
      return out;
    };
    expect([at(0).y, at(0).alpha, at(5).y, at(5).alpha]).toEqual([-220, 0, 0, 1]);
    // Bouncy entrances overshoot a little before they settle.
    expect(Math.max(...Array.from({ length: 60 }, (_, i) => at(i / 90).y))).toBeGreaterThan(2);
  });
  it("writes an index that points at the right bytes", async () => {
    const part = (n: number, size: number) => new Uint8Array(size).fill(n);
    const samples = Array.from({ length: 40 }, (_, i) => ({ data: part(i + 1, 10 + i), key: i % 20 === 0, at: (i * 1e6) / 15 }));
    const packets = Array.from({ length: 120 }, (_, i) => part(200 - (i % 50), 5 + (i % 3)));
    const blob = writeMp4(
      { samples, width: 720, height: 1280, avcC: part(1, 8), length: 40 / 15 },
      { packets, rate: 48000, channels: 2, config: part(2, 2), bitrate: 128000 },
    );
    const b = Buffer.from(await blob.arrayBuffer());
    const boxes = (from: number, to: number) => {
      const found: { type: string; from: number; to: number }[] = [];
      for (let p = from; p < to; p += b.readUInt32BE(p)) found.push({ type: b.toString("latin1", p + 4, p + 8), from: p + 8, to: p + b.readUInt32BE(p) });
      return found;
    };
    const inside = (box: { from: number; to: number }, ...path: string[]) => path.reduce((at, type) => boxes(at.from, at.to).find((x) => x.type === type)!, box);
    const top = boxes(0, b.length);
    // The index comes first, so a video can start before it has fully loaded.
    expect(top.map((x) => x.type)).toEqual(["ftyp", "moov", "mdat"]);
    const tracks = boxes(top[1].from, top[1].to).filter((x) => x.type === "trak");
    for (const [i, wanted] of [samples.map((s) => s.data), packets].entries()) {
      const stbl = inside(tracks[i], "mdia", "minf", "stbl");
      const list = (type: string) => {
        const { from } = inside(stbl, type);
        return { count: b.readUInt32BE(from + 4), at: (n: number) => b.readUInt32BE(from + 8 + n * 4), from };
      };
      const [stsc, stco] = [list("stsc"), list("stco")];
      const sizes = inside(stbl, "stsz").from + 12;
      let sample = 0;
      for (let chunk = 0; chunk < stco.count; chunk++) {
        let row = 0;
        while (row + 1 < stsc.count && stsc.at((row + 1) * 3) <= chunk + 1) row++;
        let p = stco.at(chunk);
        for (let k = 0; k < stsc.at(row * 3 + 1); k++, sample++) {
          const size = b.readUInt32BE(sizes + sample * 4);
          expect(Buffer.compare(b.subarray(p, p + size), Buffer.from(wanted[sample]))).toBe(0);
          p += size;
        }
      }
      expect(sample).toBe(wanted.length);
    }
  });
});
