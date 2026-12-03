import { MAX_DRAWN_FRAMES, blankArt, dropFrames, encodeGif, packDrawing, unpackDrawing, type Drawing, type Frame } from "@idm/core";
import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";
import { observable } from "./store";

/** Saved drawings, one file each, with a second copy in case the app is killed while writing the first. */
const dir = new Directory(Paths.document, "drawings");
const copies = (id: string) => [new File(dir, id), new File(dir, `${id}.bak`)];

const UNDO_STEPS = 50;
interface Step {
  frames: Uint8Array[];
  at: number;
}
/** The drawing being edited. Frames are never changed in place, so an undo step is only a list of them. */
export interface Open extends Drawing {
  at: number;
  past: Step[];
  future: Step[];
}

export const drawings = observable<Drawing[]>([]);
export const drawing = observable<Open | null>(null);
export const drawPage = observable<"list" | "new" | "edit">("list");
/** Why the last change could not be written, if it couldn't. */
export const saveProblem = observable("");

let loaded = false;
/** Read when the drawings are first looked at, not when the app starts. */
export function loadDrawings() {
  if (loaded) return;
  loaded = true;
  if (!dir.exists) return;
  const ids = new Set(dir.list().map((f) => f.name.replace(/\.bak$/, "")));
  const found: Drawing[] = [];
  for (const id of ids) {
    for (const file of copies(id)) {
      const d = file.exists ? unpackDrawing(file.bytesSync()) : null;
      if (!d) continue;
      found.push(d);
      break;
    }
  }
  drawings.set(found.sort((a, b) => b.changed - a.changed));
}

let timer: ReturnType<typeof setTimeout> | null = null;
function write() {
  if (timer) clearTimeout(timer);
  timer = null;
  const d = drawing.get();
  if (!d) return;
  const { at: _at, past: _past, future: _future, ...kept } = d;
  drawings.update((all) => [kept, ...all.filter((x) => x.id !== d.id)]);
  try {
    if (!dir.exists) dir.create({ intermediates: true });
    const bytes = packDrawing(kept);
    for (const file of copies(d.id)) {
      file.create({ overwrite: true });
      file.write(bytes);
    }
    saveProblem.set("");
  } catch {
    saveProblem.set("This drawing could not be saved. The phone may be full.");
  }
}
AppState.addEventListener("change", (now) => {
  if (now !== "active" && timer) write();
});

function set(next: Partial<Open>) {
  drawing.update((d) => d && { ...d, ...next, changed: Date.now() });
  if (timer) clearTimeout(timer);
  timer = setTimeout(write, 300);
}

export const setName = (name: string) => set({ name });
export const setDelay = (delayMs: number) => set({ delayMs });
export const showFrame = (at: number) => drawing.update((d) => d && { ...d, at });

/** Change the frames, with an undo step. */
function commit(frames: Uint8Array[], at: number) {
  const d = drawing.get();
  if (d) set({ frames, at, past: [...d.past, { frames: d.frames, at: d.at }].slice(-UNDO_STEPS), future: [] });
}

export function keepStroke(art: Uint8Array) {
  const d = drawing.get();
  if (d)
    commit(
      d.frames.map((f, i) => (i === d.at ? art : f)),
      d.at,
    );
}

export function undo() {
  const d = drawing.get();
  const step = d?.past.at(-1);
  if (d && step) set({ ...step, past: d.past.slice(0, -1), future: [...d.future, { frames: d.frames, at: d.at }] });
}

export function redo() {
  const d = drawing.get();
  const step = d?.future.at(-1);
  if (d && step) set({ ...step, future: d.future.slice(0, -1), past: [...d.past, { frames: d.frames, at: d.at }] });
}

/** A copy of the current frame, after it: small changes are what make it move. */
export function addFrame() {
  const d = drawing.get();
  const now = d?.frames[d.at];
  if (d && now && d.frames.length < MAX_DRAWN_FRAMES) commit([...d.frames.slice(0, d.at + 1), now, ...d.frames.slice(d.at + 1)], d.at + 1);
}

export function deleteFrame() {
  const d = drawing.get();
  if (d && d.frames.length > 1)
    commit(
      d.frames.filter((_, i) => i !== d.at),
      Math.max(0, d.at - 1),
    );
}

export function openDrawing(d: Drawing) {
  drawing.set({ ...d, at: 0, past: [], future: [] });
  saveProblem.set("");
  drawPage.set("edit");
}

/** Start a drawing, empty or from a picture that is already the right size. */
export function newDrawing(size: number, picture?: readonly Frame[]) {
  const names = new Set(drawings.get().map((d) => d.name));
  let n = 1;
  while (names.has(`Drawing ${n}`)) n++;
  const kept = picture ? dropFrames(picture, Math.min(MAX_DRAWN_FRAMES, picture.length)) : [];
  const ms = kept.reduce((sum, f) => sum + f.delayMs, 0) / Math.max(1, kept.length);
  openDrawing({
    id: `${Date.now()}`,
    name: `Drawing ${n}`,
    size,
    delayMs: kept.length > 1 ? Math.max(30, Math.round(ms / 10) * 10) : 300,
    changed: Date.now(),
    frames: kept.length ? kept.map((f) => f.rgba) : [blankArt(size)],
  });
  if (picture) set({});
}

export function deleteDrawing(id: string) {
  if (timer) clearTimeout(timer);
  timer = null;
  drawing.set(null);
  drawPage.set("list");
  drawings.update((all) => all.filter((d) => d.id !== id));
  for (const file of copies(id)) if (file.exists) file.delete();
}

/** One step back inside the drawing pages; false when already on the list. */
export function stepBackDraw(): boolean {
  const at = drawPage.get();
  if (timer) write();
  const d = drawing.get();
  if (at === "edit" && d && !d.name.trim()) {
    set({ name: "Drawing" });
    write();
  }
  drawing.set(null);
  drawPage.set("list");
  return at !== "list";
}

export const asFrames = (d: Drawing): Frame[] => d.frames.map((rgba) => ({ rgba, delayMs: d.delayMs }));
export const asGif = (d: Drawing) => encodeGif(asFrames(d), d.size);
