import { describe, expect, test } from "bun:test";
import { crc32 } from "./bytes.ts";
import { gifPayloads, parseGifAck, splitWrites, uploadGif, writeSize, type UploadLink } from "./upload.ts";

const ack = (s: number) => Uint8Array.of(5, 0, 1, 0, s);
const big = new Uint8Array(8200).fill(0xdd); // 3 chunks

test("payload header and chunking match gif.rs", () => {
  expect(gifPayloads(new Uint8Array(0))).toEqual([]);
  expect(gifPayloads(new Uint8Array(1)).map((p) => p.length)).toEqual([17]);
  expect(gifPayloads(new Uint8Array(4096)).length).toBe(1);
  expect(gifPayloads(new Uint8Array(4097)).map((p) => p.length)).toEqual([4112, 17]);
  const [a, b] = gifPayloads(big);
  const crc = crc32(big);
  expect([...(a ?? []).slice(0, 16)]).toEqual([0x10, 0x10, 1, 0, 0, 0x08, 0x20, 0, 0, crc & 255, (crc >>> 8) & 255, (crc >>> 16) & 255, crc >>> 24, 5, 0, 13]);
  expect(b?.[4]).toBe(2);
});

test("a slot only changes byte 15", () => {
  const [now] = gifPayloads(big);
  const [saved] = gifPayloads(big, 0);
  expect(saved?.[15]).toBe(0);
  expect([...(saved ?? [])].filter((v, i) => v !== now?.[i]).length).toBe(1);
});

test("seconds go in bytes 13 and 14, little endian", () => {
  const [p] = gifPayloads(big, 3, 300);
  expect([...(p ?? [])].slice(13, 16)).toEqual([0x2c, 0x01, 3]);
});

test("write size follows the MTU", () => {
  expect([null, 23, 185, 512, 517].map(writeSize)).toEqual([20, 20, 182, 509, 509]);
  expect(splitWrites(new Uint8Array(1000), 509).map((w) => w.length)).toEqual([509, 491]);
});

test("ack parsing ignores other notifications", () => {
  expect([0, 1, 2, 3, 9].map((s) => parseGifAck(ack(s)))).toEqual(["refused", "next", "noSpace", "done", null]);
  expect(parseGifAck(Uint8Array.of(5, 0, 4, 128, 1))).toBeNull();
});

/** A device that answers write n (from 0) with the given statuses. Answers arrive before the write resolves. */
function device(answer: (n: number) => number[] | "lose" | "throw") {
  let notify: (b: Uint8Array) => void = () => {};
  let lose = () => {};
  const writes: Uint8Array[] = [];
  const link: UploadLink = {
    async write(p) {
      const a = answer(writes.length);
      writes.push(p);
      if (a === "throw") throw new Error("gatt 133");
      if (a === "lose") return lose();
      for (const s of a) notify(ack(s));
    },
    onNotify: (l) => ((notify = l), () => {}),
    onLost: (l) => ((lose = l), () => {}),
  };
  return { link, writes };
}
const slept: number[] = [];
const sleep = async (ms: number) => {
  slept.push(ms);
  await new Promise((r) => setTimeout(r, 1));
};

describe("upload", () => {
  const run = (d: ReturnType<typeof device>, o = {}) => uploadGif(d.link, big, { sleep, ...o });

  test("acked chunks finish on 03", async () => {
    const d = device((n) => [n === 2 ? 3 : 1]);
    expect(await run(d)).toEqual({ ok: true, confirmed: true });
    expect(d.writes.length).toBe(3);
  });
  test("an early 03 (device already has this GIF) stops the upload", async () => {
    const d = device(() => [3]);
    expect(await run(d)).toEqual({ ok: true, confirmed: true });
    expect(d.writes.length).toBe(1);
  });
  test("01 after the last chunk keeps waiting for 03", async () => {
    expect(await run(device((n) => (n === 2 ? [1, 3] : [1])))).toEqual({ ok: true, confirmed: true });
  });
  test("refused restarts once from chunk 1", async () => {
    const d = device((n) => [n === 0 ? 0 : n === 3 ? 3 : 1]);
    expect(await run(d)).toEqual({ ok: true, confirmed: true });
    expect(d.writes[1]?.[4]).toBe(0);
    const never = device(() => [0]);
    expect(await run(never)).toEqual({ ok: false, reason: "refused" });
    expect(never.writes.length).toBe(2);
  });
  test("no space fails", async () => {
    expect(await run(device(() => [2]))).toEqual({ ok: false, reason: "noSpace" });
  });
  test("a silent device gets timed mode: one 5 s wait, then 1 s per chunk, nothing sent twice", async () => {
    slept.length = 0;
    const d = device(() => []);
    expect(await run(d)).toEqual({ ok: true, confirmed: false });
    expect(d.writes.length).toBe(3);
    expect(slept).toEqual([5000, 1000, 1000]);
  });
  test("silence after an ack is a failure", async () => {
    expect(await run(device((n) => (n === 0 ? [1] : [])))).toEqual({ ok: false, reason: "timeout" });
    expect(
      await run(
        device(() => []),
        { acksSeen: true },
      ),
    ).toEqual({ ok: false, reason: "timeout" });
  });
  test("lost link and write errors", async () => {
    expect(await run(device((n) => (n === 1 ? "lose" : [1])))).toEqual({ ok: false, reason: "link" });
    expect(await run(device(() => "throw"))).toEqual({ ok: false, reason: "link", detail: "gatt 133" });
  });
  test("cancel stops between chunks", async () => {
    let sent = 0;
    const d = device(() => [1]);
    expect(await run(d, { onProgress: () => sent++, isCancelled: () => sent === 1 })).toEqual({ ok: false, reason: "cancelled" });
    expect(d.writes.length).toBe(1);
  });
});
