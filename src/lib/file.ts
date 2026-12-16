import { MAX_CHAT_BYTES } from "./config";

export class ChatFileError extends Error {}

export interface ChatFile {
  text: string;
  /** null when a bare .txt file gives no clue. */
  withMedia: boolean | null;
  /** Everything in the zip except the chat itself. Listed, not opened. */
  attachments: ZipEntry[];
}

/** Reads only the chat text. Photos and stickers are opened later, and only if the user asks for them. */
export async function readChatFile(file: Blob, name: string): Promise<ChatFile> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (isZip) return readZip(file);
  if (!/\.txt$/i.test(name)) {
    throw new ChatFileError("That isn't a WhatsApp export. Pick the .zip or .txt file you saved.");
  }
  if (file.size > MAX_CHAT_BYTES) throw new ChatFileError("That file is too big to be a chat.");
  return { text: await file.text(), withMedia: null, attachments: [] };
}

export interface ZipEntry {
  name: string;
  crc: number;
  method: number;
  packed: number;
  size: number;
  offset: number;
}

async function readZip(file: Blob): Promise<ChatFile> {
  const broken = () => new ChatFileError("That zip file looks damaged. Try exporting the chat again.");
  const tailStart = Math.max(0, file.size - 66_000);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw broken();
  let dirSize = tail.getUint32(end + 12, true);
  let dirStart = tail.getUint32(end + 16, true);
  // Large zips (Zip64) keep the real numbers in an extra record, found through a pointer just before this one.
  if (end >= 20 && tail.getUint32(end - 20, true) === 0x07064b50) {
    const at = big(tail, end - 12);
    const record = new DataView(await file.slice(at, at + 56).arrayBuffer());
    if (record.byteLength < 56 || record.getUint32(0, true) !== 0x06064b50) throw broken();
    dirSize = big(record, 40);
    dirStart = big(record, 48);
  }
  if (dirStart + dirSize > file.size || dirSize > 20_000_000) throw broken();

  const dir = new DataView(await file.slice(dirStart, dirStart + dirSize).arrayBuffer());
  const entries: ZipEntry[] = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; ) {
    const nameLength = dir.getUint16(p + 28, true);
    const nameBytes = new Uint8Array(dir.buffer, p + 46, Math.min(nameLength, dir.byteLength - p - 46));
    const entry = {
      name: new TextDecoder().decode(nameBytes),
      method: dir.getUint16(p + 10, true),
      crc: dir.getUint32(p + 16, true),
      packed: dir.getUint32(p + 20, true),
      size: dir.getUint32(p + 24, true),
      offset: dir.getUint32(p + 42, true),
    };
    const extra = p + 46 + nameLength;
    const extraEnd = Math.min(extra + dir.getUint16(p + 30, true), dir.byteLength);
    for (let x = extra; x + 4 <= extraEnd; x += 4 + dir.getUint16(x + 2, true)) {
      if (dir.getUint16(x, true) !== 1) continue;
      // Zip64: the numbers that didn't fit above, always in this order.
      let at = x + 4;
      for (const key of ["size", "packed", "offset"] as const) {
        if (entry[key] !== 0xffffffff || at + 8 > extraEnd) continue;
        entry[key] = big(dir, at);
        at += 8;
      }
      break;
    }
    entries.push(entry);
    p = extra + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }

  const files = entries.filter((e) => !e.name.endsWith("/") && !e.name.startsWith("__MACOSX"));
  const texts = files.filter((e) => /\.txt$/i.test(e.name));
  const chat =
    texts.find((e) => /(^|\/)_chat\.txt$/i.test(e.name)) ??
    texts.find((e) => /(^|\/)whatsapp chat/i.test(e.name)) ??
    texts.sort((a, b) => b.size - a.size)[0];
  if (!chat) throw new ChatFileError("There's no chat inside that zip. Pick the one WhatsApp made.");
  if (chat.size > MAX_CHAT_BYTES) throw new ChatFileError("That file is too big to be a chat.");

  const data = await openEntry(file, chat, MAX_CHAT_BYTES).catch((e) => {
    throw e instanceof ChatFileError ? e : broken();
  });
  return {
    text: await data.text(),
    withMedia: files.length > 1,
    attachments: files.filter((e) => e !== chat),
  };
}

const big = (view: DataView, at: number) => Number(view.getBigUint64(at, true));

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i;
});

/** Opens one file from the zip, and checks it against the checksum stored with it. */
export async function openEntry(file: Blob, entry: ZipEntry, maxBytes: number, type = ""): Promise<Blob> {
  const local = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer());
  if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw new Error("Bad zip entry");
  const start = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const data = file.slice(start, start + entry.packed, type);
  if (entry.method !== 0 && entry.method !== 8) throw new Error("Unsupported zip entry");

  const reader = (entry.method === 0 ? data.stream() : data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  let crc = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      if ((crc ^ -1) >>> 0 !== entry.crc) throw new Error("Damaged zip entry");
      return new Blob(parts, { type });
    }
    bytes += value.byteLength;
    // The size written in a zip can lie, so count what actually comes out.
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new ChatFileError("That file is too big to be a chat.");
    }
    for (let i = 0; i < value.length; i++) crc = CRC[(crc ^ value[i]) & 255] ^ (crc >>> 8);
    parts.push(value);
  }
}
