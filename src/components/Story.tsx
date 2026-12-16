"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MUSIC } from "@/lib/look";
import { player } from "@/lib/music";
import { measure } from "@/lib/paint";
import { buildScene, W, type Scene } from "@/lib/scene";
import { buildSlides, type Slide } from "@/lib/story";
import type { Film } from "@/lib/video";
import type { Wrapped } from "./App";
import SceneView, { useFonts } from "./SceneView";
import ShareSheet from "./ShareSheet";

/** Seconds each scene stays, by how much there is to take in. */
const SECONDS: Partial<Record<Slide["id"], number>> = { opening: 6, total: 6, day: 6, streak: 6, months: 9, words: 9, awards: 9, photos: 9 };
const USUAL = 7.5;
const HOLD_MS = 250;

interface Props {
  wrapped: Wrapped;
  /** A made-up chat: there is nothing to share, so it invites the user to make their own. */
  sample: boolean;
  onExit: () => void;
  onNew: () => void;
}

export default function Story({ wrapped, sample, onExit, onNew }: Props) {
  const { stats, me, relation, language, result, media } = wrapped;
  const { look } = result;
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const slides = useMemo(
    () => buildSlides(stats, me, relation, result, { hideNames: false, language, removedWords: removed, media }),
    [stats, me, relation, language, result, media, removed],
  );
  const [{ index, dir }, setAt] = useState({ index: 0, dir: 1 });
  const [held, setHeld] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [guesses, setGuesses] = useState<Record<string, string>>({});
  const [calm, setCalm] = useState(false);
  const [muted, setMuted] = useState(player.muted);
  /** Height of this screen in scene units. 0 until it's measured. */
  const [h, setH] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const films = useRef(new Map<string, Film>());
  const pressed = useRef(0);
  const fonts = useFonts();

  const slide = slides[Math.min(index, slides.length - 1)];
  const last = index >= slides.length - 1;
  const guess = guesses[slide.id];
  const waiting = !!slide.guess && !guess;
  const go = useCallback((by: number) => setAt((a) => ({ index: Math.min(slides.length - 1, Math.max(0, a.index + by)), dir: by })), [slides.length]);

  // The scene is laid out for this screen's own shape.
  useEffect(() => {
    const el = frame.current!;
    const fit = () => setH(Math.round(Math.min(2500, Math.max(1500, (el.clientHeight / el.clientWidth) * W))));
    fit();
    // Phones resize in many small steps as their toolbars slide away, so wait until it's over.
    let id = 0;
    const watch = new ResizeObserver(() => {
      clearTimeout(id);
      id = window.setTimeout(fit, 150);
    });
    watch.observe(el);
    return () => {
      clearTimeout(id);
      watch.disconnect();
    };
  }, []);

  const prefix = guess ? (guess === slide.guess!.answer ? "You got it!" : "Not quite!") : undefined;
  // Each scene is laid out once, so the one drawn ahead is the very one shown when its turn comes.
  const layOut = useMemo(() => {
    const made = new Map<string, Scene>();
    return (s: Slide, asking: boolean, said?: string) => {
      const key = [s.id, asking, said].join();
      const scene = made.get(key) ?? buildScene(s, look, measure, { h, asking, prefix: said });
      made.set(key, scene);
      return scene;
    };
    // Laid out afresh when the fonts arrive, because text is measured with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fonts, slides, look, h]);
  const ready = fonts > 0 && h > 0;
  const scene = ready ? layOut(slide, waiting, prefix) : null;
  const following = waiting ? undefined : slides[index + 1];
  const next = ready && following ? layOut(following, !!following.guess && !guesses[following.id]) : undefined;

  useEffect(() => setCalm(matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  useEffect(() => {
    void player.play(look.music);
    return () => player.stop();
  }, [look.music]);
  useEffect(() => player.scene(waiting ? "guess" : slide.id), [slide.id, waiting]);
  useEffect(() => player.duck(sharing ? 0.35 : 1), [sharing]);
  useEffect(() => {
    if (sharing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [go, sharing]);

  const tap = (by: number) => ({
    onPointerDown: () => { pressed.current = Date.now(); setHeld(true); },
    onPointerUp: () => setHeld(false),
    onPointerLeave: () => setHeld(false),
    onPointerCancel: () => setHeld(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: (e: React.MouseEvent) => {
      // A long press pauses; only a quick tap (or the keyboard) moves.
      if (e.detail === 0 || Date.now() - pressed.current < HOLD_MS) go(by);
    },
  });

  const sound = () => {
    player.unlock();
    player.mute(!muted);
    setMuted(!muted);
  };

  return (
    <main className="grid h-dvh place-items-center bg-[#06191A]">
      <div ref={frame} className="relative h-full w-full overflow-hidden bg-linear-to-b from-[#FFE7C9] to-[#FFF7E8] select-none sm:aspect-9/16 sm:h-[min(100dvh-2rem,56rem)] sm:w-auto sm:rounded-[2rem]">
        {scene && <SceneView scene={scene} next={next} shot={`${slide.id}-${waiting}`} dir={dir} label={slide.label} motion={look.motion} paused={held || sharing} />}

        {/* These cover the scene, so they step aside while a guess needs tapping. No focus outline: cut off by the
            frame, it looks like a line down the screen. Keyboards use the arrow keys instead. */}
        {!waiting && (
          <>
            <button {...tap(-1)} aria-label="Previous scene" tabIndex={-1} className="absolute inset-y-0 left-0 z-10 w-1/3 touch-manipulation outline-none" />
            <button {...tap(1)} aria-label="Next scene" tabIndex={-1} className="absolute inset-y-0 right-0 z-10 w-2/3 touch-manipulation outline-none" />
          </>
        )}

        {scene && (
          <div className="absolute inset-x-0 top-0 z-20 pt-[max(.5rem,env(safe-area-inset-top))] pr-1 pl-4 transition-colors duration-700" style={{ color: scene.sky.ink }}>
            <div className="flex items-center">
              <div className="mr-1 flex flex-1 gap-1" role="img" aria-label={`Scene ${index + 1} of ${slides.length}`}>
                {slides.map((s, i) => (
                  <div key={s.id} className="relative h-1 flex-1 overflow-hidden rounded-full">
                    <div className="absolute inset-0 bg-current opacity-25" />
                    {i < index && <div className="absolute inset-0 bg-current" />}
                    {i === index && (
                      <div
                        key={`${s.id}-${waiting}`}
                        className="absolute inset-0 origin-left bg-current"
                        style={calm || last ? undefined : {
                          animation: `fill ${SECONDS[slide.id] ?? USUAL}s linear both`,
                          animationPlayState: held || sharing || waiting ? "paused" : "running",
                        }}
                        onAnimationEnd={() => go(1)}
                      />
                    )}
                  </div>
                ))}
              </div>
              <button onClick={sound} aria-pressed={!muted} aria-label={`Music: ${MUSIC[look.music].name}`} className="grid size-11 place-items-center">
                <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
                  {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11" />}
                </svg>
              </button>
              <button onClick={onExit} aria-label="Close film" className="grid size-11 place-items-center">
                <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
          </div>
        )}

        {waiting && scene && (
          <div className="poll absolute inset-x-0 z-20 mx-auto grid w-[86%] gap-2.5" style={{ top: `${(scene.pollY / scene.h) * 100}%` }}>
            {slide.guess!.options.map((o) => (
              <button
                key={o}
                onClick={() => {
                  setGuesses({ ...guesses, [slide.id]: o });
                  setAt({ index, dir: 0 });
                }}
                className="flex items-center gap-3 rounded-2xl bg-cream px-4 py-3.5 text-left text-xl font-bold text-pine transition-transform active:scale-[.97]"
              >
                <span className="size-6 shrink-0 rounded-full border-[2.5px] border-pine" aria-hidden />
                <span className="truncate">{o}</span>
              </button>
            ))}
          </div>
        )}

        {!waiting && scene && (
          <div className={`absolute inset-x-0 bottom-0 z-20 flex justify-center gap-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] font-bold whitespace-nowrap ${last ? "text-base" : "text-lg"}`}>
            {index === 0 ? (
              <p className="py-2.5 text-base" style={{ color: scene.sky.groundInk }}>Tap to skip ahead, hold to pause</p>
            ) : sample ? (
              <button onClick={onNew} className="rounded-full bg-leaf px-6 py-2.5 text-pine transition-transform active:scale-95">Make mine</button>
            ) : (
              <button onClick={() => setSharing(true)} className={`rounded-full bg-leaf py-2.5 text-pine transition-transform active:scale-95 ${last ? "px-4" : "px-6"}`}>{last ? "Share film" : "Share"}</button>
            )}
            {last && <button onClick={() => setAt({ index: 0, dir: -1 })} className="rounded-full bg-cream px-3.5 py-2.5 text-pine">Watch again</button>}
            {last && !sample && <button onClick={onNew} className="rounded-full bg-cream px-3.5 py-2.5 text-pine">New chat</button>}
          </div>
        )}
      </div>
      {sharing && (
        <ShareSheet
          wrapped={wrapped}
          slideId={slide.id}
          start={last ? "film" : "scene"}
          films={films.current}
          showNames={showNames}
          onShowNames={setShowNames}
          removed={removed}
          onRemoved={setRemoved}
          onClose={() => setSharing(false)}
        />
      )}
    </main>
  );
}
