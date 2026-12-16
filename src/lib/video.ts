import { APP_SLUG, YEAR } from "./config";
import type { Look, Music } from "./look";
import { beat, mixdown } from "./music";
import { fontsReady, loadImages, measure } from "./paint";
import { buildScene, footer, H, W } from "./scene";
import { makeReel } from "./sprites";
import type { Slide } from "./story";
import type { FromWorker, ToWorker } from "./video.worker";

/** Upright HD. WhatsApp and Instagram shrink anything bigger. */
const WIDTH = 720;
const HEIGHT = (WIDTH * H) / W;
/** Stays under the one-minute limit of Instagram Stories, and WhatsApp Status on older versions. */
const LONGEST = 58;
/** Flat drawings need little. Keeps the longest film at about 14 MB. */
const VIDEO_BITS = 1_800_000;
const AUDIO_BITS = 128_000;
const RATE = 48_000;

/** The best H.264 setting this device offers, hardware first. null when it can't make videos. */
export async function videoSetting(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  for (const hardwareAcceleration of ["prefer-hardware", "no-preference"] as const) {
    for (const codec of ["avc1.64001f", "avc1.4d001f", "avc1.42001f"]) {
      const config: VideoEncoderConfig = {
        codec, width: WIDTH, height: HEIGHT, bitrate: VIDEO_BITS, framerate: 30, hardwareAcceleration, latencyMode: "quality", avc: { format: "avc" },
      };
      try {
        if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
      } catch {
        // Not a setting this browser knows. Try the next.
      }
    }
  }
  return null;
}

async function soundSetting(): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === "undefined") return null;
  const config: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: AUDIO_BITS };
  try {
    return (await AudioEncoder.isConfigSupported(config)).supported ? config : null;
  } catch {
    return null;
  }
}

/** Least to take in first: these give up time when the film would run too long. */
const LIGHT: Slide["id"][] = ["day", "streak", "total", "emojis", "stickers", "opening", "hour", "split", "starter", "personality", "words", "photos", "awards", "months"];

/** Seconds for each scene, always a whole number of half bars, so the camera moves on the beat. */
export function timings(ids: Slide["id"][], music: Music): number[] {
  const one = beat(music);
  let usual = 4;
  while ((usual + 2) * one <= 5.2) usual += 2;
  const beats = ids.map((id) => (id === "summary" ? usual + 2 : usual));
  const tooLong = () => beats.reduce((a, b) => a + b, 0) * one > LONGEST;
  while (tooLong()) {
    const cut = LIGHT.filter((id) => ids.includes(id)).find((id) => beats[ids.indexOf(id)] === Math.max(...beats.filter((_, i) => ids[i] !== "summary")) && beats[ids.indexOf(id)] > 4);
    if (!cut) break;
    beats[ids.indexOf(cut)] -= 2;
  }
  return beats.map((b) => b * one);
}

export interface Film { file: File; seconds: number; hasSound: boolean }

/**
 * Makes the whole film as a video, on this device. The page draws each scene's pictures once;
 * a worker moves them about and the device's own video chip does the encoding.
 */
export async function makeFilm(o: { slides: Slide[]; look: Look; site: string; signal: AbortSignal; onProgress: (share: number) => void }): Promise<Film> {
  const { slides, look, signal } = o;
  const video = await videoSetting();
  if (!video) throw new Error("This browser can't make videos");
  const sound = await soundSetting();
  const lengths = timings(slides.map((s) => s.id), look.music);
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  const seconds = lengths.reduce((a, b) => a + b, 0);
  await fontsReady();
  const [images, mixed] = await Promise.all([
    loadImages(slides.flatMap((s) => [...(s.photos ?? []), ...(s.stickers ?? []).map((x) => x.url)])),
    // The film works without sound.
    sound ? mixdown(look.music, slides.map((s, i) => ({ scene: s.id, at: starts[i] })), seconds, RATE).catch(() => null) : null,
  ]);
  signal.throwIfAborted();

  // Keeps the screen on, because phones stop everything when it goes dark.
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  const worker = new Worker(new URL("./video.worker.ts", import.meta.url), { type: "module" });
  const send = (m: ToWorker, move: Transferable[] = []) => worker.postMessage(m, move);
  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      worker.addEventListener("error", (e) => reject(new Error(e.message || "The video worker stopped")));
      let next = 0;
      let drawing = Promise.resolve();
      const draw = async () => {
        const i = next++;
        if (i >= slides.length || signal.aborted) return;
        const scene = buildScene(slides[i], look, measure);
        const reel = await makeReel(scene, [footer(scene, o.site)], images, look.motion, WIDTH / W);
        send({ type: "scene", reel, from: starts[i], seconds: lengths[i], last: i === slides.length - 1 }, [reel.sheet]);
      };
      worker.addEventListener("message", ({ data }: MessageEvent<FromWorker>) => {
        // One scene is drawn ahead while the worker films another.
        if (data.type === "next") drawing = drawing.then(draw).catch(reject);
        else if (data.type === "progress") o.onProgress(data.done);
        else if (data.type === "error") reject(new Error(data.message));
        else {
          console.info(`Film: ${data.frames} frames in ${(data.ms / 1000).toFixed(1)}s, opening at ${data.speeds.join(" then ")} a second`);
          resolve(data.blob);
        }
      });
      const audio = mixed && sound ? { config: sound, left: mixed.getChannelData(0).slice(), right: mixed.getChannelData(1).slice() } : null;
      send({ type: "start", video, px: WIDTH / W, motion: look.motion, seconds, audio }, audio ? [audio.left.buffer, audio.right.buffer] : []);
    });
    return { file: new File([blob], `${APP_SLUG}-${YEAR}-film.mp4`, { type: "video/mp4" }), seconds, hasSound: !!mixed };
  } finally {
    worker.terminate();
    void awake?.release();
  }
}
