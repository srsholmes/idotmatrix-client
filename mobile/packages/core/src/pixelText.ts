import type { Rgb } from "./color.ts";

/** 3 x 5 pixel letters, from scripts/stream-christmas.py: five rows of three, 1 = lit. */
const FONT: Record<string, string> = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101111011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "!": "010010010000010",
  "'": "010010000000000",
  ":": "000010000010000",
  "-": "000000111000000",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "110001010100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001110",
};

export const black = (size: number) => {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  return rgba;
};

export function put(rgba: Uint8Array, size: number, x: number, y: number, c: Rgb) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  rgba.set([c.r, c.g, c.b], (y * size + x) * 4);
}

export const textWidth = (text: string, scale = 1) => (text.length * 4 - 1) * scale;

/** Centred on `centre` unless it is left out, then centred on the panel. */
export function drawText(rgba: Uint8Array, size: number, text: string, y: number, c: Rgb, scale = 1, centre = size / 2) {
  const x0 = Math.floor(centre - textWidth(text, scale) / 2);
  [...text.toUpperCase()].forEach((ch, i) => {
    const bits = FONT[ch] ?? "";
    for (let p = 0; p < bits.length; p++) {
      if (bits[p] !== "1") continue;
      for (let k = 0; k < scale * scale; k++)
        put(rgba, size, x0 + (i * 4 + (p % 3)) * scale + (k % scale), y + Math.floor(p / 3) * scale + Math.floor(k / scale), c);
    }
  });
}
