import { SLOTS, type GiphyItem } from "@idm/core";
import { Directory, File, Paths } from "expo-file-system";
import { dropGif, keepLink } from "./giphy";
import { observable } from "./store";

/** Saved slideshows. Every change is kept at once, so there is nothing to save by hand. */
export interface Slide {
  id: string;
  name: string;
  /** File name in the slideshow folder, or null for a GIPHY GIF or the Christmas countdown. */
  file: string | null;
  /** GIPHY id. The GIF itself is fetched again: GIPHY doesn't allow stored copies. */
  giphy?: string;
}
export interface Show {
  id: string;
  name: string;
  slides: Slide[];
  seconds: number;
  fill: boolean;
  joined: boolean;
}
const EMPTY: Show = { id: "", name: "", slides: [], seconds: 10, fill: true, joined: false };
const dir = new Directory(Paths.document, "slideshow");
const index = new File(dir, "index.json");
/** Written after the index, in case the app is killed halfway through one of them. */
const spare = new File(dir, "index.bak.json");

let count = 0;
const newId = () => `${Date.now()}-${count++}`;

function load(): Show[] {
  for (const file of [index, spare]) {
    try {
      const saved = JSON.parse(file.textSync()) as { shows?: Show[] } & Partial<Show>;
      if (saved.shows) return saved.shows.filter((s) => s.slides.length);
      // Before 0.7.0 there was one slideshow without a name.
      if (saved.slides) return saved.slides.length ? [{ ...EMPTY, ...saved, id: newId(), name: "Slideshow 1" }] : [];
    } catch {
      // Try the other one.
    }
  }
  return [];
}
export const shows = observable<Show[]>(load());
/** The slideshow being edited. */
export const show = observable<Show>(EMPTY);
export const page = observable<"list" | "edit" | "search" | "draw">("list");

export const isCountdown = (s: Slide) => !s.file && !s.giphy;
export const slideUri = (s: Slide) => (s.file ? new File(dir, s.file).uri : null);

function keep(next: Show[]) {
  shows.set(next);
  try {
    if (!dir.exists) dir.create({ intermediates: true });
    for (const file of [index, spare]) {
      file.create({ overwrite: true });
      file.write(JSON.stringify({ shows: next }));
    }
  } catch {
    // It still works until the app closes.
  }
}

export function change(next: Partial<Show>) {
  show.update((s) => ({ ...s, ...next }));
  const now = show.get();
  keep(shows.get().map((s) => (s.id === now.id ? now : s)));
}

export function openShow(s: Show) {
  show.set(s);
  page.set("edit");
}

export function newShow() {
  const names = new Set(shows.get().map((s) => s.name));
  let n = 1;
  while (names.has(`Slideshow ${n}`)) n++;
  const s = { ...EMPTY, id: newId(), name: `Slideshow ${n}` };
  keep([s, ...shows.get()]);
  openShow(s);
}

/** Back to the list. A slideshow without pictures is not kept, and one without a name gets a name. */
export function closeShow() {
  if (page.get() === "list") return;
  page.set("list");
  const { id, slides, name } = show.get();
  if (!slides.length) keep(shows.get().filter((s) => s.id !== id));
  else if (!name.trim()) change({ name: "Slideshow" });
}

/** One step back inside the slideshow pages; false when already on the list. */
export function stepBack(): boolean {
  const at = page.get();
  if (at === "search" || at === "draw") page.set("edit");
  else closeShow();
  return at !== "list";
}

export function deleteShow(gone: Show) {
  page.set("list");
  keep(shows.get().filter((s) => s.id !== gone.id));
  gone.slides.forEach(forget);
}

function forget(slide: Slide) {
  if (slide.giphy) dropGif(slide.giphy);
  if (!slide.file) return;
  const f = new File(dir, slide.file);
  if (f.exists) f.delete();
}

export async function addFiles(picked: readonly { name: string; uri: string }[]) {
  if (!dir.exists) dir.create({ intermediates: true });
  const added: Slide[] = [];
  for (const { name, uri } of picked) {
    const id = newId();
    await new File(uri).copy(new File(dir, id));
    added.push({ id, name, file: id });
  }
  change({ slides: [...show.get().slides, ...added] });
}

export function addDrawing(name: string, gif: Uint8Array) {
  if (!dir.exists) dir.create({ intermediates: true });
  const id = newId();
  const file = new File(dir, id);
  file.create();
  file.write(gif);
  change({ slides: [...show.get().slides, { id, name, file: id }] });
}

/** Add a search result, or take it out again. */
export function toggleGif(item: GiphyItem) {
  const { slides } = show.get();
  const known = slides.find((s) => s.giphy === item.id);
  if (known) return remove(known);
  if (slides.length >= SLOTS) return;
  keepLink(item.id, item.gif);
  change({ slides: [...slides, { id: newId(), name: item.title, file: null, giphy: item.id }] });
}

export const addCountdown = () => change({ slides: [...show.get().slides, { id: newId(), name: "Christmas countdown", file: null }] });

export function remove(slide: Slide) {
  change({ slides: show.get().slides.filter((s) => s.id !== slide.id) });
  forget(slide);
}

export function moveUp(at: number) {
  const slides = [...show.get().slides];
  const [s] = slides.splice(at, 1);
  if (!s || at < 1) return;
  slides.splice(at - 1, 0, s);
  change({ slides });
}
