import { describe, expect, it } from "vitest";
import { crc32, deflateRawSync } from "node:zlib";
import { parseChat } from "../src/lib/parser";
import { friendlyName, suggestNames } from "../src/lib/names";
import { computeStats } from "../src/lib/stats";
import { getCoverage } from "../src/lib/coverage";
import { openEntry, readChatFile } from "../src/lib/file";
import { sortMedia } from "../src/lib/media";
import { sampleChat } from "../src/lib/sample";

const at = (s: string) => Date.parse(s + "Z");

describe("parser", () => {
  it("reads iPhone exports, dropping WhatsApp's own lines", () => {
    const chat = parseChat(
      [
        "[13/12/2026, 9:41:05 PM] Riya: ‎Messages and calls are end-to-end encrypted.",
        "[13/12/2026, 9:41:05 PM] Riya: Reached home!",
        "second line: with colon",
        "‎[13/12/2026, 9:42:00 PM] Aarav: ‎image omitted",
        "[13/12/2026, 9:43:00 PM] Aarav: ‎This message was deleted.",
        "[13/12/2026, 9:44:00 PM] Goa Gang: ‎Riya added Kabir",
        "[14/12/2026, 12:05:00 AM] Aarav: ok ‎<This message was edited>",
      ].join("\r\n"),
    );
    expect(chat.messages.map((m) => [m.sender, m.kind, m.text])).toEqual([
      ["Riya", "text", "Reached home!\nsecond line: with colon"],
      ["Aarav", "media", ""],
      ["Aarav", "deleted", ""],
      ["Aarav", "text", "ok"],
    ]);
    expect(chat.messages[0].t).toBe(at("2026-12-13T21:41:05"));
    expect(chat.messages[3].t).toBe(at("2026-12-14T00:05:00"));
  });

  it("reads Android exports in 12 and 24 hour time", () => {
    const chat = parseChat(
      [
        "15/12/2026, 9:41 pm - Riya added Rahul",
        "15/12/2026, 9:41 pm - Riya: Hi",
        "15/12/2026, 21:42 - Rahul: <Media omitted>",
        "15.12.26, 21:43 - Rahul: IMG-1.jpg (file attached)",
        '15/12/2026, 21:44 - Riya changed the group name from "a: b" to "c"',
      ].join("\n"),
    );
    expect(chat.messages.map((m) => [m.sender, m.kind])).toEqual([["Riya", "text"], ["Rahul", "media"], ["Rahul", "media"]]);
    expect(chat.messages[0].t).toBe(at("2026-12-15T21:41:00"));
    expect(chat.mentionsAttachments).toBe(true);
  });

  it("works out day and month order", () => {
    expect(parseChat("12/25/26, 9:00 AM - A: x").order).toBe("MDY");
    expect(parseChat("25/12/26, 9:00 AM - A: x").order).toBe("DMY");
    expect(parseChat("2026-12-25, 09:00 - A: x").messages[0].t).toBe(at("2026-12-25T09:00:00"));
    const byOrder = parseChat("1/2/26, 9:00 - A: x\n1/3/26, 9:00 - A: x\n2/1/26, 9:00 - A: x");
    expect([byOrder.order, byOrder.orderAmbiguous]).toEqual(["MDY", false]);
    const unclear = parseChat("05/12/2026, 9:00 - A: x");
    expect([unclear.order, unclear.orderAmbiguous]).toEqual(["DMY", true]);
    expect(parseChat("05/12/2026, 9:00 - A: x", "MDY").messages[0].t).toBe(at("2026-05-12T09:00:00"));
  });

  it("finds nothing in an ordinary text file", () => {
    expect(parseChat("shopping list\n- milk: 2\n").messages).toEqual([]);
  });
});

describe("names", () => {
  it.each([
    ["Rahul Sharma", "Rahul"],
    ["Rahul Plumber Andheri", "Rahul"],
    ["Plumber Rahul", "Rahul"],
    ["Dr. Anjali Verma", "Dr. Anjali"],
    ["xX_rohan_07_Xx", "Rohan"],
    ["priya.sharma99", "Priya"],
    ["RAHUL", "Rahul"],
    ["Mom ❤️", "Mom ❤️"],
    ["Ramesh Uncle", "Ramesh Uncle"],
    ["~ Riya", "Riya"],
    ["राहुल शर्मा", "राहुल"],
    ["+91 98000 00010", null],
  ])("%s becomes %s", (saved, expected) => expect(friendlyName(saved)).toBe(expected));

  it("keeps names unique and never shows numbers", () => {
    const names = suggestNames(["Rahul Sharma", "Rahul Khanna", "+91 98000 00010", "+91 98000 00011"]);
    expect(Object.values(names)).toEqual(["Rahul S.", "Rahul K.", "Mystery Texter", "Mystery Texter 2"]);
  });
});

describe("stats", () => {
  const lines = [
    "31/12/2025, 23:00 - A: old",
    "13/01/2026, 22:00 - A: pizza 😂👍🏽",
    "13/01/2026, 22:10 - B: pizza pizza 😂 https://x.com/secret 4455",
    "14/01/2026, 08:00 - B: pizza A",
    "14/01/2026, 22:00 - B: <Media omitted>",
    "16/01/2026, 22:00 - C: yo",
  ].join("\n");

  it("counts only 2026 and merges people given the same name", () => {
    const s = computeStats(parseChat(lines).messages, { A: "Asha", B: "Bo", C: "Bo" })!;
    expect(s.total).toBe(5);
    expect(s.people.map((p) => [p.key, p.count])).toEqual([["Bo", 4], ["Asha", 1]]);
    expect(s.peakHour).toBe(22);
    expect(s.streak).toBe(2);
    expect(s.activeDays).toBe(3);
    expect(s.busiest.count).toBe(2);
    expect(s.topEmojis).toEqual([{ emoji: "😂", count: 2 }, { emoji: "👍", count: 1 }]);
    expect(s.topWords).toEqual([{ word: "pizza", count: 4 }]);
    expect(s.starts).toBe(4);
    expect(s.media).toBe(1);
  });

  it("returns null without 2026 messages", () => {
    expect(computeStats(parseChat("31/12/2025, 23:00 - A: old").messages, {})).toBeNull();
  });
});

describe("coverage", () => {
  const spread = (n: number, from: string, to: string) => {
    const [a, b] = [at(from), at(to)];
    return Array.from({ length: n }, (_, i) => ({ t: a + ((b - a) * i) / (n - 1), sender: "A", kind: "text" as const, text: "" }));
  };
  it("estimates the with-media date from a full text export", () => {
    const c = getCoverage(spread(35_000, "2026-01-01T00:00:00", "2026-12-15T00:00:00"), false);
    expect([c.withoutMedia.fullYear, c.withoutMedia.estimate, c.cutOff]).toEqual([true, false, false]);
    expect(c.withMedia.estimate).toBe(true);
    expect(new Date(c.withMedia.from).getUTCMonth()).toBe(8);
  });
  it("spots a cut-off media export", () => {
    const c = getCoverage(spread(10_000, "2026-09-06T00:00:00", "2026-12-15T00:00:00"), true);
    expect([c.cutOff, c.withoutMedia.fullYear, c.withoutMedia.estimate]).toEqual([true, true, true]);
  });
  it("doesn't call a new chat cut off", () => {
    const c = getCoverage(spread(3_000, "2026-06-01T00:00:00", "2026-12-15T00:00:00"), false);
    expect([c.cutOff, c.startsLate]).toEqual([false, true]);
  });
});

function zip(files: Record<string, string>): Blob {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(body));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(body), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(Buffer.byteLength(body), 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, n, data);
    dir.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Blob([new Uint8Array(Buffer.concat([...parts, d, end]))]);
}

describe("files", () => {
  it("reads the chat out of a zip and notices media", async () => {
    expect(await readChatFile(zip({ "_chat.txt": "hello ❤️" }), "x.zip")).toEqual({ text: "hello ❤️", withMedia: false, attachments: [] });
    const mixed = await readChatFile(zip({ "notes.txt": "a much longer document", "_chat.txt": "hi", "a.jpg": "x" }), "x.zip");
    expect([mixed.text, mixed.withMedia, mixed.attachments.map((a) => a.name)]).toEqual(["hi", true, ["notes.txt", "a.jpg"]]);
  });
  it("groups repeated stickers and skips other years", async () => {
    const file = zip({
      "_chat.txt": "hi",
      "00000001-STICKER-2026-03-14-21-41-05.webp": "cat",
      "00000002-STICKER-2026-03-15-21-41-05.webp": "dog!",
      "00000003-STICKER-2026-03-16-21-41-05.webp": "dog!",
      "00000004-PHOTO-2025-03-16-21-41-05.jpg": "old",
      "00000005-PHOTO-2026-03-16-21-41-05.jpg": "first",
      "IMG-20260317-WA0001.jpg": "second",
      "00000006-VIDEO-2026-03-16-21-41-05.mp4": "video",
    });
    const media = sortMedia((await readChatFile(file, "x.zip")).attachments, []);
    expect(media.stickers.map((s) => s.count)).toEqual([2, 1]);
    expect(await (await openEntry(file, media.stickers[0].entry, 100)).text()).toBe("dog!");
    await expect(openEntry(file, media.stickers[0].entry, 2)).rejects.toThrow();
    expect(media.photos.map((p) => p.name)).toEqual(["IMG-20260317-WA0001.jpg", "00000005-PHOTO-2026-03-16-21-41-05.jpg"]);
  });
  it("counts how often a sticker was sent, not how many files there are (Android)", async () => {
    // One file each, named after the day it was first saved. The favourite is from 2023.
    const file = zip({
      "WhatsApp Chat with Rahul.txt": [
        "14/03/2025, 9:40 pm - Asha: STK-20250101-WA0009.webp (file attached)",
        "14/03/2025, 9:41 pm - Asha: STK-20250101-WA0009.webp (file attached)",
        ...Array.from({ length: 5 }, (_, i) => `1${i}/03/2026, 9:41 pm - Asha: \u200eSTK-20230514-WA0003.webp (file attached)`),
        "20/03/2026, 9:42 pm - Rahul: STK-20260314-WA0001.webp (file attached)",
        "21/03/2026, 9:42 pm - Rahul: STK-20260315-WA0002.webp (archivo adjunto)",
        "22/03/2026, 9:42 pm - Rahul: STK-20260315-WA0002.webp (archivo adjunto)",
        "23/03/2026, 9:43 pm - Rahul: IMG-20240101-WA0001.jpg (file attached)\nlook at us then",
        "24/03/2026, 9:43 pm - Rahul: IMG-20260324-WA0001.jpg (file attached)",
      ].join("\n"),
      "STK-20260314-WA0001.webp": "once",
      "STK-20250101-WA0009.webp": "last year only",
      "STK-20260315-WA0002.webp": "twice",
      "STK-20230514-WA0003.webp": "favourite",
      "IMG-20240101-WA0001.jpg": "old photo, shared this year",
      "IMG-20260324-WA0001.jpg": "new photo",
    });
    const read = await readChatFile(file, "x.zip");
    const media = sortMedia(read.attachments, parseChat(read.text).messages);
    expect(media.stickers.map((s) => [s.entry.name, s.count])).toEqual([["STK-20230514-WA0003.webp", 5], ["STK-20260315-WA0002.webp", 2], ["STK-20260314-WA0001.webp", 1]]);
    expect(media.photos.map((p) => p.name)).toEqual(["IMG-20260324-WA0001.jpg", "IMG-20240101-WA0001.jpg"]);
  });
  it("adds up the separate files an iPhone writes for one sticker", async () => {
    const line = (n: number, day: number) => `[${day}/03/2026, 9:41:05 PM] Asha: \u200e<attached: 0000000${n}-STICKER-2026-03-${day}-21-41-05.webp>`;
    const file = zip({
      "_chat.txt": [line(1, 11), line(2, 12), line(3, 13)].join("\n"),
      "00000001-STICKER-2026-03-11-21-41-05.webp": "cat",
      "00000002-STICKER-2026-03-12-21-41-05.webp": "dog!",
      "00000003-STICKER-2026-03-13-21-41-05.webp": "dog!",
    });
    const read = await readChatFile(file, "x.zip");
    expect(sortMedia(read.attachments, parseChat(read.text).messages).stickers.map((s) => s.count)).toEqual([2, 1]);
  });
  it("reads the extended format that very large zips use", async () => {
    const plain = Buffer.from(await zip({ "_chat.txt": "hello", "a.jpg": "photo" }).arrayBuffer());
    const end = plain.length - 22;
    const [dirSize, dirStart] = [plain.readUInt32LE(end + 12), plain.readUInt32LE(end + 16)];
    // Move each offset, and the directory's own position, into the Zip64 fields.
    const dir: Buffer[] = [];
    for (let p = dirStart; p < end; ) {
      const length = 46 + plain.readUInt16LE(p + 28);
      const row = Buffer.from(plain.subarray(p, p + length));
      const extra = Buffer.alloc(12);
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(8, 2);
      extra.writeBigUInt64LE(BigInt(row.readUInt32LE(42)), 4);
      row.writeUInt32LE(0xffffffff, 42);
      row.writeUInt16LE(12, 30);
      dir.push(row, extra);
      p += length;
    }
    const d = Buffer.concat(dir);
    expect(d.length).toBe(dirSize + 24);
    const record = Buffer.alloc(56);
    record.writeUInt32LE(0x06064b50, 0);
    record.writeBigUInt64LE(BigInt(d.length), 40);
    record.writeBigUInt64LE(BigInt(dirStart), 48);
    const pointer = Buffer.alloc(20);
    pointer.writeUInt32LE(0x07064b50, 0);
    pointer.writeBigUInt64LE(BigInt(dirStart + d.length), 8);
    const last = Buffer.from(plain.subarray(end));
    last.writeUInt32LE(0xffffffff, 12);
    last.writeUInt32LE(0xffffffff, 16);
    const file = new Blob([new Uint8Array(Buffer.concat([plain.subarray(0, dirStart), d, record, pointer, last]))]);
    const read = await readChatFile(file, "x.zip");
    expect(read.text).toBe("hello");
    expect(await (await openEntry(file, read.attachments[0], 100)).text()).toBe("photo");
  });
  it("notices damage instead of showing wrong numbers", async () => {
    const good = Buffer.from(await zip({ "_chat.txt": "hello there", "a.jpg": "x" }).arrayBuffer());
    const start = 30 + "_chat.txt".length;
    // Flip every bit of the chat's data in turn. Only unused padding bits may pass, and then the text is intact.
    let caught = 0;
    for (let bit = start * 8; bit < (start + 13) * 8; bit++) {
      const bad = Buffer.from(good);
      bad[bit >> 3] ^= 1 << (bit & 7);
      const text = await readChatFile(new Blob([new Uint8Array(bad)]), "x.zip").then((r) => r.text, (e) => (expect(e.message).toMatch(/damaged/), null));
      if (text === null) caught++;
      else expect(text).toBe("hello there");
    }
    expect(caught).toBeGreaterThan(95);
    await expect(readChatFile(new Blob([new Uint8Array(good.subarray(0, good.length - 40))]), "x.zip")).rejects.toThrow(/damaged/);
  });
  it("rejects other files kindly", async () => {
    await expect(readChatFile(zip({ "a.jpg": "x" }), "x.zip")).rejects.toThrow(/no chat/);
    await expect(readChatFile(new Blob(["PK nonsense"]), "x.zip")).rejects.toThrow(/damaged/);
    await expect(readChatFile(new Blob(["x"]), "x.pdf")).rejects.toThrow(/isn't a WhatsApp export/);
  });
});

describe("sample", () => {
  it.each(["duo", "group"] as const)("%s parses cleanly", (kind) => {
    const chat = parseChat(sampleChat(kind));
    const s = computeStats(chat.messages, {})!;
    expect(chat.orderAmbiguous).toBe(false);
    expect(s.busiest.count).toBe(412);
    expect(s.people).toHaveLength(kind === "duo" ? 2 : 6);
  });
});
