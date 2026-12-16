import { YEAR } from "./config";
import type { ZipEntry } from "./file";
import type { Message } from "./parser";

export interface StickerGroup {
  entry: ZipEntry;
  /** Times it was sent this year. */
  count: number;
}

export interface ChatMedia {
  /** Newest first. */
  photos: ZipEntry[];
  /** Most used first. */
  stickers: StickerGroup[];
}

/** iPhone: 00000012-PHOTO-2026-03-14-21-41-05.jpg. Android: IMG-20260314-WA0001.jpg. */
function fromAnotherYear(name: string) {
  const year = /(?:^|\D)(20\d{2})-?(?:0[1-9]|1[0-2])-?(?:[0-2]\d|3[01])(?:\D|$)/.exec(name)?.[1];
  return year !== undefined && +year !== YEAR;
}
const isSticker = (name: string) => /\.webp$/i.test(name) && !/^(?:\d+-)?(?:IMG|PHOTO)-/i.test(name);

/**
 * Finds this year's photos and counts its stickers. Nothing is opened here.
 *
 * Uses are counted from the messages, not the files: Android keeps one file for a sticker however
 * often it's sent, and names it after the day it was first saved, which can be years ago.
 */
export function sortMedia(entries: ZipEntry[], messages: Message[]): ChatMedia {
  const sent = new Map<string, { count: number; last: number }>();
  let mentions = false;
  for (const m of messages) {
    if (!m.file) continue;
    mentions = true;
    if (new Date(m.t).getUTCFullYear() !== YEAR) continue;
    const use = sent.get(m.file);
    if (use) {
      use.count++;
      use.last = Math.max(use.last, m.t);
    } else sent.set(m.file, { count: 1, last: m.t });
  }

  const photos: { entry: ZipEntry; last: number }[] = [];
  const stickers = new Map<string, StickerGroup>();
  entries.forEach((entry, i) => {
    const name = entry.name.split("/").pop()!;
    let use = sent.get(name.toLowerCase());
    if (!use) {
      // Only when the chat never names its files is the zip the best clue there is.
      if (mentions || fromAnotherYear(name)) return;
      use = { count: 1, last: i };
    }
    if (isSticker(name)) {
      // An iPhone writes a new file each time, so the same picture (checksum and size) is added up.
      const key = `${entry.crc}-${entry.size}`;
      const group = stickers.get(key);
      if (group) group.count += use.count;
      else stickers.set(key, { entry, count: use.count });
    } else if (/\.(jpe?g|png|webp)$/i.test(name)) photos.push({ entry, last: use.last });
  });
  return {
    photos: photos.sort((a, b) => b.last - a.last).map((p) => p.entry),
    stickers: [...stickers.values()].sort((a, b) => b.count - a.count),
  };
}
