import { clearSlots, type Frame, type UploadResult } from "@idm/core";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { ensureConnected, send, upload } from "./ble";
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
  | { kind: "sending"; picture: Picture; part: number; secondsLeft: number | null; step?: string }
  | { kind: "sent"; picture: Picture; confirmed: boolean }
  | { kind: "failed"; picture: Picture; reason: Failure; again: () => void };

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

/** Connect, or send the user to Find. Takes the job, so only one thing is sent at a time. */
async function begin(picture: Picture): Promise<boolean> {
  const now = job.get().kind;
  if (now === "connecting" || now === "sending") return false;
  cancelled = false;
  job.set({ kind: "connecting", picture });
  const connected = await ensureConnected();
  if (connected && !cancelled) return true;
  job.set({ kind: "idle" });
  if (!cancelled) wantDisplay.set(true);
  return false;
}

/** Send pictures one after another, with progress over all of them. */
async function run(pictures: readonly Picture[], place: (i: number) => { slot?: number; seconds?: number }, again: () => void): Promise<boolean> {
  void activateKeepAwakeAsync("upload");
  const all = pictures.reduce((n, p) => n + p.gif.length, 0);
  const started = Date.now();
  let before = 0;
  let confirmed = true;
  try {
    for (const [i, picture] of pictures.entries()) {
      const step = pictures.length > 1 ? `Picture ${i + 1} of ${pictures.length}` : undefined;
      job.set({ kind: "sending", picture, part: before / all, secondsLeft: null, step });
      const r = await upload(
        picture.gif,
        (n, total) => {
          const part = (before + (picture.gif.length * n) / total) / all;
          job.set({ kind: "sending", picture, part, secondsLeft: Math.ceil(((Date.now() - started) / 1000 / part) * (1 - part)), step });
        },
        () => cancelled,
        place(i),
      );
      if (!r.ok) {
        job.set(r.reason === "cancelled" ? { kind: "idle" } : { kind: "failed", picture, reason: r.reason, again });
        return false;
      }
      confirmed &&= r.confirmed;
      before += picture.gif.length;
    }
  } finally {
    void deactivateKeepAwake("upload");
  }
  const picture = pictures[0];
  if (picture) job.set({ kind: "sent", picture: pictures.length > 1 ? { ...picture, name: `Slideshow, ${pictures.length} pictures` } : picture, confirmed });
  return true;
}

const sent = (label: string, p: Picture) => lastSent.set({ label, at: new Date(), frames: p.frames, size: p.size });

export async function sendPicture(picture: Picture): Promise<boolean> {
  if (!(await begin(picture))) return false;
  const ok = await run(
    [picture],
    () => ({}),
    () => void sendPicture(picture),
  );
  if (ok) sent(picture.name, picture);
  return ok;
}

/** Fill the display's slots; it then cycles through them without the phone. */
export async function sendSlides(pictures: readonly Picture[], seconds: number): Promise<boolean> {
  const first = pictures[0];
  if (!first || !(await begin(first))) return false;
  const again = () => void sendSlides(pictures, seconds);
  if (!(await send(clearSlots()))) {
    job.set({ kind: "failed", picture: first, reason: "link", again });
    return false;
  }
  // The display answers within 100 ms; give it room before the first upload.
  await new Promise((r) => setTimeout(r, 500));
  const ok = await run(pictures, (slot) => ({ slot, seconds }), again);
  if (ok) sent(`Slideshow, ${pictures.length} pictures`, first);
  return ok;
}
