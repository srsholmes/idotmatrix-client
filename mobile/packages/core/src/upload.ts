import { crc32 } from "./bytes.ts";

export const CHUNK_SIZE = 4096;
const HEADER_SIZE = 16;

/** Header byte 15: 13 shows the picture now; 0 to 11 are slots the device is reported to keep and cycle through. */
export const SHOW_NOW = 13;
export const SLOTS = 12;

/** GIF bytes as the device wants them: 4096-byte chunks, each behind a 16-byte header. Port of commands/gif.rs. */
export function gifPayloads(gif: Uint8Array, slot = SHOW_NOW, seconds = 5): Uint8Array[] {
  const crc = crc32(gif);
  const out: Uint8Array[] = [];
  for (let at = 0; at < gif.length; at += CHUNK_SIZE) {
    const chunk = gif.subarray(at, at + CHUNK_SIZE);
    const p = new Uint8Array(HEADER_SIZE + chunk.length);
    const view = new DataView(p.buffer);
    view.setUint16(0, p.length, true);
    p[2] = 1;
    p[4] = at > 0 ? 2 : 0;
    view.setUint32(5, gif.length, true);
    view.setUint32(9, crc, true);
    // Seconds on screen when cycling (little endian), then the slot.
    p.set([seconds & 0xff, seconds >> 8, slot], 13);
    p.set(chunk, HEADER_SIZE);
    out.push(p);
  }
  return out;
}

/** Bytes that fit in one BLE write. 20 is what every link allows before MTU negotiation. */
export const writeSize = (mtu: number | null) => Math.max(20, Math.min(509, (mtu ?? 23) - 3));

export function splitWrites(data: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at < data.length; at += size) out.push(data.subarray(at, at + size));
  return out;
}

export type GifAck = "next" | "done" | "refused" | "noSpace";

/** `05 00 01 00 <status>` on fa03. Anything else is not about a GIF upload. */
export function parseGifAck(b: Uint8Array): GifAck | null {
  if (b.length !== 5 || b[0] !== 5 || b[1] !== 0 || b[2] !== 1 || b[3] !== 0) return null;
  const status: Record<number, GifAck> = { 0: "refused", 1: "next", 2: "noSpace", 3: "done" };
  return status[b[4] ?? -1] ?? null;
}

export type UploadResult = { ok: true; confirmed: boolean } | { ok: false; reason: "refused" | "noSpace" | "timeout" | "link" | "cancelled"; detail?: string };

export interface UploadLink {
  /** Resolves when the device has taken every byte; rejects on any write error or a lost link. */
  write(payload: Uint8Array): Promise<void>;
  /** Raw fa03 notifications. Returns an unsubscribe. */
  onNotify(listener: (bytes: Uint8Array) => void): () => void;
  /** Called once if the link drops. Returns an unsubscribe. */
  onLost(listener: () => void): () => void;
}

export interface UploadOptions {
  /** See SHOW_NOW. */
  slot?: number;
  /** How long a slot stays on screen while the display cycles. */
  seconds?: number;
  /** Whether this connection has ever sent an ack: then silence means failure, not an old firmware. */
  acksSeen?: boolean;
  onAckSeen?: () => void;
  onProgress?: (sent: number, total: number, timed: boolean) => void;
  isCancelled?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  ackTimeoutMs?: number;
}

type Event = GifAck | "lost" | "timeout";

/** The upload state machine in docs/mobile/PLAN.md. */
export async function uploadGif(link: UploadLink, gif: Uint8Array, options: UploadOptions = {}): Promise<UploadResult> {
  const sleep = options.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const ackTimeout = options.ackTimeoutMs ?? 5000;
  const payloads = gifPayloads(gif, options.slot, options.seconds);
  let acksSeen = options.acksSeen ?? false;
  let lost = false;
  let queue: GifAck[] = [];
  let wake: (() => void) | null = null;

  const offNotify = link.onNotify((bytes) => {
    const ack = parseGifAck(bytes);
    if (!ack) return;
    if (!acksSeen) options.onAckSeen?.();
    acksSeen = true;
    queue.push(ack);
    wake?.();
  });
  const offLost = link.onLost(() => {
    lost = true;
    wake?.();
  });

  const next = async (ms: number): Promise<Event> => {
    let expired = false;
    void sleep(ms).then(() => {
      expired = true;
      wake?.();
    });
    for (;;) {
      const ack = queue.shift();
      if (ack) return ack;
      if (lost) return "lost";
      if (expired) return "timeout";
      await new Promise<void>((r) => (wake = r));
      wake = null;
    }
  };

  const attempt = async (): Promise<UploadResult> => {
    let timed = false;
    queue = [];
    for (let i = 0; i < payloads.length; i++) {
      const payload = payloads[i];
      if (!payload) break;
      if (options.isCancelled?.()) return { ok: false, reason: "cancelled" };
      const last = i === payloads.length - 1;
      try {
        await link.write(payload);
      } catch (e) {
        return { ok: false, reason: "link", detail: e instanceof Error ? e.message : String(e) };
      }
      options.onProgress?.(i + 1, payloads.length, timed);
      for (;;) {
        const event = await next(timed ? 1000 : ackTimeout);
        if (event === "done") return { ok: true, confirmed: true };
        if (event === "refused" || event === "noSpace") return { ok: false, reason: event };
        if (event === "lost") return { ok: false, reason: "link" };
        if (event === "next") {
          // After the last chunk, or in timed mode, "next" is not the end of the wait.
          if (last || timed) continue;
          break;
        }
        if (!timed && acksSeen) return { ok: false, reason: "timeout" };
        timed = true;
        break;
      }
    }
    return { ok: true, confirmed: false };
  };

  try {
    const first = await attempt();
    if (first.ok || first.reason !== "refused") return first;
    await sleep(1000);
    if (options.isCancelled?.()) return { ok: false, reason: "cancelled" };
    return await attempt();
  } finally {
    offNotify();
    offLost();
  }
}
