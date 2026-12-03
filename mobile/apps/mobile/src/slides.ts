import { SLOTS, type GiphyItem } from "@idm/core";
import { Directory, File, Paths } from "expo-file-system";
import { dropGif, keepLink } from "./giphy";
import { observable } from "./store";

/** The slideshow being put together, kept between launches so it can be sent again after a power cut. */
export interface Slide {
  id: string;
  name: string;
  /** File name in the slideshow folder, or null for a GIPHY GIF or the Christmas countdown. */
  file: string | null;
  /** GIPHY id. The GIF itself is fetched again: GIPHY doesn't allow stored copies. */
  giphy?: string;
}
export interface Show {
  slides: Slide[];
  seconds: number;
  fill: boolean;
  joined: boolean;
}
const EMPTY: Show = { slides: [], seconds: 10, fill: true, joined: false };
const dir = new Directory(Paths.document, "slideshow");
const index = new File(dir, "index.json");

function load(): Show {
  try {
    return { ...EMPTY, ...(JSON.parse(index.textSync()) as Partial<Show>) };
  } catch {
    return EMPTY;
  }
}
export const show = observable<Show>(load());
export const isCountdown = (s: Slide) => !s.file && !s.giphy;
export const slideUri = (s: Slide) => (s.file ? new File(dir, s.file).uri : null);

export function change(next: Partial<Show>) {
  show.update((s) => ({ ...s, ...next }));
  try {
    if (!dir.exists) dir.create({ intermediates: true });
    index.create({ overwrite: true });
    index.write(JSON.stringify(show.get()));
  } catch {
    // It still works until the app closes.
  }
}

let count = 0;
const newId = () => `${Date.now()}-${count++}`;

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
  if (slide.giphy) dropGif(slide.giphy);
  if (!slide.file) return;
  const f = new File(dir, slide.file);
  if (f.exists) f.delete();
}

export function moveUp(at: number) {
  const slides = [...show.get().slides];
  const [s] = slides.splice(at, 1);
  if (!s || at < 1) return;
  slides.splice(at - 1, 0, s);
  change({ slides });
}
