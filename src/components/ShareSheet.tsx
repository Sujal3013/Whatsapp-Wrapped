"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { APP_SLUG, YEAR } from "@/lib/config";
import type { Look } from "@/lib/look";
import { player } from "@/lib/music";
import { fontsReady, measure, paint } from "@/lib/paint";
import { buildScene, footer } from "@/lib/scene";
import { buildSlides, type Slide } from "@/lib/story";
import { makeFilm, videoSetting, type Film } from "@/lib/video";
import type { Wrapped } from "./App";
import { Art } from "./SceneView";

type What = "scene" | "film";

interface Props {
  wrapped: Wrapped;
  slideId: Slide["id"];
  /** What to offer first. */
  start: What;
  showNames: boolean;
  onShowNames: (v: boolean) => void;
  removed: Set<string>;
  onRemoved: (v: Set<string>) => void;
  /** Finished videos, kept while the film is open so nobody waits twice. */
  films: Map<string, Film>;
  onClose: () => void;
}

const site = () => (/^(localhost|[\d.]+)$/.test(location.hostname) ? "" : location.host);

export default function ShareSheet({ wrapped, slideId, start, showNames, onShowNames, removed, onRemoved, films, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [what, setWhat] = useState<What>(start);
  const { stats, me, relation, language, result, media } = wrapped;
  const { look } = result;
  const words = stats.topWords.map((w) => w.word);
  const slides = useMemo(() => buildSlides(stats, me, relation, result, { hideNames: !showNames, language, removedWords: removed, media }), [stats, me, relation, language, result, media, showNames, removed]);
  const slide = slides.find((s) => s.id === slideId) ?? slides[0];
  const image = useImage(slide, look);
  const film = useFilm(`${showNames}-${[...removed].sort().join()}`, slides, look, films);
  const has = (id: Slide["id"]) => slides.some((s) => s.id === id);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      aria-label="Share"
      className="sheet mx-auto mt-auto mb-0 max-h-[96dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[2rem] bg-card text-pine open:flex backdrop:bg-black/70 sm:mb-auto sm:rounded-[2rem]"
    >
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="text-2xl font-extrabold">Share</h2>
        <button onClick={() => dialog.current?.close()} aria-label="Close" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full"><svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>

      {/* Everything above the buttons is the same for both choices, so nothing moves when switching. */}
      <div className="min-h-0 overflow-y-auto px-5 pb-2">
        <div role="group" aria-label="What to share" className="flex justify-center gap-4 pt-2">
          <Card label="Whole film" on={what === "film"} onPick={() => (what === "film" && film.stage.at === "done" ? film.toggle() : setWhat("film"))}>
            <FilmCard slides={slides} look={look} film={film} />
          </Card>
          <Card label="This scene" on={what === "scene"} onPick={() => setWhat("scene")}><Still slide={slide} look={look} /></Card>
        </div>
        {film.named && (
          <label className="mt-4 flex items-start gap-3 leading-snug">
            <input type="checkbox" disabled={film.stage.at === "making"} checked={showNames} onChange={(e) => onShowNames(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-pine" />
            <span><strong>Show other people's names.</strong> Ask them first.</span>
          </label>
        )}
        {has("photos") && <p className="mt-2 leading-snug">Check that everyone in your photos is okay with you sharing them.</p>}
        {has("words") && (
          <details className="mt-2" open={slideId === "words"}>
            <summary className="py-1 font-bold">Leave out a word</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {words.map((w) => {
                const off = removed.has(w);
                const last = !off && words.length - removed.size <= 4;
                return (
                  <button
                    key={w}
                    aria-pressed={!off}
                    disabled={last || film.stage.at === "making"}
                    onClick={() => {
                      const next = new Set(removed);
                      if (off) next.delete(w);
                      else next.add(w);
                      onRemoved(next);
                    }}
                    className={`rounded-full px-3 py-1.5 font-semibold ${off ? "bg-wall line-through" : "bg-pine text-white"}`}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </details>
        )}
      </div>

      <div className="grid min-h-40 content-start gap-2 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {what === "scene" ? <Send file={image} name="image" /> : <FilmButtons film={film} scenes={slides.length} />}
      </div>
    </dialog>
  );
}

function Card({ label, on, onPick, children }: { label: string; on: boolean; onPick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onPick} aria-pressed={on} className="grid justify-items-center gap-2 rounded-3xl p-1 text-lg font-bold">
      <span className={`relative block aspect-9/16 h-[min(36dvh,18.5rem)] overflow-hidden rounded-2xl ring-pine transition-[opacity,box-shadow] ${on ? "ring-4" : "opacity-70 ring-0"}`}>
        {children}
        {on && <span className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-pine text-base text-white" aria-hidden>✓</span>}
      </span>
      {label}
    </button>
  );
}

/** A scene drawn as shapes, so it stays sharp at any size. */
const Still = memo(function Still({ slide, look }: { slide: Slide; look: Look }) {
  const scene = useMemo(() => buildScene(slide, look, measure), [slide, look]);
  const nodes = useMemo(() => [...scene.back, ...scene.front, footer(scene, site())], [scene]);
  return <Art nodes={nodes} h={scene.h} />;
});

/** The finished image, drawn ahead of the tap: phones only open the share menu straight after one. */
function useImage(slide: Slide, look: Look) {
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    let live = true;
    setFile(null);
    void (async () => {
      const canvas = document.createElement("canvas");
      await fontsReady();
      await paint(canvas, buildScene(slide, look, measure), site());
      canvas.toBlob((blob) => {
        if (live && blob) setFile(new File([blob], `${APP_SLUG}-${YEAR}-${slide.id}.png`, { type: "image/png" }));
        canvas.width = canvas.height = 0;
      }, "image/png");
    })();
    return () => { live = false; };
  }, [slide, look]);
  return file;
}

type Stage = { at: "ready" } | { at: "making"; done: number } | { at: "failed" } | { at: "done"; film: Film; url: string };
interface FilmJob {
  stage: Stage;
  possible: boolean;
  /** Whether hiding names changes anything. */
  named: boolean;
  playing: boolean;
  video: React.RefObject<HTMLVideoElement | null>;
  make: () => void;
  cancel: () => void;
  toggle: () => void;
  onPlaying: (on: boolean) => void;
}

function useFilm(id: string, slides: Slide[], look: Look, films: Map<string, Film>): FilmJob {
  const job = useRef<AbortController | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [stage, setStage] = useState<Stage>({ at: "ready" });
  const [possible, setPossible] = useState(true);
  const [playing, setPlaying] = useState(false);
  const named = slides[0].members.length > 1;

  useEffect(() => { void videoSetting().then((s) => setPossible(!!s)); }, []);
  const show = (film: Film) => setStage({ at: "done", film, url: URL.createObjectURL(film.file) });
  // A change to names or words needs a new video, unless that one was already made.
  useEffect(() => {
    const known = films.get(id);
    if (known) show(known);
    else setStage({ at: "ready" });
    return () => job.current?.abort();
  }, [films, id]);
  const url = stage.at === "done" ? stage.url : null;
  useEffect(() => () => {
    if (!url) return;
    URL.revokeObjectURL(url);
    setPlaying(false);
  }, [url]);
  // The film's own music takes over while it plays.
  useEffect(() => player.duck(playing ? 0 : 0.35), [playing]);

  async function make() {
    const mine = (job.current = new AbortController());
    setStage({ at: "making", done: 0 });
    try {
      const film = await makeFilm({ slides, look, site: site(), signal: mine.signal, onProgress: (done) => { if (!mine.signal.aborted) setStage({ at: "making", done }); } });
      films.set(id, film);
      if (!mine.signal.aborted) show(film);
    } catch (e) {
      if (mine.signal.aborted) return;
      console.error("Could not make the video:", e);
      setStage({ at: "failed" });
    }
  }
  return {
    stage, possible, named, playing, video, make, onPlaying: setPlaying,
    cancel: () => { job.current?.abort(); setStage({ at: "ready" }); },
    toggle: () => { const v = video.current; if (v) void (v.paused ? v.play().catch(() => {}) : v.pause()); },
  };
}

/** Flicks through the scenes like a trailer, follows along while the video is made, then plays it. */
function FilmCard({ slides, look, film }: { slides: Slide[]; look: Look; film: FilmJob }) {
  const [tick, setTick] = useState(0);
  const [started, setStarted] = useState(false);
  const { stage } = film;
  useEffect(() => { if (stage.at !== "done") setStarted(false); }, [stage.at]);
  useEffect(() => {
    if (stage.at !== "ready" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setTick((t) => t + 1), 1600);
    return () => clearInterval(id);
  }, [stage.at]);
  if (stage.at === "done") {
    return (
      <>
        <video ref={film.video} src={stage.url} playsInline className="absolute inset-0 size-full object-cover" onPlay={() => film.onPlaying(true)} onPause={() => film.onPlaying(false)} onPlaying={() => setStarted(true)} aria-label="Your film" />
        {/* iPhones show nothing until a video first plays, so the opening stands in for it. */}
        {!started && <Still slide={slides[0]} look={look} />}
        {!film.playing && <PlayMark />}
      </>
    );
  }
  const at = stage.at === "making" ? Math.min(slides.length - 1, Math.floor(stage.done * slides.length)) : tick % slides.length;
  return (
    <>
      {/* The trailer fades over the scene before; while filming, scenes pass too quickly for that. */}
      {stage.at === "ready" && tick > 0 && <Still slide={slides[(at + slides.length - 1) % slides.length]} look={look} />}
      <span key={slides[at].id} className={`absolute inset-0 ${stage.at === "ready" && tick > 0 ? "cut-in" : ""}`}><Still slide={slides[at]} look={look} /></span>
      {stage.at === "making"
        ? <span className="absolute inset-x-0 bottom-0 h-1.5 bg-pine/25"><span className="block h-full origin-left bg-pine transition-transform duration-200" style={{ transform: `scaleX(${stage.done})` }} /></span>
        : film.possible && <PlayMark />}
    </>
  );
}
const PlayMark = () => (
  <span className="absolute inset-0 grid place-items-center" aria-hidden>
    <span className="grid size-14 place-items-center rounded-full bg-cream/90"><svg viewBox="0 0 24 24" className="ml-1 size-7" fill="currentColor"><path d="M7 4.5v15l12-7.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg></span>
  </span>
);

const PRIMARY = "w-full rounded-full bg-mine px-6 py-3.5 text-xl font-bold text-pine";
const SECOND = "w-full rounded-full bg-wall px-6 py-3 text-lg font-bold";

function FilmButtons({ film, scenes }: { film: FilmJob; scenes: number }) {
  const { stage } = film;
  if (!film.possible) return <p className="pt-2 text-lg leading-snug">This browser can't make videos. You can still share each scene as an image.</p>;
  if (stage.at === "done") {
    return (
      <>
        <Send file={stage.film.file} name="video" />
        {!stage.film.hasSound && <p className="leading-snug">This browser can't add the music, so the video is silent.</p>}
      </>
    );
  }
  if (stage.at === "making") {
    const percent = Math.min(99, Math.floor(stage.done * 100));
    return (
      <>
        <div role="progressbar" aria-label="Making your video" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="relative h-[3.25rem] overflow-hidden rounded-full bg-wall">
          <div className="absolute inset-0 origin-left bg-mine transition-transform duration-200" style={{ transform: `scaleX(${Math.max(0.03, stage.done)})` }} />
          <span className="absolute inset-0 grid place-items-center text-xl font-bold">Filming scene {Math.min(scenes, Math.floor(stage.done * scenes) + 1)} of {scenes}</span>
        </div>
        <button onClick={film.cancel} className={SECOND}>Cancel</button>
      </>
    );
  }
  const failed = stage.at === "failed";
  return (
    <>
      <button onClick={film.make} className={PRIMARY}>{failed ? "Try again" : "Make the video"}</button>
      <p className="pt-1 text-center leading-snug" role={failed ? "alert" : undefined}>{failed ? "That didn't work. Close other apps and try again, or share a scene as an image." : "Under a minute, with music. Made on this device, so keep this page open."}</p>
    </>
  );
}

/** Share and save buttons for a finished file. */
function Send({ file, name }: { file: File | null; name: string }) {
  const [canShare, setCanShare] = useState(true);
  const [note, setNote] = useState("");
  useEffect(() => {
    // Most computers can't pass a file to another app, so they only get the save button.
    if (file) setCanShare(!!navigator.canShare?.({ files: [file] }));
    setNote("");
  }, [file]);

  async function share() {
    try {
      await navigator.share({ files: [file!], text: `Our year of yapping, the movie. Make yours: ${location.origin}` });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote(`Sharing didn't work. Save the ${name} and send it from there.`);
    }
  }
  function save() {
    const url = URL.createObjectURL(file!);
    Object.assign(document.createElement("a"), { href: url, download: file!.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNote("Saved to your downloads.");
  }

  return (
    <>
      {canShare && <button onClick={share} disabled={!file} className={PRIMARY}>Share {name}</button>}
      <button onClick={save} disabled={!file} className={canShare ? SECOND : PRIMARY}>Save {name}</button>
      <p role="status" className="text-center empty:hidden">{note}</p>
    </>
  );
}
