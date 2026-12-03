import { Directory, File, Paths } from "expo-file-system";
import { observable } from "./store";

/** The user's own pictures after a successful send: a copy of the original plus what was sent, for the thumbnail. */
export interface Recent {
  id: string;
  name: string;
  source: string;
  thumb: string;
}
const KEEP = 12;
const dir = new Directory(Paths.document, "recents");
const index = new File(dir, "index.json");
// Paths are stored by name: the app folder can move between installs on iOS.
const uri = (name: string) => new File(dir, name).uri;

function load(): Recent[] {
  try {
    return JSON.parse(index.textSync()) as Recent[];
  } catch {
    return [];
  }
}
export const recents = observable<Recent[]>(load());
export const sourceUri = (r: Recent) => uri(r.source);
export const thumbUri = (r: Recent) => uri(r.thumb);

export function remember(name: string, from: string, sent: Uint8Array) {
  try {
    if (!dir.exists) dir.create({ intermediates: true });
    const known = recents.get().find((r) => sourceUri(r) === from);
    const id = known?.id ?? String(Date.now());
    const entry: Recent = { id, name, source: `${id}.src`, thumb: `${id}-${Date.now()}.gif` };
    if (!known) new File(from).copySync(new File(dir, entry.source));
    const thumb = new File(dir, entry.thumb);
    thumb.create({ overwrite: true });
    thumb.write(sent);
    const all = [entry, ...recents.get().filter((r) => r.id !== id)];
    for (const old of all.slice(KEEP)) for (const f of [old.source, old.thumb]) if (new File(dir, f).exists) new File(dir, f).delete();
    if (known) new File(dir, known.thumb).delete();
    recents.set(all.slice(0, KEEP));
    index.create({ overwrite: true });
    index.write(JSON.stringify(recents.get()));
  } catch {
    // Recents are a convenience; the picture has already been sent.
  }
}
