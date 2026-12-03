import type { Rgb } from "./color.ts";
import type { Frame } from "./gif.ts";
import { black, drawText, put } from "./pixelText.ts";

/** The scene from scripts/stream-christmas.py. Same picture, its own snowflakes (Python's random is not copied). */

const S = 64;
const LOOP = 64;
const DELAY_MS = 120;
const rgb = (r: number, g: number, b: number): Rgb => ({ r, g, b });
const SNOW = rgb(235, 240, 255);
const RED = rgb(235, 40, 50);
const GREEN = rgb(70, 220, 100);
const GOLD = rgb(255, 200, 60);
/** Darker on the snow, where bright green and gold vanish. */
const ON_SNOW = new Map([
  [RED, RED],
  [GREEN, rgb(0, 130, 45)],
  [GOLD, rgb(200, 110, 0)],
]);
const LIGHTS = [rgb(255, 40, 40), rgb(255, 190, 40), rgb(60, 140, 255), rgb(255, 80, 200), rgb(80, 255, 120)];
const TIERS = [
  [13, 24, 9],
  [21, 35, 14],
  [30, 50, 19],
] as const;

/** Whole days by the calendar, so a clock change cannot shift the number. */
export function daysToChristmas(today: Date): number {
  const day = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  let xmas = Date.UTC(today.getFullYear(), 11, 25);
  if (day > xmas) xmas = Date.UTC(today.getFullYear() + 1, 11, 25);
  return Math.round((xmas - day) / 86_400_000);
}

export function countdownText(today: Date): string {
  const days = daysToChristmas(today);
  return days === 0 ? "IT'S TODAY!" : `${days} DAY${days === 1 ? "" : "S"} TO GO!`;
}

export function christmasFrames(today: Date): Frame[] {
  let seed = 25;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const wave = (n: number, cycles: number, phase = 0) => Math.sin((Math.PI * 2 * cycles * n) / LOOP + phase);

  const base = black(S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(base, S, x, y, rgb(4, 6, 22));
  const ground = Array.from({ length: S }, (_, x) => Math.min(57, 57 + Math.round(1.2 * Math.sin(x / 7) + 0.8 * Math.sin(x / 3 + 1))));
  ground.forEach((top, x) => {
    for (let y = top; y < S; y++) put(base, S, x, y, SNOW);
  });
  for (const [top, bottom, half] of TIERS) {
    for (let y = top; y <= bottom; y++) {
      const w = Math.round((half * (y - top + 1)) / (bottom - top + 1));
      for (let x = 32 - w; x <= 32 + w; x++) put(base, S, x, y, x > 32 + w - 2 ? rgb(10, 70, 25) : rgb(20, 110, 40));
    }
  }
  for (let y = 51; y < 58; y++) for (let x = 30; x < 35; x++) put(base, S, x, y, rgb(90, 50, 20));
  const presents: [number, number, number, Rgb, Rgb][] = [
    [19, 7, 5, rgb(200, 30, 40), rgb(255, 210, 60)],
    [40, 6, 4, rgb(40, 90, 220), rgb(240, 240, 240)],
    [47, 5, 6, rgb(130, 40, 180), rgb(255, 210, 60)],
  ];
  for (const [x0, w, h, colour, ribbon] of presents) {
    for (let y = 58 - h; y < 58; y++) for (let x = x0; x < x0 + w; x++) put(base, S, x, y, x === x0 + (w >> 1) || y === 58 - h + (h >> 1) ? ribbon : colour);
  }

  const lights: { x: number; y: number; colour: Rgb; phase: number; rate: number }[] = [];
  for (const [top, bottom, half] of TIERS) {
    for (const part of [0.45, 0.85]) {
      const y = Math.round(top + part * (bottom - top));
      const w = Math.round((half * (y - top + 1)) / (bottom - top + 1));
      for (let x = 33 - w; x < 32 + w; x += 4) {
        lights.push({
          x,
          y: y + ((x >> 2) % 2),
          colour: LIGHTS[Math.floor(random() * LIGHTS.length)] ?? GOLD,
          phase: random() * Math.PI * 2,
          rate: 2 + Math.floor(random() * 3),
        });
      }
    }
  }
  // 1 or 2 pixels a frame over 64 frames brings every flake back to its start, so the loop has no jump.
  const flakes = Array.from({ length: 28 }, () => ({
    x: Math.floor(random() * S),
    y: Math.floor(random() * S),
    speed: random() < 0.67 ? 1 : 2,
    phase: random() * Math.PI * 2,
  }));
  const message = countdownText(today);
  const colours = daysToChristmas(today) === 0 ? [GOLD, RED, GOLD, GREEN] : [RED, GREEN];

  return Array.from({ length: LOOP }, (_, n) => {
    const f = base.slice();
    for (const l of lights) if (wave(n, l.rate, l.phase) > -0.2) put(f, S, l.x, l.y, l.colour);
    const glow = (wave(n, 4) + 1) / 2;
    const star = rgb(255, Math.floor(180 + 75 * glow), Math.floor(200 * glow));
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const)
      put(f, S, 32 + dx, 11 + dy, star);
    if (glow > 0.6)
      for (const [dx, dy] of [
        [2, 0],
        [-2, 0],
        [0, -2],
      ] as const)
        put(f, S, 32 + dx, 11 + dy, rgb(255, 230, 120));
    for (const k of flakes) {
      const x = (Math.round(k.x + wave(n, 2, k.phase) * 1.2) + S) % S;
      const y = (k.y + k.speed * n) % S;
      if (y >= 7 && y < (ground[x] ?? 57)) put(f, S, x, y, SNOW);
    }
    const colour = colours[Math.floor(n / 8) % colours.length] ?? RED;
    drawText(f, S, "MERRY CHRISTMAS!", 1, colour);
    drawText(f, S, message, 58, ON_SNOW.get(colour) ?? RED);
    return { rgba: f, delayMs: DELAY_MS };
  });
}
