import type { Rgb } from "./color.ts";

/** Pixel art is square RGBA, fully opaque; black is an unlit LED. These functions change `art` in place. */

export const MAX_DRAWN_FRAMES = 24;

export function blankArt(size: number): Uint8Array {
  const art = new Uint8Array(size * size * 4);
  for (let i = 3; i < art.length; i += 4) art[i] = 255;
  return art;
}

export const isBlank = (art: Uint8Array) => art.every((v, i) => i % 4 === 3 || v === 0);

function dot(art: Uint8Array, size: number, x: number, y: number, c: Rgb) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  art[i] = c.r;
  art[i + 1] = c.g;
  art[i + 2] = c.b;
}

export function colourAt(art: Uint8Array, size: number, x: number, y: number): Rgb {
  const i = (y * size + x) * 4;
  return { r: art[i] ?? 0, g: art[i + 1] ?? 0, b: art[i + 2] ?? 0 };
}

/** A line without gaps, both ends included. `mirror` draws the other half too. */
export function drawLine(art: Uint8Array, size: number, from: Point, to: Point, c: Rgb, mirror = false) {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(from.x + ((to.x - from.x) * i) / steps);
    const y = Math.round(from.y + ((to.y - from.y) * i) / steps);
    dot(art, size, x, y, c);
    if (mirror) dot(art, size, size - 1 - x, y, c);
  }
}
export interface Point {
  x: number;
  y: number;
}

/** Recolour the touching pixels of one colour. */
export function fillArea(art: Uint8Array, size: number, at: Point, c: Rgb, mirror = false) {
  if (mirror) fillArea(art, size, { x: size - 1 - at.x, y: at.y }, c);
  const old = colourAt(art, size, at.x, at.y);
  if (old.r === c.r && old.g === c.g && old.b === c.b) return;
  const todo = [at];
  for (let p = todo.pop(); p; p = todo.pop()) {
    const { x, y } = p;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const now = colourAt(art, size, x, y);
    if (now.r !== old.r || now.g !== old.g || now.b !== old.b) continue;
    dot(art, size, x, y, c);
    todo.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
}

/** Hue 0 to 360, the rest 0 to 1. */
export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const part = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { r: part(5), g: part(3), b: part(1) };
}

export function rgbToHsv({ r, g, b }: Rgb): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max / 255 };
}

export interface Drawing {
  id: string;
  name: string;
  size: number;
  delayMs: number;
  /** When it was last changed, for sorting. */
  changed: number;
  frames: Uint8Array[];
}

/** One file per drawing: a line of JSON, then the pixels of every frame. */
export function packDrawing(d: Drawing): Uint8Array {
  const { frames, ...rest } = d;
  // Escaped, so every character is one byte.
  const head = encodeURIComponent(JSON.stringify({ ...rest, count: frames.length }));
  const each = d.size * d.size * 4;
  const out = new Uint8Array(head.length + 1 + frames.length * each);
  for (let i = 0; i < head.length; i++) out[i] = head.charCodeAt(i);
  out[head.length] = 10;
  frames.forEach((f, i) => out.set(f, head.length + 1 + i * each));
  return out;
}

/** Null for a file that is damaged or was cut short. */
export function unpackDrawing(bytes: Uint8Array): Drawing | null {
  try {
    const end = bytes.indexOf(10);
    const { count, ...rest } = JSON.parse(decodeURIComponent(String.fromCharCode(...bytes.subarray(0, end)))) as Omit<Drawing, "frames"> & { count: number };
    const each = rest.size * rest.size * 4;
    if (!(count > 0) || bytes.length !== end + 1 + count * each) return null;
    return { ...rest, frames: Array.from({ length: count }, (_, i) => bytes.slice(end + 1 + i * each, end + 1 + (i + 1) * each)) };
  } catch {
    return null;
  }
}
