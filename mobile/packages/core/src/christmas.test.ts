import { expect, test } from "bun:test";
import { UNCHANGED, adjustFrames } from "./adjust.ts";
import { christmasFrames, countdownText, daysToChristmas } from "./christmas.ts";
import { decodeGif, encodeWithin, resizeToSquare } from "./gif.ts";

test("countdown by calendar day", () => {
  expect(countdownText(new Date(2026, 11, 3, 23, 59))).toBe("22 DAYS TO GO!");
  expect(countdownText(new Date(2026, 11, 24))).toBe("1 DAY TO GO!");
  expect(countdownText(new Date(2026, 11, 25, 12))).toBe("IT'S TODAY!");
  expect(daysToChristmas(new Date(2026, 11, 26))).toBe(364);
});

test("christmas GIF keeps all 64 frames under 48 KB and survives a round trip", async () => {
  const { gif, frames } = encodeWithin(christmasFrames(new Date(2026, 11, 3)), 64, 48 * 1024);
  expect(frames.length).toBe(64);
  expect((await decodeGif(gif, { size: 64, fit: "contain", scaling: "nearest" })).length).toBe(64);
});

test("crop position and zoom pick the part that shows", () => {
  // 4 x 2: red left half, blue right half.
  const src = Uint8Array.from([0, 0, 1, 1, 0, 0, 1, 1].flatMap((v) => (v ? [0, 0, 255, 255] : [255, 0, 0, 255])));
  const at = (x: number) => [...resizeToSquare(src, 4, 2, 2, "cover", "nearest", { x, y: 0.5, zoom: 1 }).slice(0, 3)];
  expect(at(0)).toEqual([255, 0, 0]);
  expect(at(1)).toEqual([0, 0, 255]);
});

test("adjust leaves black unlit and unchanged settings alone", () => {
  const f = [{ rgba: Uint8Array.of(0, 0, 0, 255, 100, 50, 20, 255, 0, 0, 0, 255, 0, 0, 0, 255), delayMs: 100 }];
  expect(adjustFrames(f, 2, UNCHANGED)[0]).toBe(f[0] as (typeof f)[0]);
  const bright = adjustFrames(f, 2, { ...UNCHANGED, brightness: 50 })[0]?.rgba;
  expect([...(bright ?? [])].slice(0, 5)).toEqual([0, 0, 0, 255, 164]);
});
