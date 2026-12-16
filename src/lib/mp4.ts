/**
 * Writes an MP4 file from already encoded picture and sound. Only what this app needs:
 * one H.264 track, one optional AAC track, and the index first so a video can start at once.
 */
export interface Sample { data: Uint8Array<ArrayBuffer>; key: boolean; /** Microseconds. */ at: number }
export interface VideoTrack { samples: Sample[]; width: number; height: number; avcC: Uint8Array; /** Seconds. */ length: number; colour?: VideoColorSpaceInit }
export interface AudioTrack { packets: Uint8Array<ArrayBuffer>[]; rate: number; channels: number; config: Uint8Array; bitrate: number }

type Part = number[] | Uint8Array;
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const word = (s: string) => [...s].map((c) => c.charCodeAt(0));
const zeros = (n: number) => new Array<number>(n).fill(0);

function join(parts: Part[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (type: string, ...parts: Part[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), word(type), body]);
};
const full = (type: string, version: number, flags: number, ...parts: Part[]) => box(type, [version, 0, 0, flags], ...parts);
const table = (rows: number[][]) => join([u32(rows.length), ...rows.map((r) => r.flatMap(u32))]);

/** Equal neighbours become one row of [how many, value]. */
function runs(values: number[]) {
  const rows: number[][] = [];
  for (const v of values) {
    const last = rows[rows.length - 1];
    if (last?.[1] === v) last[0]++;
    else rows.push([1, v]);
  }
  return rows;
}

const FILM = 1000;
const TICKS = 90_000;
const UNITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
/** How much of one track is stored before switching to the other. */
const CHUNK = 0.5;

interface Track {
  sizes: number[];
  /** Number of samples in each chunk. */
  chunks: number[];
  starts: number[];
  data: Uint8Array<ArrayBuffer>[];
  build: (offsets: number[]) => Uint8Array;
}

function trak(id: number, o: { scale: number; length: number; seconds: number; handler: string; media: Uint8Array; entry: Uint8Array; timing: Uint8Array[]; size?: [number, number]; sizes: number[]; chunks: number[]; offsets: number[] }) {
  const perChunk: number[][] = [];
  o.chunks.forEach((n, i) => {
    if (perChunk[perChunk.length - 1]?.[1] !== n) perChunk.push([i + 1, n, 1]);
  });
  const [w, h] = o.size ?? [0, 0];
  return box(
    "trak",
    full("tkhd", 0, 3, u32(0), u32(0), u32(id), u32(0), u32(Math.round(o.seconds * FILM)), zeros(8), u16(0), u16(0), u16(o.size ? 0 : 0x100), u16(0), UNITY, u32(w * 65536), u32(h * 65536)),
    box(
      "mdia",
      full("mdhd", 0, 0, u32(0), u32(0), u32(o.scale), u32(o.length), u16(0x55c4), u16(0)),
      full("hdlr", 0, 0, u32(0), word(o.handler), zeros(12), word("film\0")),
      box(
        "minf",
        o.media,
        box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
        box(
          "stbl",
          full("stsd", 0, 0, u32(1), o.entry),
          ...o.timing,
          full("stsc", 0, 0, table(perChunk)),
          full("stsz", 0, 0, u32(0), table(o.sizes.map((s) => [s]))),
          full("stco", 0, 0, table(o.offsets.map((s) => [s]))),
        ),
      ),
    ),
  );
}

function videoTrack(v: VideoTrack): Track {
  // Samples are stored in the order they are decoded, which can differ from the order they are shown.
  const shown = v.samples.map((s) => Math.round((s.at * TICKS) / 1e6));
  const decoded = [...shown].sort((a, b) => a - b);
  const end = Math.round(v.length * TICKS);
  const lasts = decoded.map((t, i) => (decoded[i + 1] ?? end) - t);
  const shifts = shown.map((t, i) => t - decoded[i]);
  const primaries: Record<string, number> = { bt709: 1, smpte170m: 6, bt470bg: 5 };
  const c = v.colour;
  const colr = c?.matrix && primaries[c.matrix]
    ? box("colr", word("nclx"), u16(primaries[c.primaries ?? ""] ?? 1), u16(c.transfer === "iec61966-2-1" ? 13 : primaries[c.transfer ?? ""] ?? 1), u16(primaries[c.matrix]), [c.fullRange ? 128 : 0])
    : new Uint8Array();
  const entry = box(
    "avc1", zeros(6), u16(1), zeros(16), u16(v.width), u16(v.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
    box("avcC", v.avcC), colr,
  );
  const keys = v.samples.flatMap((s, i) => (s.key ? [[i + 1]] : []));
  const sizes = v.samples.map((s) => s.data.length);
  const { chunks, starts } = group(decoded.map((t) => t / TICKS));
  return {
    sizes, chunks, starts, data: v.samples.map((s) => s.data),
    build: (offsets) =>
      trak(1, {
        scale: TICKS, length: end, seconds: v.length, handler: "vide", media: full("vmhd", 0, 1, zeros(8)), entry, size: [v.width, v.height], sizes, chunks, offsets,
        timing: [full("stts", 0, 0, table(runs(lasts))), ...(shifts.some(Boolean) ? [full("ctts", 1, 0, table(runs(shifts)))] : []), full("stss", 0, 0, table(keys))],
      }),
  };
}

const PACKET = 1024;

function audioTrack(a: AudioTrack): Track {
  const sizes = a.packets.map((p) => p.length);
  const { chunks, starts } = group(a.packets.map((_, i) => (i * PACKET) / a.rate));
  const length = a.packets.length * PACKET;
  const tag = (id: number, ...parts: Part[]) => {
    const body = join(parts);
    return join([[id, 0x80, 0x80, 0x80, body.length], body]);
  };
  const entry = box(
    "mp4a", zeros(6), u16(1), zeros(8), u16(a.channels), u16(16), u32(0), u32(a.rate * 65536),
    full("esds", 0, 0, tag(3, u16(2), [0], tag(4, [0x40, 0x15, 0, 0, 0], u32(a.bitrate), u32(a.bitrate), tag(5, a.config)), tag(6, [2]))),
  );
  return {
    sizes, chunks, starts, data: a.packets,
    build: (offsets) =>
      trak(2, { scale: a.rate, length, seconds: length / a.rate, handler: "soun", media: full("smhd", 0, 0, zeros(4)), entry, sizes, chunks, offsets, timing: [full("stts", 0, 0, table([[a.packets.length, PACKET]]))] }),
  };
}

function group(times: number[]) {
  const chunks: number[] = [];
  const starts: number[] = [];
  for (const t of times) {
    if (!starts.length || t >= starts[starts.length - 1] + CHUNK) {
      starts.push(t);
      chunks.push(0);
    }
    chunks[chunks.length - 1]++;
  }
  return { chunks, starts };
}

export function writeMp4(video: VideoTrack, audio: AudioTrack | null): Blob {
  const tracks = [videoTrack(video), ...(audio ? [audioTrack(audio)] : [])];
  const seconds = Math.max(video.length, audio ? (audio.packets.length * PACKET) / audio.rate : 0);
  const ftyp = box("ftyp", word("isom"), u32(512), word("isomiso2avc1mp41"));
  const moov = (offsets: number[][]) =>
    box(
      "moov",
      full("mvhd", 0, 0, u32(0), u32(0), u32(FILM), u32(Math.round(seconds * FILM)), u32(0x10000), u16(0x100), zeros(10), UNITY, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((t, i) => t.build(offsets[i])),
    );

  // Chunks of both tracks, in the order they play.
  const order = tracks.flatMap((t, track) => t.starts.map((at, chunk) => ({ at, track, chunk }))).sort((a, b) => a.at - b.at || a.track - b.track);
  const size = moov(tracks.map((t) => t.chunks.map(() => 0))).length;
  const first = ftyp.length + size + 8;
  const offsets = tracks.map(() => [] as number[]);
  const used = tracks.map(() => 0);
  const body: Uint8Array<ArrayBuffer>[] = [];
  let at = first;
  for (const { track, chunk } of order) {
    offsets[track].push(at);
    const t = tracks[track];
    for (let n = t.chunks[chunk]; n > 0; n--) {
      const i = used[track]++;
      body.push(t.data[i]);
      at += t.sizes[i];
    }
  }
  const head = join([ftyp, moov(offsets), u32(at - first + 8), word("mdat")]) as Uint8Array<ArrayBuffer>;
  return new Blob([head, ...body], { type: "video/mp4" });
}
