import type { Frame, UploadResult } from "@idm/core";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { ensureConnected, upload } from "./ble";
import { observable } from "./store";

/** The one picture being sent, or how the last one ended. */
export interface Picture {
  name: string;
  gif: Uint8Array;
  frames: Frame[];
  size: number;
}
export type Failure = Extract<UploadResult, { ok: false }>["reason"];
export type Job =
  | { kind: "idle" }
  | { kind: "connecting"; picture: Picture }
  | { kind: "sending"; picture: Picture; part: number; secondsLeft: number | null }
  | { kind: "sent"; picture: Picture; confirmed: boolean }
  | { kind: "failed"; picture: Picture; reason: Failure };

export const job = observable<Job>({ kind: "idle" });
/** What this phone last sent. The display cannot say what it is showing. */
export const lastSent = observable<{ label: string; at: Date; frames?: Frame[]; size?: number } | null>(null);
/** Asks the app to open the Find screen. */
export const wantDisplay = observable(false);

export const noteMode = (label: string) => lastSent.set({ label, at: new Date() });

let cancelled = false;
export const cancel = () => {
  cancelled = true;
};

export async function sendPicture(picture: Picture): Promise<boolean> {
  const now = job.get().kind;
  if (now === "connecting" || now === "sending") return false;
  cancelled = false;
  job.set({ kind: "connecting", picture });
  if (!(await ensureConnected())) {
    job.set({ kind: "idle" });
    if (!cancelled) wantDisplay.set(true);
    return false;
  }
  if (cancelled) {
    job.set({ kind: "idle" });
    return false;
  }
  void activateKeepAwakeAsync("upload");
  const started = Date.now();
  job.set({ kind: "sending", picture, part: 0, secondsLeft: null });
  const r = await upload(
    picture.gif,
    (n, total) => job.set({ kind: "sending", picture, part: n / total, secondsLeft: Math.ceil(((Date.now() - started) / n / 1000) * (total - n)) }),
    () => cancelled,
  );
  void deactivateKeepAwake("upload");
  if (r.ok) {
    lastSent.set({ label: picture.name, at: new Date(), frames: picture.frames, size: picture.size });
    job.set({ kind: "sent", picture, confirmed: r.confirmed });
    return true;
  }
  job.set(r.reason === "cancelled" ? { kind: "idle" } : { kind: "failed", picture, reason: r.reason });
  return false;
}
