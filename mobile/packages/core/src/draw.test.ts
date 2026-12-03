import { expect, test } from "bun:test";
import { blankArt, colourAt, drawLine, fillArea, hsvToRgb, isBlank, packDrawing, rgbToHsv, unpackDrawing } from "./draw.ts";

const red = { r: 255, g: 0, b: 0 };
const blue = { r: 0, g: 0, b: 255 };
const lit = (art: Uint8Array) => art.filter((v, i) => i % 4 !== 3 && v > 0).length;

test("a fast stroke has no gaps and stays inside the picture", () => {
  const art = blankArt(16);
  drawLine(art, 16, { x: 0, y: 0 }, { x: 20, y: 10 }, red);
  for (let x = 0; x < 16; x++) expect(colourAt(art, 16, x, Math.round(x / 2))).toEqual(red);
  expect(lit(art)).toBe(16);
});

test("mirror draws both halves", () => {
  const art = blankArt(16);
  drawLine(art, 16, { x: 2, y: 5 }, { x: 2, y: 5 }, red, true);
  expect(colourAt(art, 16, 13, 5)).toEqual(red);
  expect(lit(art)).toBe(2);
});

test("fill stops at other colours and at the edge", () => {
  const art = blankArt(16);
  drawLine(art, 16, { x: 8, y: 0 }, { x: 8, y: 15 }, red);
  fillArea(art, 16, { x: 0, y: 0 }, blue);
  expect(colourAt(art, 16, 7, 15)).toEqual(blue);
  expect(colourAt(art, 16, 8, 3)).toEqual(red);
  expect(colourAt(art, 16, 9, 0)).toEqual({ r: 0, g: 0, b: 0 });
  fillArea(art, 16, { x: 0, y: 0 }, blue); // Same colour again: ends at once.
});

test("mirrored fill colours both sides", () => {
  const art = blankArt(16);
  drawLine(art, 16, { x: 7, y: 0 }, { x: 7, y: 15 }, red, true);
  fillArea(art, 16, { x: 0, y: 0 }, blue, true);
  expect(colourAt(art, 16, 15, 15)).toEqual(blue);
  expect(colourAt(art, 16, 7, 7)).toEqual(red);
});

test("a blank picture is opaque and knows it is blank", () => {
  const art = blankArt(16);
  expect(art[3]).toBe(255);
  expect(isBlank(art)).toBe(true);
  drawLine(art, 16, { x: 1, y: 1 }, { x: 1, y: 1 }, blue);
  expect(isBlank(art)).toBe(false);
});

test("own colours survive the trip through the sliders", () => {
  for (const c of [red, blue, { r: 200, g: 90, b: 40 }, { r: 12, g: 130, b: 66 }, { r: 255, g: 255, b: 255 }]) {
    const { h, s, v } = rgbToHsv(c);
    expect(hsvToRgb(h, s, v)).toEqual(c);
  }
});

test("a saved drawing comes back the same; a cut-off file is refused", () => {
  const second = blankArt(16);
  drawLine(second, 16, { x: 0, y: 0 }, { x: 15, y: 15 }, red);
  const d = { id: "a", name: "Róisín's robin 🐦\n", size: 16, delayMs: 300, changed: 5, frames: [blankArt(16), second] };
  const bytes = packDrawing(d);
  expect(unpackDrawing(bytes)).toEqual(d);
  expect(unpackDrawing(bytes.subarray(0, bytes.length - 1))).toBeNull();
  expect(unpackDrawing(new Uint8Array(0))).toBeNull();
});
