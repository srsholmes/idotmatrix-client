import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { GifReader } from "omggif";

/** A picture at display size: RGBA, row by row, fully opaque. */
export interface Frame {
  rgba: Uint8Array;
  delayMs: number;
}
export type Fit = "contain" | "cover";
export type Scaling = "auto" | "smooth" | "nearest";

/** Which part of a cover-fitted picture shows: x and y from 0 (left/top) to 1 (right/bottom), zoom from 1. */
export interface Crop {
  x: number;
  y: number;
  zoom: number;
}
export const CENTRE: Crop = { x: 0.5, y: 0.5, zoom: 1 };

export const LIMITS = { bytes: 10 * 1024 * 1024, pixels: 1_000_000, frames: 300 };

export class PictureError extends Error {}

/** Resize RGBA into an opaque size x size square on black. Transparency is composited over black. */
export function resizeToSquare(src: Uint8Array, w: number, h: number, size: number, fit: Fit, scaling: Scaling, crop: Crop = CENTRE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const scale = fit === "contain" ? Math.min(size / w, size / h) : Math.max(size / w, size / h) * Math.max(1, crop.zoom);
  const dw = Math.max(1, Math.round(w * scale));
  const dh = Math.max(1, Math.round(h * scale));
  const at = fit === "contain" ? CENTRE : crop;
  const ox = Math.floor((size - dw) * at.x);
  const oy = Math.floor((size - dh) * at.y);
  // Averaging only means something when shrinking; enlarged art stays crisp.
  const smooth = scaling !== "nearest" && scale < 1;
  for (let y = Math.max(0, oy); y < Math.min(size, oy + dh); y++) {
    const y0 = ((y - oy) * h) / dh;
    const y1 = ((y - oy + 1) * h) / dh;
    for (let x = Math.max(0, ox); x < Math.min(size, ox + dw); x++) {
      const x0 = ((x - ox) * w) / dw;
      const x1 = ((x - ox + 1) * w) / dw;
      const o = (y * size + x) * 4;
      if (!smooth) {
        const s = (Math.min(h - 1, Math.floor((y0 + y1) / 2)) * w + Math.min(w - 1, Math.floor((x0 + x1) / 2))) * 4;
        const a = (src[s + 3] ?? 0) / 255;
        for (let c = 0; c < 3; c++) out[o + c] = Math.round((src[s + c] ?? 0) * a);
        continue;
      }
      // Area average. Squares approximate linear light, so small highlights don't go muddy.
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = Math.floor(y0); sy < Math.min(h, Math.ceil(y1)); sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        for (let sx = Math.floor(x0); sx < Math.min(w, Math.ceil(x1)); sx++) {
          const weight = wy * (Math.min(sx + 1, x1) - Math.max(sx, x0));
          const s = (sy * w + sx) * 4;
          const a = ((src[s + 3] ?? 0) / 255) * weight;
          r += (src[s] ?? 0) ** 2 * a;
          g += (src[s + 1] ?? 0) ** 2 * a;
          b += (src[s + 2] ?? 0) ** 2 * a;
          n += weight;
        }
      }
      out[o] = Math.round(Math.sqrt(r / n));
      out[o + 1] = Math.round(Math.sqrt(g / n));
      out[o + 2] = Math.round(Math.sqrt(b / n));
    }
  }
  return out;
}

export interface DecodeOptions {
  size: number;
  fit: Fit;
  scaling: Scaling;
  crop?: Crop;
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
}

/** Decode a GIF straight to display-size frames, one source frame in memory at a time, yielding so the UI stays alive. */
export async function decodeGif(bytes: Uint8Array, o: DecodeOptions): Promise<Frame[]> {
  if (bytes.length > LIMITS.bytes) throw new PictureError("This GIF is over 10 MB. Pick a smaller one.");
  let reader: GifReader;
  try {
    reader = new GifReader(bytes);
  } catch {
    throw new PictureError("This file is not a GIF the app can read.");
  }
  const { width, height } = reader;
  if (width * height > LIMITS.pixels) throw new PictureError("This GIF is too large. Pick one under about 1000 x 1000.");
  const total = Math.min(reader.numFrames(), LIMITS.frames);
  const canvas = new Uint8Array(width * height * 4);
  const frames: Frame[] = [];
  let lastYield = Date.now();
  for (let i = 0; i < total; i++) {
    if (o.isCancelled?.()) throw new PictureError("Cancelled");
    const info = reader.frameInfo(i);
    const before = info.disposal === 3 ? canvas.slice() : null;
    try {
      reader.decodeAndBlitFrameRGBA(i, canvas);
    } catch {
      if (frames.length) break; // Truncated file: keep what was readable.
      throw new PictureError("This GIF is damaged.");
    }
    // Browsers treat 0 and 1 hundredths as 100 ms; people expect the same here.
    frames.push({ rgba: resizeToSquare(canvas, width, height, o.size, o.fit, o.scaling, o.crop), delayMs: info.delay <= 1 ? 100 : info.delay * 10 });
    if (before) canvas.set(before);
    else if (info.disposal === 2) {
      for (let y = info.y; y < info.y + info.height; y++) canvas.fill(0, (y * width + info.x) * 4, (y * width + info.x + info.width) * 4);
    }
    if (Date.now() - lastYield > 8) {
      o.onProgress?.(i + 1, total);
      await new Promise((r) => setTimeout(r, 0));
      lastYield = Date.now();
    }
  }
  if (!frames.length) throw new PictureError("This GIF has no pictures in it.");
  return frames;
}

/** Full opaque frames sharing one 256-colour global table: the device ignores local tables. */
export function encodeGif(frames: readonly Frame[], size: number): Uint8Array {
  // Sample evenly, so a long GIF doesn't slow the palette down.
  const step = Math.max(1, Math.ceil(frames.length / 24));
  const picked = frames.filter((_, i) => i % step === 0);
  const pixels = new Uint8Array(picked.length * size * size * 4);
  picked.forEach((f, i) => pixels.set(f.rgba, i * size * size * 4));
  const palette = quantize(pixels, 256);
  while (palette.length < 256) palette.push([0, 0, 0]);
  const gif = GIFEncoder();
  frames.forEach((f, i) => gif.writeFrame(applyPalette(f.rgba, palette), size, size, { palette: i === 0 ? palette : undefined, delay: f.delayMs, repeat: 0 }));
  gif.finish();
  return gif.bytes();
}

/** Encode under a byte budget by dropping frames evenly; the total duration stays the same. */
export function encodeWithin(frames: readonly Frame[], size: number, maxBytes: number): { gif: Uint8Array; frames: Frame[] } {
  let kept = [...frames];
  for (;;) {
    const gif = encodeGif(kept, size);
    if (gif.length <= maxBytes || kept.length <= 2) return { gif, frames: kept };
    kept = dropFrames(kept, Math.max(2, Math.min(kept.length - 1, Math.floor((kept.length * maxBytes) / gif.length))));
  }
}

export function dropFrames(frames: readonly Frame[], count: number): Frame[] {
  const out: Frame[] = [];
  frames.forEach((f, i) => {
    const slot = Math.floor((i * count) / frames.length);
    const last = out[slot];
    if (last) out[slot] = { rgba: last.rgba, delayMs: last.delayMs + f.delayMs };
    else out[slot] = { ...f };
  });
  return out;
}
