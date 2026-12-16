import { getCoverage, type Coverage } from "./coverage";
import { ChatFileError, openEntry, readChatFile, type ZipEntry } from "./file";
import { sortMedia, type ChatMedia } from "./media";
import { parseChat, type DateOrder, type Message } from "./parser";
import { sampleChat } from "./sample";
import { computeStats, type Stats } from "./stats";
import { YEAR } from "./config";

export type Request =
  | { type: "file"; file: File }
  | { type: "sample"; kind: "duo" | "group" }
  | { type: "order"; order: DateOrder }
  | { type: "stats"; rename: Record<string, string> }
  | { type: "images"; kind: "photos" | "stickers"; from: number; count: number };

export interface Summary {
  people: { saved: string; count: number }[];
  totalInYear: number;
  coverage: Coverage;
  order: DateOrder;
  orderAmbiguous: boolean;
  /** How many of each the zip holds. Both zero when the file has none inside. */
  photos: number;
  stickers: number;
}
export interface Picture {
  id: number;
  blob: Blob;
  count: number;
}
export type Response =
  | { type: "summary"; summary: Summary }
  | { type: "stats"; stats: Stats }
  | { type: "images"; images: Picture[] }
  | { type: "error"; message: string };

// The chat lives only in this worker's memory and disappears when the worker stops.
let text = "";
let uploadedWithMedia = false;
let messages: Message[] = [];
let orderAmbiguous = false;
let source: Blob | null = null;
let attachments: ZipEntry[] = [];
let media: ChatMedia = { photos: [], stickers: [] };

function summarise(order?: DateOrder): Summary {
  const chat = parseChat(text, order);
  if (!chat.messages.length) {
    throw new ChatFileError("This doesn't look like a WhatsApp chat. Use Export chat in WhatsApp, then pick that file.");
  }
  messages = chat.messages.sort((a, b) => a.t - b.t);
  if (!order) orderAmbiguous = chat.orderAmbiguous;
  media = sortMedia(attachments, messages);
  const people = new Map<string, number>();
  let totalInYear = 0;
  for (const m of messages) {
    if (new Date(m.t).getUTCFullYear() !== YEAR) continue;
    totalInYear++;
    people.set(m.sender, (people.get(m.sender) ?? 0) + 1);
  }
  if (!totalInYear) throw new ChatFileError(`There are no messages from ${YEAR} in this chat. Try a busier one.`);
  return {
    people: [...people].sort((a, b) => b[1] - a[1]).map(([saved, count]) => ({ saved, count })),
    totalInYear,
    coverage: getCoverage(messages, uploadedWithMedia || chat.mentionsAttachments),
    order: chat.order,
    orderAmbiguous,
    photos: media.photos.length,
    stickers: media.stickers.length,
  };
}

const MAX_PHOTO = 30_000_000;
const MAX_STICKER = 2_000_000;

async function openPhoto(entry: ZipEntry): Promise<Blob> {
  const type = /png$/i.test(entry.name) ? "image/png" : "image/jpeg";
  const original = await openEntry(source!, entry, MAX_PHOTO, type);
  // Shrink it: a few full-size photos can exhaust a phone's memory. This also drops location data.
  const bitmap = await createImageBitmap(original);
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
}

async function openImages(kind: "photos" | "stickers", from: number, count: number): Promise<Picture[]> {
  const images: Picture[] = [];
  for (let id = from; id < Math.min(from + count, media[kind].length); id++) {
    try {
      if (kind === "photos") images.push({ id, blob: await openPhoto(media.photos[id]), count: 1 });
      else {
        const { entry, count: uses } = media.stickers[id];
        images.push({ id, blob: await openEntry(source!, entry, MAX_STICKER, "image/webp"), count: uses });
      }
    } catch {
      // A damaged or unsupported picture is simply left out.
    }
  }
  return images;
}

self.onmessage = async ({ data: { id, request: data } }: MessageEvent<{ id: number; request: Request }>) => {
  const reply = (response: Response) => self.postMessage({ id, response });
  try {
    if (data.type === "stats") {
      const stats = computeStats(messages, data.rename);
      if (!stats) throw new ChatFileError(`There are no messages from ${YEAR} in this chat.`);
      return reply({ type: "stats", stats });
    }
    if (data.type === "images") {
      return reply({ type: "images", images: await openImages(data.kind, data.from, data.count) });
    }
    if (data.type === "file") {
      const read = await readChatFile(data.file, data.file.name);
      text = read.text;
      uploadedWithMedia = read.withMedia ?? false;
      source = data.file;
      attachments = read.attachments;
    } else if (data.type === "sample") {
      text = sampleChat(data.kind);
      uploadedWithMedia = false;
      attachments = [];
    }
    reply({ type: "summary", summary: summarise(data.type === "order" ? data.order : undefined) });
  } catch (e) {
    reply({ type: "error", message: e instanceof ChatFileError ? e.message : "Something went wrong reading that file. Try exporting the chat again." });
  }
};
