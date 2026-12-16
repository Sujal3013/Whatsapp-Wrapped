"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { templateCaptions, type CaptionResult, type Language, type Relation } from "@/lib/captions";
import type { Picture, Request, Response, Summary } from "@/lib/chat.worker";
import { banter } from "@/lib/banter";
import { player, render } from "@/lib/music";
import { suggestNames } from "@/lib/names";
import { SAMPLE_USER } from "@/lib/config";
import type { Stats } from "@/lib/stats";
import { buildPayload, type StoryMedia } from "@/lib/story";
import Check, { type Choices } from "./Check";
import Landing from "./Landing";
import Loading, { type Making } from "./Loading";
import Story from "./Story";
import Upload from "./Upload";

export interface Wrapped {
  stats: Stats;
  me: string;
  relation: Relation;
  language: Language;
  result: CaptionResult;
  media: StoryMedia;
}

type Screen =
  | { at: "landing" }
  | { at: "upload"; error?: string; notice?: string }
  | { at: "loading"; text: string; making?: Making }
  | { at: "check"; summary: Summary }
  | { at: "story"; wrapped: Wrapped; sample: boolean };

export default function App({ googleLearns }: { googleLearns: boolean }) {
  const [screen, setScreen] = useState<Screen>({ at: "landing" });
  const worker = useRef<Worker | null>(null);
  const lastId = useRef(0);
  /** Goes up when the user moves on, so work they walked away from can't pull them back. */
  const visit = useRef(0);
  const writing = useRef<AbortController | null>(null);
  /** The chat being worked on, so closing the film returns to it. */
  const chat = useRef<{ summary: Summary; choices?: Choices } | null>(null);
  /** Claude's answers for this visit. The same chat with the same choices isn't paid for twice. */
  const answers = useRef(new Map<string, CaptionResult>());
  /** Set when the last film had to do without AI. `back` is when the free AI has room again, if known. */
  const busy = useRef<{ back: number | null } | null>(null);

  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
    chat.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  function show(next: Screen) {
    visit.current++;
    writing.current?.abort();
    if (screen.at === "story" && next.at !== "story") {
      const { photos, stickers } = screen.wrapped.media;
      [...photos, ...stickers.map((s) => s.url)].forEach((url) => URL.revokeObjectURL(url));
    }
    setScreen(next);
  }

  function back() {
    switch (screen.at) {
      case "upload":
        return show({ at: "landing" });
      case "check":
        stop();
        return show({ at: "upload" });
      case "loading":
      case "story":
        if (chat.current) return show({ at: "check", summary: chat.current.summary });
        stop();
        return show({ at: "landing" });
    }
  }

  // The phone's own Back button moves one screen back instead of leaving the site.
  // One spare history entry sits above the landing page whenever another screen is open.
  const onBack = useRef(back);
  useEffect(() => { onBack.current = back; });
  useEffect(() => {
    const spare = () => { if (!history.state?.film) history.pushState({ film: true }, ""); };
    if (screen.at !== "landing") spare();
    const onPop = () => {
      const sheet = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (sheet) {
        sheet.close();
        spare();
      } else onBack.current();
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [screen]);
  const goBack = () => history.back();

  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would treat as a clean-up.
    window.scrollTo(0, 0);
  }, [screen.at]);

  const ask = useCallback((request: Request) => {
    worker.current ??= new Worker(new URL("../lib/chat.worker.ts", import.meta.url), { type: "module" });
    const w = worker.current;
    const id = ++lastId.current;
    return new Promise<Response>((resolve) => {
      w.addEventListener("message", function answer(e: MessageEvent<{ id: number; response: Response }>) {
        if (e.data.id !== id) return;
        w.removeEventListener("message", answer);
        resolve(e.data.response);
      });
      w.addEventListener("error", () => resolve({ type: "error", message: "Something went wrong reading that file. Try exporting the chat again." }), { once: true });
      w.postMessage({ id, request });
    });
  }, []);

  async function open(file: File) {
    stop();
    show({ at: "loading", text: "Reading your chat" });
    const mine = visit.current;
    const [response] = await Promise.all([ask({ type: "file", file }), new Promise((r) => setTimeout(r, 900))]);
    if (visit.current !== mine) return;
    if (response.type === "summary") {
      chat.current = { summary: response.summary };
      show({ at: "check", summary: response.summary });
    } else if (response.type === "error") {
      stop();
      show({ at: "upload", error: response.message });
    }
  }

  /** Plays a made-up chat straight away. Never uses AI. */
  async function playSample(kind: "duo" | "group") {
    // Must happen inside the tap, or phones won't play the music later.
    player.unlock();
    stop();
    show({ at: "loading", text: "Rolling the film" });
    const mine = visit.current;
    const summary = await ask({ type: "sample", kind });
    if (summary.type !== "summary") return;
    const names = suggestNames(summary.summary.people.map((p) => p.saved));
    const stats = await getStats(names);
    if (!stats || visit.current !== mine) return;
    const relation = kind === "duo" ? "friend" : "group";
    const me = names[SAMPLE_USER];
    const result = templateCaptions(buildPayload(stats, me, { relation, tone: "funny", language: "english" }));
    await musicReady(result);
    if (visit.current !== mine) return;
    stop();
    show({ at: "story", sample: true, wrapped: { stats, me, relation, language: "english", result, media: { photos: [], stickers: [] } } });
  }

  const getStats = useCallback(
    async (rename: Record<string, string>) => {
      const response = await ask({ type: "stats", rename });
      return response.type === "stats" ? response.stats : null;
    },
    [ask],
  );

  const getImages = useCallback(
    async (kind: "photos" | "stickers", from: number, count: number): Promise<Picture[]> => {
      const response = await ask({ type: "images", kind, from, count });
      return response.type === "images" ? response.images : [];
    },
    [ask],
  );

  async function create(c: Choices) {
    player.unlock();
    chat.current!.choices = c;
    show({ at: "loading", text: "Casting your film" });
    const mine = visit.current;
    const stats = await getStats(c.rename);
    if (visit.current !== mine) return;
    if (!stats) return show({ at: "upload", error: "Something went wrong. Try adding the chat again." });
    const payload = buildPayload(stats, c.me, c);
    let result = templateCaptions(payload);
    const closed = (busy.current?.back ?? 0) > Date.now();
    if (!closed || !c.useAi) busy.current = null;
    // No point in making anyone wait for a no.
    if (c.useAi && (!closed || answers.current.has(JSON.stringify(payload)))) {
      const key = JSON.stringify(payload);
      const known = answers.current.get(key);
      if (known) result = known;
      else {
        const request = (writing.current = new AbortController());
        const limit = setTimeout(() => request.abort(), 40_000);
        setScreen({ at: "loading", text: "", making: { lines: banter(stats, c.language), onSkip: () => request.abort() } });
        try {
          const res = await fetch("/api/captions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: key,
            signal: request.signal,
          });
          if (res.ok) {
            const { busy: full, ...answer } = (await res.json()) as CaptionResult & { busy?: { back: number | null } };
            result = answer;
            busy.current = full ?? null;
          } else busy.current = { back: Number(res.headers.get("X-RateLimit-Reset")) * 1000 || null };
          if (result.source === "ai") answers.current.set(key, result);
        } catch {
          // Offline, slow or skipped: the built-in captions are already in place.
        }
        clearTimeout(limit);
      }
    }
    await musicReady(result);
    if (visit.current !== mine) return;
    const media: StoryMedia = {
      photos: c.photos.map((p) => URL.createObjectURL(p.blob)),
      stickers: c.stickers.map((s) => ({ url: URL.createObjectURL(s.blob), count: s.count })),
    };
    show({ at: "story", sample: false, wrapped: { stats, me: c.me, relation: c.relation, language: c.language, result, media } });
  }

  const newChat = () => {
    stop();
    show({ at: "upload" });
  };

  switch (screen.at) {
    case "landing":
      return <Landing onStart={() => show({ at: "upload" })} onSample={playSample} />;
    case "upload":
      return <Upload error={screen.error} notice={screen.notice} onBack={goBack} onFile={open} />;
    case "loading":
      return <Loading key={screen.text} text={screen.text} making={screen.making} />;
    case "check":
      return (
        <Check
          key={screen.summary.order}
          summary={screen.summary}
          initial={chat.current?.choices}
          busy={busy.current}
          googleLearns={googleLearns}
          getStats={getStats}
          getImages={getImages}
          onExportAgain={() => {
            stop();
            show({ at: "upload", notice: "Export the same chat again, this time without media, and add it here." });
          }}
          onOrder={async (order) => {
            const r = await ask({ type: "order", order });
            if (r.type === "summary") {
              chat.current = { summary: r.summary };
              show({ at: "check", summary: r.summary });
            } else if (r.type === "error") show({ at: "upload", error: r.message });
          }}
          onBack={goBack}
          onCreate={create}
        />
      );
    case "story":
      return <Story wrapped={screen.wrapped} sample={screen.sample} onExit={goBack} onNew={newChat} />;
  }
}

/** Lets the music start with the opening title, but never holds the film up for long. */
const musicReady = (result: CaptionResult) =>
  Promise.race([render(result.look.music).then(() => {}, () => {}), new Promise<void>((r) => setTimeout(r, 3000))]);
