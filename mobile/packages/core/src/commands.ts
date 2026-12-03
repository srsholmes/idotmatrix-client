import type { Rgb } from "./color.ts";

/**
 * Command packets, ported byte for byte from rust-cli/src/protocol/commands.
 * Pure functions, no I/O. Every packet here has the Rust test vector beside it.
 */

export const SERVICE_UUID = "000000fa-0000-1000-8000-00805f9b34fb";
export const WRITE_UUID = "0000fa02-0000-1000-8000-00805f9b34fb";
export const NOTIFY_UUID = "0000fa03-0000-1000-8000-00805f9b34fb";
export const DEVICE_NAME_PREFIX = "IDM-";

const packet = (...bytes: number[]) => Uint8Array.from(bytes);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));
const flag = (on: boolean) => (on ? 1 : 0);

/** A toggle: the device does not say which state it is in. */
export const freezeScreen = () => packet(4, 0, 3, 0);
export const setScreen = (on: boolean) => packet(5, 0, 7, 1, flag(on));
export const flipScreen = (on: boolean) => packet(5, 0, 6, 128, flag(on));
export const setBrightness = (percent: number) => packet(5, 0, 4, 128, clamp(percent, 5, 100));
export const setSpeed = (speed: number) => packet(5, 0, 3, 1, clamp(speed, 0, 255));

export function setTime(now: Date): Uint8Array {
  // Device weekday: 1 = Monday .. 7 = Sunday. JS: 0 = Sunday.
  return packet(
    11,
    0,
    1,
    128,
    now.getFullYear() % 100,
    now.getMonth() + 1,
    now.getDate(),
    now.getDay() || 7,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );
}

export function setPassword(password: number): Uint8Array {
  const p = clamp(password, 0, 999999);
  return packet(8, 0, 4, 2, 1, Math.floor(p / 10000), Math.floor(p / 100) % 100, p % 100);
}

export const resetDevice = () => [packet(4, 0, 3, 128), packet(5, 0, 4, 128, 80)];

/** Empties the device's 12 saved slots. From third-party protocol notes, not in the Rust client. */
export const clearSlots = () => packet(17, 0, 2, 1, 12, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);

export const setFullscreenColor = ({ r, g, b }: Rgb) => packet(7, 0, 2, 2, r, g, b);

/** 1 = blank canvas that accepts single pixels, 0 = leave it. */
export const setDiyMode = (mode: number) => packet(5, 0, 4, 1, mode);
export const setPixel = (x: number, y: number, { r, g, b }: Rgb) => packet(10, 0, 5, 1, 0, r, g, b, x, y);

export const setTimeIndicator = (on: boolean) => packet(5, 0, 7, 128, flag(on));

export interface ClockOptions {
  style: number;
  color: Rgb;
  showDate: boolean;
  hour24: boolean;
}

export function setClock({ style, color, showDate, hour24 }: ClockOptions): Uint8Array {
  return packet(8, 0, 6, 1, (style & 7) | (showDate ? 128 : 0) | (hour24 ? 64 : 0), color.r, color.g, color.b);
}

export const COUNTDOWN = { disable: 0, start: 1, pause: 2, restart: 3 } as const;
export const setCountdown = (action: keyof typeof COUNTDOWN, minutes: number, seconds: number) =>
  packet(7, 0, 8, 128, COUNTDOWN[action], clamp(minutes, 0, 255), clamp(seconds, 0, 59));

export const STOPWATCH = { reset: 0, start: 1, pause: 2, continue: 3 } as const;
export const setStopwatch = (action: keyof typeof STOPWATCH) => packet(5, 0, 9, 128, STOPWATCH[action]);

export function setScoreboard(left: number, right: number): Uint8Array {
  const a = clamp(left, 0, 999);
  const b = clamp(right, 0, 999);
  return packet(8, 0, 10, 128, a & 0xff, a >> 8, b & 0xff, b >> 8);
}

/** 2 to 7 colours; missing ones are white. The first byte is 6 + count (not the packet length), as in the Rust and Python clients. */
export function setEffect(style: number, colors: readonly Rgb[]): Uint8Array {
  const count = clamp(colors.length, 2, 7);
  const rgb = Array.from({ length: count }, (_, i) => colors[i] ?? { r: 255, g: 255, b: 255 });
  return packet(6 + count, 0, 3, 2, style, 90, count, ...rgb.flatMap((c) => [c.r, c.g, c.b]));
}
