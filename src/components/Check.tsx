"use client";

import { useMemo, useRef, useState } from "react";
import { LANGUAGES, TONES, type Language, type Relation, type Tone } from "@/lib/captions";
import type { Picture, Summary } from "@/lib/chat.worker";
import { MIN_MESSAGES, YEAR } from "@/lib/config";
import type { Span } from "@/lib/coverage";
import { suggestNames } from "@/lib/names";
import type { DateOrder } from "@/lib/parser";
import type { Stats } from "@/lib/stats";
import { inPlainWords } from "@/lib/plain";
import { buildPayload, dateLabel } from "@/lib/story";
import MediaPicker from "./MediaPicker";

export interface Choices {
  rename: Record<string, string>;
  /** The user's name after renaming, and as saved in the file. */
  me: string;
  meSaved: string;
  withMedia: boolean;
  relation: Relation;
  tone: Tone;
  language: Language;
  useAi: boolean;
  photos: Picture[];
  stickers: Picture[];
}

interface Props {
  summary: Summary;
  /** What the user chose last time, when they come back from the film. */
  initial?: Choices;
  /** The last film had to do without AI. */
  busy: { back: number | null } | null;
  /** Google's free AI is in use, which comes with a condition the user should know. */
  googleLearns: boolean;
  getStats: (rename: Record<string, string>) => Promise<Stats | null>;
  getImages: (kind: "photos" | "stickers", from: number, count: number) => Promise<Picture[]>;
  onExportAgain: () => void;
  onOrder: (order: DateOrder) => void;
  onBack: () => void;
  onCreate: (choices: Choices) => void;
}

const VISIBLE = 8;

export default function Check({ summary, initial, busy, googleLearns, getStats, getImages, onExportAgain, onOrder, onBack, onCreate }: Props) {
  const { people, coverage } = summary;
  const suggested = useMemo(() => suggestNames(people.map((p) => p.saved)), [people]);
  const [names, setNames] = useState(initial?.rename ?? suggested);
  const [editing, setEditing] = useState<string | null>(null);
  const [meSaved, setMeSaved] = useState<string | null>(initial?.meSaved ?? null);
  const isGroup = people.length > 2;
  const [relation, setRelation] = useState<Relation>(initial?.relation ?? (isGroup ? "group" : "friend"));
  const [tone, setTone] = useState<Tone>(initial?.tone ?? "funny");
  const [language, setLanguage] = useState<Language>(initial?.language ?? "english");
  const [useAi, setUseAi] = useState(initial?.useAi ?? true);
  const [all, setAll] = useState(false);
  const hasMedia = summary.photos + summary.stickers > 0;
  const [withMedia, setWithMedia] = useState<boolean | null>(initial?.withMedia ?? (hasMedia ? null : false));
  const [photos, setPhotos] = useState<Picture[]>(initial?.photos ?? []);
  const [stickers, setStickers] = useState<Picture[]>(initial?.stickers ?? []);
  const [sent, setSent] = useState<ReturnType<typeof inPlainWords> | null>(null);
  const who = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLDivElement>(null);

  const rename = Object.fromEntries(people.map((p) => [p.saved, names[p.saved].trim() || suggested[p.saved]]));
  const tooFew = summary.totalInYear < MIN_MESSAGES;
  const choices: Choices | null = meSaved
    ? { rename, me: rename[meSaved], meSaved, withMedia: !!withMedia, relation, tone, language, useAi, photos: withMedia ? photos : [], stickers: withMedia ? stickers : [] }
    : null;
  /** The question still to answer. The button at the bottom leads to it. */
  const missing = !choices ? { text: "Which one is you?", at: who } : withMedia === null ? { text: "With or without media?", at: media } : null;

  const relations: [Relation, string][] = isGroup
    ? [["group", "Friends"], ["family", "Family"], ["work", "Work"]]
    : [["friend", "Friend"], ["partner", "Partner"], ["family", "Family"], ["work", "Work"]];

  return (
    <main className="mx-auto max-w-xl px-6 pt-8 pb-36">
      <button onClick={onBack} className="-ml-2 p-2 font-bold">← Back</button>
      <h1 className="mt-4 text-5xl leading-[0.95] font-extrabold tracking-[-0.02em]">Quick check</h1>
      <p className="mt-4 text-xl text-balance">
        We found {summary.totalInYear.toLocaleString("en-IN")} messages from {YEAR} {people.length === 1 ? "from 1 person" : `between ${people.length} people`}.
      </p>

      {busy && (
        <p role="status" className="mt-5 rounded-3xl bg-card p-5 text-lg leading-snug">
          {busy.back && busy.back > Date.now()
            ? <><strong>Our free AI is resting until {clock(busy.back)}.</strong> Until then, films use our ready-made captions.</>
            : <><strong>AI was busy,</strong> so that film used our ready-made captions. Make it again to give AI another go.</>}
        </p>
      )}

      {summary.orderAmbiguous && (
        <Section title="How does your phone write dates?">
          <Pills
            label="Date format"
            value={summary.order}
            options={[["DMY", "Day first (25/12)"], ["MDY", "Month first (12/25)"]]}
            onChange={(v) => onOrder(v as DateOrder)}
          />
        </Section>
      )}

      <div ref={who} className="scroll-mt-6">
        <Section title="Which one is you?">
          <ul className="space-y-2">
            {(all ? people : people.slice(0, VISIBLE)).map(({ saved }) => {
              const mine = meSaved === saved;
              return (
                <li key={saved} className={`rounded-2xl ${mine ? "bg-pine text-white" : "bg-card"}`}>
                  <div className="flex items-center">
                    <button onClick={() => setMeSaved(saved)} aria-pressed={mine} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full font-bold ${mine ? "bg-sun text-pine" : "border-[2.5px] border-pine"}`} aria-hidden>{mine && "✓"}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-xl font-bold">{rename[saved]}{mine && " (you)"}</span>
                        {rename[saved] !== saved && <span className="block truncate text-sm opacity-80">Saved as {saved}</span>}
                      </span>
                    </button>
                    <button onClick={() => setEditing(editing === saved ? null : saved)} aria-expanded={editing === saved} aria-label={`Change the name ${rename[saved]}`} className="shrink-0 px-4 py-4 font-bold underline underline-offset-4">
                      {editing === saved ? "Done" : "Edit"}
                    </button>
                  </div>
                  {editing === saved && (
                    <div className="px-4 pb-4">
                      <input
                        autoFocus
                        aria-label={`Name for ${saved}`}
                        value={names[saved]}
                        maxLength={18}
                        onChange={(e) => setNames({ ...names, [saved]: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && setEditing(null)}
                        className="w-full rounded-xl bg-wall px-4 py-3 text-xl font-bold text-pine"
                      />
                      <p className="mt-2 text-sm">Is someone here twice? Give both the same name to join them.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {!all && people.length > VISIBLE && (
            <button onClick={() => setAll(true)} className="mt-2 py-2 font-bold underline underline-offset-4">Show all {people.length} people</button>
          )}
        </Section>
      </div>

      <div ref={media} className="scroll-mt-6">
        {hasMedia ? (
          <MediaChoice summary={summary} value={withMedia} onChange={setWithMedia} onExportAgain={onExportAgain} />
        ) : (
          <CoverageCard coverage={coverage} onRetry={onExportAgain} />
        )}
      </div>
      {withMedia && (
        <MediaPicker summary={summary} getImages={getImages} photos={photos} onPhotos={setPhotos} stickers={stickers} onStickers={setStickers} />
      )}

      <Section title="Set the mood" note="Optional. It's ready to go as it is.">
        <div className="space-y-5">
          <Pills label="This chat is with" shown value={relation} options={relations} onChange={setRelation} />
          <Pills label="Captions should be" shown value={tone} options={TONES.map((t) => [t, t[0].toUpperCase() + t.slice(1)])} onChange={setTone} />
          <Pills label="Language" shown value={language} options={LANGUAGES.map((l) => [l, l[0].toUpperCase() + l.slice(1)])} onChange={setLanguage} />
        </div>
      </Section>

      <Section title="What leaves your device">
        <label className="flex items-start gap-3 text-lg leading-snug">
          <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="mt-0.5 size-6 shrink-0 accent-pine" />
          <span><strong>Let AI write the title and captions.</strong> It also picks the cast and music.</span>
        </label>
        <p className="mt-2 leading-snug">
          {useAi
            ? `AI gets numbers and emojis, never your messages or names. We may keep them for up to 30 days${googleLearns ? ", and Google may use them to improve its products" : ""}.`
            : "Nothing is sent. Your film will use our ready-made captions."}
        </p>
        {useAi && choices && (
          <details
            className="mt-1"
            onToggle={async (e) => {
              if (!e.currentTarget.open) return;
              const stats = await getStats(rename);
              if (stats) setSent(inPlainWords(buildPayload(stats, choices.me, choices)));
            }}
          >
            <summary className="py-2 font-bold">See what is sent</summary>
            <div className="mt-1 rounded-2xl bg-card p-4 leading-snug">
              {sent ? (
                <>
                  <p className="font-extrabold">What AI gets</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5">
                    {sent.map(({ title, text }) => <li key={title}><strong>{title}:</strong> {text}</li>)}
                  </ul>
                  <p className="mt-4 font-extrabold">What AI never gets</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5">
                    <li>Your messages</li>
                    <li>Names or phone numbers</li>
                    <li>Photos or stickers</li>
                  </ul>
                </>
              ) : "Working it out…"}
            </div>
          </details>
        )}
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-10 bg-wall px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          disabled={tooFew}
          onClick={() => {
            if (missing) missing.at.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            else if (choices) onCreate(choices);
          }}
          className={`mx-auto block w-full max-w-xl rounded-full px-6 py-4 text-xl font-bold transition-transform enabled:active:scale-[.98] disabled:bg-card ${missing ? "bg-card ring-2 ring-pine" : "bg-mine"}`}
        >
          {tooFew ? `Too quiet: needs ${MIN_MESSAGES} messages from ${YEAR}` : (missing?.text ?? "Make my film")}
        </button>
      </div>
    </main>
  );
}

const clock = (t: number) => {
  const time = new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return new Date(t).getDate() === new Date().getDate() ? time : `tomorrow, ${time}`;
};
const spanText = (s: Span, to: number) =>
  s.fullYear && s.estimate ? "Likely the full year" : `${s.estimate ? "~" : ""}${dateLabel(s.from)} to ${dateLabel(to)}`;

/** The year from January to December, with the covered part filled in. */
function YearBar({ span, to }: { span: Span; to: number }) {
  const start = Date.UTC(YEAR, 0, 1);
  const year = Date.UTC(YEAR + 1, 0, 1) - start;
  const left = Math.min(97, Math.max(0, ((span.from - start) / year) * 100));
  const width = Math.max(3, Math.min(100, ((to - start) / year) * 100) - left);
  return (
    <div aria-hidden className="mt-2">
      <div className="relative h-4 rounded-full bg-current/20">
        <div
          className={`absolute inset-y-0 rounded-full ${span.estimate ? "bg-current/60" : "bg-current"}`}
          style={{ left: `${left}%`, width: `${width}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-sm"><span>Jan</span><span>Dec</span></div>
    </div>
  );
}

function MediaChoice({ summary, value, onChange, onExportAgain }: { summary: Summary; value: boolean | null; onChange: (v: boolean) => void; onExportAgain: () => void }) {
  const { coverage: c } = summary;
  const found = [
    summary.photos && `${summary.photos.toLocaleString("en-IN")} ${summary.photos === 1 ? "photo" : "photos"}`,
    summary.stickers && `${summary.stickers.toLocaleString("en-IN")} different ${summary.stickers === 1 ? "sticker" : "stickers"}`,
  ].filter(Boolean).join(" and ");
  const options = [
    { media: true, title: "With media", span: c.withMedia, text: `Adds your top stickers and photos you pick. Your file has ${found}.` },
    {
      media: false, title: "Without media", span: c.withoutMedia,
      text: c.cutOff ? "Covers more of the year, with no photos or stickers. Needs a new export." : "The same dates, with no photos or stickers.",
    },
  ];
  return (
    <Section
      title="With or without media?"
      note={
        c.cutOff
          ? `Your file includes media, so WhatsApp seems to have left out messages before ${dateLabel(c.withMedia.from)}.`
          : "Your file includes media. Both choices cover the same dates."
      }
    >
      <div role="radiogroup" aria-label="With or without media" className="grid gap-2">
        {options.map((o) => (
          <label key={o.title} className={`block rounded-3xl p-5 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-pine ${value === o.media ? "bg-pine text-white" : "bg-card"}`}>
            <input type="radio" name="media" className="sr-only" checked={value === o.media} onChange={() => onChange(o.media)} />
            <span className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="text-xl font-extrabold">{o.title}{value === o.media && " ✓"}</span>
              <span className="text-lg font-bold">{spanText(o.span, c.to)}</span>
            </span>
            <YearBar span={o.span} to={c.to} />
            <span className="mt-2 block leading-snug">{o.text}</span>
          </label>
        ))}
      </div>
      {value === false && c.cutOff && (
        <div className="mt-3 rounded-3xl bg-card p-5">
          <p className="text-lg leading-snug">
            The older messages aren't in this file. Export the chat again without media to include them. If you carry on with this file, your film still starts on {dateLabel(c.withMedia.from)}.
          </p>
          <button onClick={onExportAgain} className="mt-4 w-full rounded-2xl bg-pine px-5 py-3.5 text-lg font-bold text-white">Add a new export</button>
        </div>
      )}
    </Section>
  );
}

function CoverageCard({ coverage: c, onRetry }: { coverage: Summary["coverage"]; onRetry: () => void }) {
  const rows = [
    { key: "withoutMedia", label: "Without media", span: c.withoutMedia },
    { key: "withMedia", label: "With media", span: c.withMedia },
  ].sort((a) => (a.key === c.uploaded ? -1 : 1));
  const mine = rows[0].span;

  // Two identical bars would only raise questions.
  const same = !c.cutOff && rows[0].span.from === rows[1].span.from;

  return (
    <Section title="Dates your film covers">
      <dl className="divide-y-2 divide-wall rounded-3xl bg-card px-5">
        {(same ? rows.slice(0, 1) : rows).map((r, i) => (
          <div key={r.key} className="py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <dt className={i ? "" : "text-lg font-bold"}>{same ? "Your file" : r.label}{i === 0 && !same && " (your file)"}</dt>
              <dd className={i ? "" : "text-lg font-bold"}>{spanText(r.span, c.to)}</dd>
            </div>
            <YearBar span={r.span} to={c.to} />
            {same && <p className="mt-2">You'd get the same dates with or without media.</p>}
          </div>
        ))}
      </dl>
      {c.cutOff && (
        <p className="mt-3 text-lg leading-snug">
          WhatsApp seems to have left out messages before {dateLabel(mine.from)}.{" "}
          {c.uploaded === "withMedia" ? (
            <>
              Export again without media to go further back, or carry on with these dates.{" "}
              <button onClick={onRetry} className="font-bold underline underline-offset-4">Export again</button>
            </>
          ) : (
            "That's the most it exports for a very busy chat, so your film will show these dates."
          )}
        </p>
      )}
      {c.startsLate && <p className="mt-3 text-lg">This chat starts on {dateLabel(mine.from)}, so your film does too.</p>}
    </Section>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{title}</h2>
      {note && <p className="mt-1">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Pills<T extends string>({ label, shown, value, options, onChange }: { label: string; shown?: boolean; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      {shown && <h3 className="mb-2 text-lg font-bold">{label}</h3>}
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className="rounded-full bg-card px-4 py-2.5 font-bold aria-pressed:bg-pine aria-pressed:text-white"
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
