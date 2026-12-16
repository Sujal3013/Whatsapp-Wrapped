# Yap Talkies

*Your year of yapping, the movie.*

Turns an exported WhatsApp chat into a short animated film about 2026, with its own music and a shareable image of every scene.

The people in the chat are played by chat-bubble characters, and every number is a scene they act out. The user is always the green one.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test
```

It works without any keys, using built-in captions. To turn on AI captions and storage, copy `.env.example` to `.env.local` and fill it in.

## Put it online (Vercel)

```bash
npx vercel login
npx vercel link --project yap-talkies
npx vercel env add GEMINI_API_KEY --environment production   # or ANTHROPIC_API_KEY; paste without quote marks
npx vercel env add CAPTION_MODEL --environment production
npx vercel env add MONGODB_URI --environment production      # paste without quote marks
npx vercel env ls                                            # lists the names, not the values
npx vercel deploy --dry --prod                               # lists what would be uploaded: check for private files
npx vercel --prod                                            # goes online
```

- In MongoDB Atlas, Network Access must allow `0.0.0.0/0`, because Vercel's addresses change. Use a long, random database password.
- If you use Claude, `AI_DAILY_LIMIT` caps AI films in any 24 hours (200 unless set). Also set a spend limit in the Claude Console.
- Env changes need a new `npx vercel --prod`.
- `.vercelignore` keeps real chats and keys out of the upload.

## The shared video

"Share film" makes a 720 x 1280 MP4 with music, under a minute long. Nothing is uploaded and there is no video library.

1. The page draws each scene's moving parts once onto a single sheet (`sprites.ts`).
2. A worker copies from that sheet for every frame and hands it to the device's own H.264 encoder. Movement gets 30 frames a second, idle moments 15.
3. If the opening is slow to encode, the worker films it again on the main processor and keeps whichever was faster. The browser console shows the speeds.
4. Scenes change on the beat, and `mp4.ts` writes the file with its index first.

The film on screen uses the same drawing code, so a change in `motion.ts` changes both. Keep it on one canvas: as separate animated elements it needed up to 70 graphics layers, more than many phones can hold. Making videos and the share menu both need HTTPS, or `localhost`.

## Staying inside the free AI limits

The app runs on Gemini's free tier, and a film always gets made, with or without AI.

- **Shared counters** (`src/lib/limits.ts`, kept in MongoDB): turns per minute and per day for each model, across all servers. Google's day ends at midnight Pacific time. Google only shows your real limits in AI Studio, so adjust `FREE` if yours differ.
- **Overflow:** each free model has its own allowance. When one is full, the next takes over. Don't add keys from other projects or accounts to get around limits.
- **"Limit reached" replies win:** that model is left alone for as long as Google says.
- **Short waits:** if a new minute is under 15 seconds away, the loading screen covers the wait.
- **Reuse:** the same numbers and choices reuse the saved answer for up to 30 days.
- **Fair share:** 15 films an hour per address, counted in memory only, and only this site's own pages may ask.
- **Otherwise:** ready-made captions (`captions.ts`, `more-lines.ts`), and a note that says when AI is back.

## Claude or Gemini

`CAPTION_MODEL` decides which AI writes the captions: a name starting with `gemini` uses `GEMINI_API_KEY`, anything else uses `ANTHROPIC_API_KEY`. Both get the same prompt, the same anonymous numbers and the same checks on their answers.

Gemini's free tier has conditions (aistudio.google.com/docs/terms): Google may use what it receives to improve its products, which the app tells users; it isn't allowed for users in the EEA, Switzerland or the UK, so they get the built-in captions; and it isn't for apps likely to be used by under-18s. When its daily limit runs out, films use the built-in captions.

## What the AI costs

Every AI call prints one `[AI usage]` line where the app is running, with the model, tokens, estimated cost and outcome. For totals by period and model:

```bash
npm run usage
```

Calls are kept in the `ai_usage` collection in MongoDB, or in `ai-usage.jsonl` when the database is missing or out of reach. They hold no chat data and don't expire. Costs come from `PRICES` in `src/lib/usage.ts`, so update it when prices or models change.

The two samples on the landing page play straight away with built-in captions, so they never cost anything. Making the same film again with the same choices reuses Claude's answer until the page is closed.

## What happens to the chat

1. The file is read in a Web Worker in the browser (`src/lib/chat.worker.ts`). It is never uploaded or saved.
2. Stats are calculated on the device (`src/lib/stats.ts`).
3. If the user leaves AI on, `buildPayload` in `src/lib/story.ts` sends numbers, fixed choices and top emojis to `/api/captions`. `PayloadSchema` rejects anything else, so names and messages can't be included.
4. The server asks Claude or Gemini for captions and a look for the film (title, cast, music, pacing), and stores the stats and the answer in MongoDB with a 30-day expiry.
5. Names are put into the captions on the device.

From a "with media" zip, only the file list and the chat are read at first, so a file of several GB opens as fast as a small one. Everything opened is checked against the checksum stored in the zip. If the user chooses "With media", stickers and photos are opened on the device (`src/lib/media.ts`) and never sent anywhere.

Keep it that way: no analytics, ads or third-party scripts on this page. The Content Security Policy in `next.config.ts` only allows connections to this site.

## Where things are

| File | What it does |
|---|---|
| `src/lib/parser.ts` | Reads iPhone and Android export formats |
| `src/lib/coverage.ts` | Works out the dates covered, with and without media |
| `src/lib/names.ts` | Suggests short names |
| `src/lib/captions.ts`, `personalities.ts` | Built-in captions, AI safety checks, the 12 personalities |
| `src/lib/story.ts` | Decides the scenes and their order |
| `src/lib/look.ts` | Skies, colours, costumes, music choices and film titles, and the rules used without AI |
| `src/lib/buddy.ts`, `shapes.ts` | Draws the characters, and the basic shapes everything is made of |
| `src/lib/music.ts` | Five original tracks, composed in code and played by the browser, so there are no audio files or licences. `SCORE` sets how full the music is in each scene |
| `src/lib/scene.ts` | Draws every scene once; `SceneView.tsx` draws it on screen and `paint.ts` draws the share image |
| `src/lib/ai.ts`, `gemini.ts` | The AI request. It picks from fixed options, writes the title and captions, and never invents colours |
| `src/lib/video.ts`, `video.worker.ts` | Makes the whole film as a video on the user's device |
| `src/lib/sprites.ts`, `motion.ts`, `mp4.ts` | Draws each scene's pictures once, works out how they move, and writes the MP4 file |
| `src/lib/stage.ts`, `src/components/SceneView.tsx` | Draws each moment on one canvas, on screen and for the video |
| `src/lib/banter.ts`, `src/components/Loading.tsx` | What the cast says to each other while a film is made |
| `src/lib/file.ts` | Reads the zip, including the Zip64 format used above 4 GB, and catches damaged files |
| `src/lib/usage.ts`, `scripts/usage.mjs` | Records what each AI call used, and reports the totals |
| `src/lib/config.ts` | App name, year and limits |
