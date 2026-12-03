import { dropFrames, encodeGif, type Frame } from "./gif.ts";

const duration = (frames: readonly Frame[]) => frames.reduce((ms, f) => ms + f.delayMs, 0);

/**
 * All slides in one looping GIF, for displays that won't cycle by themselves.
 * Stills are held for `seconds`; animations repeat until the time is up.
 * Over the budget, only animations lose frames, so no slide disappears.
 */
export function joinSlides(slides: readonly (readonly Frame[])[], size: number, seconds: number, maxBytes: number): { gif: Uint8Array; frames: Frame[] } {
  let most = 120;
  for (;;) {
    const frames = slides.flatMap((slide): Frame[] => {
      const first = slide[0];
      if (!first) return [];
      const kept = slide.length > most ? dropFrames(slide, most) : slide;
      if (kept.length === 1) return [{ rgba: first.rgba, delayMs: seconds * 1000 }];
      const times = Math.max(1, Math.min(Math.floor(most / kept.length), Math.round((seconds * 1000) / duration(kept))));
      const played = Array.from({ length: times }, () => kept).flat();
      // Too long to repeat in full: hold the last picture for the rest.
      const short = seconds * 1000 - duration(played);
      const last = played[played.length - 1];
      return short > 0 && last ? [...played.slice(0, -1), { rgba: last.rgba, delayMs: last.delayMs + short }] : played;
    });
    const gif = encodeGif(frames, size);
    if (gif.length <= maxBytes || most === 1) return { gif, frames };
    most = Math.max(1, Math.min(most - 1, Math.floor((most * maxBytes) / gif.length)));
  }
}
