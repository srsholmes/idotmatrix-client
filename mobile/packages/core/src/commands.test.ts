import { describe, expect, test } from "bun:test";
import * as c from "./commands.ts";
import { base64ToBytes, bytesToBase64, crc32 } from "./bytes.ts";
import { parseHex, toHex } from "./color.ts";

const bytes = (u: Uint8Array) => [...u];
const red = { r: 255, g: 0, b: 0 };

// Expected values are the vectors from rust-cli/src/protocol/commands/*.rs.
describe("commands match the Rust client", () => {
  test("screen", () => {
    expect(bytes(c.freezeScreen())).toEqual([4, 0, 3, 0]);
    expect(bytes(c.setScreen(true))).toEqual([5, 0, 7, 1, 1]);
    expect(bytes(c.setScreen(false))).toEqual([5, 0, 7, 1, 0]);
    expect(bytes(c.flipScreen(true))).toEqual([5, 0, 6, 128, 1]);
    expect(bytes(c.setBrightness(50))).toEqual([5, 0, 4, 128, 50]);
    expect(bytes(c.setBrightness(0))).toEqual([5, 0, 4, 128, 5]);
    expect(bytes(c.setBrightness(200))).toEqual([5, 0, 4, 128, 100]);
    expect(bytes(c.setSpeed(5))).toEqual([5, 0, 3, 1, 5]);
    expect(c.resetDevice().map(bytes)).toEqual([
      [4, 0, 3, 128],
      [5, 0, 4, 128, 0x50],
    ]);
  });
  test("time: Sunday is 7, Monday is 1", () => {
    expect(bytes(c.setTime(new Date(2026, 10, 29, 23, 5, 9)))).toEqual([11, 0, 1, 128, 26, 11, 29, 7, 23, 5, 9]);
    expect(bytes(c.setTime(new Date(2026, 10, 30, 0, 0, 0)))).toEqual([11, 0, 1, 128, 26, 11, 30, 1, 0, 0, 0]);
  });
  test("password", () => {
    expect(bytes(c.setPassword(123456))).toEqual([8, 0, 4, 2, 1, 12, 34, 56]);
    expect(bytes(c.setPassword(0))).toEqual([8, 0, 4, 2, 1, 0, 0, 0]);
  });
  test("colour and pixel", () => {
    expect(bytes(c.setFullscreenColor({ r: 255, g: 0, b: 128 }))).toEqual([7, 0, 2, 2, 255, 0, 128]);
    expect(bytes(c.setPixel(10, 20, { r: 0, g: 255, b: 0 }))).toEqual([10, 0, 5, 1, 0, 0, 255, 0, 10, 20]);
    expect(bytes(c.setDiyMode(1))).toEqual([5, 0, 4, 1, 1]);
  });
  test("clock", () => {
    expect(bytes(c.setTimeIndicator(true))).toEqual([5, 0, 7, 128, 1]);
    expect(bytes(c.setClock({ style: 0, color: { r: 255, g: 255, b: 255 }, showDate: true, hour24: true }))).toEqual([8, 0, 6, 1, 192, 255, 255, 255]);
    expect(bytes(c.setClock({ style: 3, color: red, showDate: false, hour24: false }))).toEqual([8, 0, 6, 1, 3, 255, 0, 0]);
  });
  test("timers and score", () => {
    expect(bytes(c.setCountdown("start", 5, 99))).toEqual([7, 0, 8, 128, 1, 5, 59]);
    expect(bytes(c.setCountdown("disable", 0, 0))).toEqual([7, 0, 8, 128, 0, 0, 0]);
    expect(bytes(c.setStopwatch("continue"))).toEqual([5, 0, 9, 128, 3]);
    expect(bytes(c.setScoreboard(10, 20))).toEqual([8, 0, 10, 128, 10, 0, 20, 0]);
    expect(bytes(c.setScoreboard(1500, 2000))).toEqual([8, 0, 10, 128, 0xe7, 3, 0xe7, 3]);
  });
  test("effect", () => {
    expect(bytes(c.setEffect(0, [red, { r: 0, g: 255, b: 0 }]))).toEqual([8, 0, 3, 2, 0, 90, 2, 255, 0, 0, 0, 255, 0]);
    expect(bytes(c.setEffect(1, [red]))).toEqual([8, 0, 3, 2, 1, 90, 2, 255, 0, 0, 255, 255, 255]);
  });
});

test("clear slots: length byte covers the packet", () => {
  const p = c.clearSlots();
  expect(p.length).toBe(17);
  expect(bytes(p).slice(0, 6)).toEqual([17, 0, 2, 1, 12, 0]);
});

test("crc32 check value", () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
});

test("base64 round trip matches Buffer at every remainder", () => {
  for (const n of [0, 1, 2, 3, 4, 255, 509]) {
    const data = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 0xff);
    expect(bytesToBase64(data)).toBe(Buffer.from(data).toString("base64"));
    expect(bytes(base64ToBytes(bytesToBase64(data)))).toEqual(bytes(data));
  }
});

test("hex colours", () => {
  expect(parseHex("#ff0080")).toEqual({ r: 255, g: 0, b: 128 });
  expect(parseHex("red")).toBeNull();
  expect(toHex({ r: 1, g: 2, b: 255 })).toBe("#0102ff");
});
