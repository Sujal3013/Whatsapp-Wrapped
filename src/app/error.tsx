"use client";

/** Shown instead of a blank page when something unexpected breaks. */
export default function ErrorPage({ error }: { error: Error }) {
  console.error(error);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-4 px-6 text-center">
      <h1 className="text-4xl font-extrabold tracking-[-0.02em] text-balance">That scene didn't go to plan</h1>
      <p className="text-lg">Your chat is still safe on your device. Start again, and if it keeps happening, try another browser.</p>
      <button onClick={() => location.reload()} className="rounded-full bg-mine px-6 py-4 text-xl font-bold">Start again</button>
    </main>
  );
}
