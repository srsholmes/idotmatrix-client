import type { Frame } from "./gif.ts";

/** All -100 to 100, 0 = unchanged. */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  dither: boolean;
}
export const UNCHANGED: Adjust = { brightness: 0, contrast: 0, saturation: 0, dither: false };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const DITHER = 24;

export function adjustFrames(frames: readonly Frame[], size: number, a: Adjust): Frame[] {
  if (!a.brightness && !a.contrast && !a.saturation && !a.dither) return [...frames];
  const contrast = 1 + a.contrast / 100;
  const shift = a.brightness * 1.28;
  const saturation = 1 + a.saturation / 100;
  return frames.map((f) => {
    const out = new Uint8ClampedArray(f.rgba.length);
    for (let i = 0; i < out.length; i += 4) {
      const r = f.rgba[i] ?? 0;
      const g = f.rgba[i + 1] ?? 0;
      const b = f.rgba[i + 2] ?? 0;
      out[i + 3] = 255;
      // Black stays black: an unlit LED is the background, not a dark grey.
      if (r + g + b === 0) continue;
      const grey = 0.299 * r + 0.587 * g + 0.114 * b;
      const p = i / 4;
      const noise = a.dither ? (((BAYER[(Math.floor(p / size) % 4) * 4 + ((p % size) % 4)] ?? 0) + 0.5) / 16 - 0.5) * DITHER : 0;
      const one = (v: number) => (grey + (v - grey) * saturation - 128) * contrast + 128 + shift + noise;
      out[i] = one(r);
      out[i + 1] = one(g);
      out[i + 2] = one(b);
    }
    return { rgba: new Uint8Array(out.buffer), delayMs: f.delayMs };
  });
}
