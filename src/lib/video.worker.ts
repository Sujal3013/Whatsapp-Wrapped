import type { Motion } from "./look";
import { ease, move, PAN, type Moved } from "./motion";
import { writeMp4, type Sample } from "./mp4";
import type { Reel, Step } from "./sprites";

export type ToWorker =
  | { type: "start"; video: VideoEncoderConfig; px: number; motion: Motion; seconds: number; audio: { config: AudioEncoderConfig; left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> } | null }
  | { type: "scene"; reel: Reel; from: number; seconds: number; last: boolean };
export type FromWorker =
  /** Ready for another scene. */
  | { type: "next" }
  | { type: "progress"; done: number }
  | { type: "done"; blob: Blob; frames: number; ms: number; speeds: number[] }
  | { type: "error"; message: string };

/** Pans and entrances get every frame. Idle moments get half, the way animators draw "on twos". */
const FPS = 30;
/** Slower than this many frames a second, it's worth trying the other way of encoding. */
const BRISK = 45;
const CAMERA = 0.8;
const SKY = 0.6;

let job: Extract<ToWorker, { type: "start" }>;
/** A canvas with its encoder. Usually both on the graphics chip, sometimes faster on the main processor. */
interface Rig {
  canvas: OffscreenCanvas;
  c: OffscreenCanvasRenderingContext2D;
  encoder: VideoEncoder;
  samples: Sample[];
  avcC: Uint8Array | null;
  colour?: VideoColorSpaceInit;
}
let rig: Rig;
let idle = 2;
/** Frames a second for each way tried, for the log. */
const speeds: number[] = [];
let sound: Promise<{ packets: Uint8Array<ArrayBuffer>[]; config: Uint8Array } | null>;
let before: { reel: Reel; seconds: number } | null = null;
let queue = Promise.resolve();
let started = 0;
let failed = false;

const post = (m: FromWorker) => self.postMessage(m);
const fail = (e: unknown) => {
  if (failed) return;
  failed = true;
  post({ type: "error", message: e instanceof Error ? `${e.name}: ${e.message}` : "unknown" });
};
const bytes = (d: AllowSharedBufferSource) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice());

const moved: Moved = { y: 0, rot: 0, sx: 1, sy: 1, alpha: 1 };

function makeRig(config: VideoEncoderConfig, plain: boolean): Rig {
  const canvas = new OffscreenCanvas(config.width, config.height);
  const made: Rig = {
    canvas, samples: [], avcC: null,
    c: canvas.getContext("2d", { alpha: false, willReadFrequently: plain })!,
    encoder: new VideoEncoder({
      output: (chunk, meta) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        made.samples.push({ data, key: chunk.type === "key", at: chunk.timestamp });
        if (meta?.decoderConfig?.description) {
          made.avcC = bytes(meta.decoderConfig.description);
          made.colour = meta.decoderConfig.colorSpace;
        }
      },
      error: fail,
    }),
  };
  made.encoder.configure(config);
  return made;
}

function play(steps: Step[], sheet: ImageBitmap, t: number, alpha: number) {
  const { c } = rig;
  for (const step of steps) {
    if ("pic" in step) {
      const p = step.pic;
      c.globalAlpha = alpha;
      c.drawImage(sheet, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]);
      continue;
    }
    move(step.anim, t - step.delay, job.motion, step.from, moved);
    const { y, rot, sx, sy, alpha: own } = moved;
    if (own * alpha < 0.004) continue;
    c.save();
    c.transform(...step.m);
    if (y) c.translate(0, y);
    if (rot) c.rotate((rot * Math.PI) / 180);
    if (sx !== 1 || sy !== 1) c.scale(sx, sy);
    play(step.kids, sheet, t, alpha * own);
    c.restore();
  }
}

/** Draws one moment, with the camera move from the scene before. */
function frame(reel: Reel, t: number) {
  const { px } = job;
  const { c } = rig;
  const width = rig.canvas.width / px;
  const old = before;
  c.setTransform(px, 0, 0, px, 0, 0);
  if (old && t < SKY) {
    play(old.reel.back, old.reel.sheet, old.seconds + t, 1);
    play(reel.back, reel.sheet, t, t / SKY);
  } else play(reel.back, reel.sheet, t, 1);
  if (old && t < CAMERA) {
    const x = ease(PAN, t / CAMERA) * width;
    c.setTransform(px, 0, 0, px, -x * px, 0);
    play(old.reel.front, old.reel.sheet, old.seconds + t, 1);
    c.setTransform(px, 0, 0, px, (width - x) * px, 0);
  }
  play(reel.front, reel.sheet, t, 1);
}

const room = () =>
  new Promise<void>((ok) => {
    const { encoder } = rig;
    // Older browsers don't announce when there's room, so also look again by ourselves.
    const id = setTimeout(done, 12);
    function done() {
      clearTimeout(id);
      encoder.removeEventListener("dequeue", done);
      ok();
    }
    encoder.addEventListener("dequeue", done);
  });

/** Films one scene. Returns frames per second. */
async function shoot({ reel, from, seconds }: Extract<ToWorker, { type: "scene" }>) {
  const began = performance.now();
  let count = 0;
  // Apps use the first frame as the thumbnail, so the film opens on its finished title.
  const ahead = before ? 0 : reel.settled;
  // Whole film frames, so times never drift from the music.
  const first = Math.round(from * FPS);
  const end = Math.round((from + seconds) * FPS);
  const busy = first + Math.ceil(Math.max(before ? CAMERA : 0, Math.min(reel.settled - ahead, seconds)) * FPS);
  for (let f = first; f < end && !failed; ) {
    const step = f < busy ? 1 : Math.min(idle, end - f);
    frame(reel, f / FPS - from + ahead);
    while (rig.encoder.encodeQueueSize > 3 && !failed) await room();
    if (failed) return 0;
    const picture = new VideoFrame(rig.canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round((step * 1e6) / FPS) });
    rig.encoder.encode(picture, { keyFrame: f === first });
    picture.close();
    f += step;
    count++;
    if (f % 6 < step) post({ type: "progress", done: f / FPS / job.seconds });
  }
  // Every scene starts with a complete picture, so finishing the one before costs nothing.
  if (!before && !failed) await rig.encoder.flush();
  return (count * 1000) / (performance.now() - began);
}

async function film(scene: Extract<ToWorker, { type: "scene" }>) {
  const speed = await shoot(scene);
  if (!before && !failed) await settle(scene, speed);
  before?.reel.sheet.close();
  before = { reel: scene.reel, seconds: scene.seconds + (before ? 0 : scene.reel.settled) };
  if (scene.last) await finish();
  else post({ type: "next" });
}

/** Phones differ: if the opening was slow, film it again the other way and keep the faster one. */
async function settle(scene: Extract<ToWorker, { type: "scene" }>, speed: number) {
  speeds.push(Math.round(speed));
  if (speed >= BRISK) return;
  const other: VideoEncoderConfig = { ...job.video, hardwareAcceleration: "prefer-software" };
  if ((await VideoEncoder.isConfigSupported(other).catch(() => null))?.supported) {
    const first = rig;
    rig = makeRig(other, true);
    const second = await shoot(scene);
    speeds.push(Math.round(second));
    const loser = second > speed ? first : rig;
    if (loser === rig) rig = first;
    loser.encoder.close();
    speed = Math.max(speed, second);
  }
  // Still slower than the film plays: hold idle pictures a little longer.
  if (speed < FPS) idle = 3;
}

async function finish() {
  await rig.encoder.flush();
  rig.encoder.close();
  const audio = await sound;
  if (failed) return;
  const { canvas, samples, avcC, colour } = rig;
  if (!avcC) throw new Error("No video header");
  const blob = writeMp4(
    { samples, width: canvas.width, height: canvas.height, avcC, length: Math.round(job.seconds * FPS) / FPS, colour },
    audio && { ...audio, rate: job.audio!.config.sampleRate, channels: 2, bitrate: job.audio!.config.bitrate! },
  );
  post({ type: "done", blob, frames: samples.length, ms: performance.now() - started, speeds });
}

async function encodeSound(audio: NonNullable<typeof job.audio>) {
  const packets: Uint8Array<ArrayBuffer>[] = [];
  let config: Uint8Array | null = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push(data);
      if (meta?.decoderConfig?.description) config = bytes(meta.decoderConfig.description);
    },
    error: fail,
  });
  enc.configure(audio.config);
  const rate = audio.config.sampleRate;
  const block = 4096;
  for (let i = 0; i < audio.left.length; i += block) {
    const n = Math.min(block, audio.left.length - i);
    const data = new Float32Array(n * 2);
    data.set(audio.left.subarray(i, i + n));
    data.set(audio.right.subarray(i, i + n), n);
    const part = new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i * 1e6) / rate), data });
    enc.encode(part);
    part.close();
    if (enc.encodeQueueSize > 16) await new Promise((r) => setTimeout(r));
  }
  await enc.flush();
  enc.close();
  return config ? { packets, config } : null;
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === "scene") {
    queue = queue.then(() => film(data)).catch(fail);
    return;
  }
  started = performance.now();
  job = data;
  rig = makeRig(data.video, false);
  sound = data.audio ? encodeSound(data.audio) : Promise.resolve(null);
  // Only its result matters here; `finish` waits for it.
  sound.catch(fail);
  post({ type: "next" });
  post({ type: "next" });
};
