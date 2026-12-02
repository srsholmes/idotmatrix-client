import { expect, test } from "bun:test";
import { GifReader } from "omggif";
import { PictureError, decodeGif, dropFrames, encodeGif, encodeWithin, resizeToSquare, type Frame } from "./gif.ts";

const solid = (n: number, r: number, g: number, b: number, a = 255) => {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) out.set([r, g, b, a], i * 4);
  return out;
};
const px = (d: Uint8Array, size: number, x: number, y: number) => [...d.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
const tree = new Uint8Array(await Bun.file(new URL("../../../../examples/gifs/christmas-tree.gif", import.meta.url)).arrayBuffer());

test("contain pads with black, cover fills, extreme shapes don't vanish", () => {
  const wide = solid(8 * 4, 255, 0, 0);
  expect(px(resizeToSquare(wide, 8, 4, 8, "contain", "nearest"), 8, 0, 0)).toEqual([0, 0, 0, 255]);
  expect(px(resizeToSquare(wide, 8, 4, 8, "contain", "nearest"), 8, 0, 3)).toEqual([255, 0, 0, 255]);
  expect(px(resizeToSquare(wide, 8, 4, 8, "cover", "smooth"), 8, 0, 0)).toEqual([255, 0, 0, 255]);
  expect(resizeToSquare(solid(1000, 9, 9, 9), 1000, 1, 64, "contain", "smooth").some((v, i) => i % 4 === 0 && v === 9)).toBe(true);
});

test("transparent pixels become black", () => {
  expect(px(resizeToSquare(solid(64, 255, 255, 255, 0), 8, 8, 4, "contain", "smooth"), 4, 1, 1)).toEqual([0, 0, 0, 255]);
});

test("smooth averages, nearest picks", () => {
  const checker = Uint8Array.from([255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  expect(px(resizeToSquare(checker, 2, 2, 1, "contain", "smooth"), 1, 0, 0)).toEqual([180, 180, 180, 255]);
  expect([0, 255]).toContain(px(resizeToSquare(checker, 2, 2, 1, "contain", "nearest"), 1, 0, 0)[0] ?? -1);
});

test("round trip keeps frames, delays, pixels and a 256-colour global table only", async () => {
  const frames = await decodeGif(tree, { size: 64, fit: "contain", scaling: "nearest" });
  expect(frames.length).toBe(64);
  const gif = encodeGif(frames, 64);
  expect((gif[10] ?? 0) & 0x87).toBe(0x87); // global table, 256 entries
  const reader = new GifReader(gif);
  expect(reader.numFrames()).toBe(64);
  for (let i = 0; i < 64; i++) expect((reader.frameInfo(i) as unknown as { has_local_palette: boolean }).has_local_palette).toBe(false);
  const again = await decodeGif(gif, { size: 64, fit: "contain", scaling: "nearest" });
  expect(again.map((f) => f.delayMs)).toEqual(frames.map((f) => f.delayMs));
  let worst = 0;
  frames.forEach((f, i) => f.rgba.forEach((v, k) => (worst = Math.max(worst, Math.abs(v - (again[i]?.rgba[k] ?? 0))))));
  expect(worst).toBeLessThan(24);
});

test("a single-colour picture still gets 256 palette entries", () => {
  const gif = encodeGif([{ rgba: solid(256, 255, 0, 0), delayMs: 100 }], 16);
  expect((gif[10] ?? 0) & 0x87).toBe(0x87);
});

test("dropping frames keeps the duration and fits the budget", async () => {
  const frames: Frame[] = Array.from({ length: 10 }, (_, i) => ({ rgba: solid(4, i, i, i), delayMs: 100 + i }));
  const total = (f: readonly Frame[]) => f.reduce((n, x) => n + x.delayMs, 0);
  for (const n of [1, 2, 3, 7, 9]) {
    const d = dropFrames(frames, n);
    expect(d.length).toBe(n);
    expect(total(d)).toBe(total(frames));
  }
  const all = await decodeGif(tree, { size: 64, fit: "contain", scaling: "nearest" });
  const small = encodeWithin(all, 64, 12_000);
  expect(small.gif.length).toBeLessThanOrEqual(12_000);
  expect(total(small.frames)).toBe(total(all));
});

test("bad files give a readable error; truncated ones keep their first frames", async () => {
  const o = { size: 64, fit: "contain", scaling: "auto" } as const;
  await expect(decodeGif(new TextEncoder().encode("not a gif at all"), o)).rejects.toThrow("not a GIF");
  // Cut in the middle: either some frames survive or the error is one we wrote.
  const cut = await decodeGif(tree.slice(0, tree.length >> 1), o).catch((e: unknown) => e);
  expect(Array.isArray(cut) ? cut.length > 0 : cut instanceof PictureError).toBe(true);
});
