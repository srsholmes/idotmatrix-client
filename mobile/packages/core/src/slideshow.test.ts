import { expect, test } from "bun:test";
import type { Frame } from "./gif.ts";
import { joinSlides } from "./slideshow.ts";

const noise = (seed: number, delayMs: number): Frame => ({
  rgba: Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * seed * 7919) & 0xff)),
  delayMs,
});
const total = (f: Frame[]) => f.reduce((ms, x) => ms + x.delayMs, 0);

test("stills are held and short animations repeat for the chosen time", () => {
  const still = [noise(1, 100)];
  const anim = Array.from({ length: 10 }, (_, i) => noise(i + 2, 100));
  const { frames } = joinSlides([still, anim], 32, 5, 10_000_000);
  expect(frames.length).toBe(51);
  expect(frames[0]?.delayMs).toBe(5000);
  expect(total(frames)).toBe(10_000);
});

test("over budget, every slide still appears and keeps its time", () => {
  const stills = [noise(1, 100), noise(3, 100), noise(5, 100)];
  const anim = Array.from({ length: 60 }, (_, i) => noise(i + 9, 100));
  const { gif, frames } = joinSlides([...stills.map((f) => [f]), anim], 32, 10, 20_000);
  expect(gif.length).toBeLessThanOrEqual(20_000);
  for (const s of stills) expect(frames.filter((f) => f.rgba === s.rgba).length).toBe(1);
  expect(total(frames)).toBe(40_000);
});
