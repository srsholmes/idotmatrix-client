import { giphyIdsUrl, giphyProblem, giphyUrl, parseGiphy, type GiphyKind, type GiphyPage } from "@idm/core";

const KEY = (process.env.EXPO_PUBLIC_GIPHY_API_KEY ?? "").trim();
/** Built without a key: the app has no GIF search. */
export const hasGiphy = KEY !== "";

async function get(url: string): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(url, { signal: stop.signal });
  } catch {
    throw new Error("GIPHY can't be reached. Check the internet connection.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(giphyProblem(res.status));
  return res;
}

export async function searchGiphy(kind: GiphyKind, query: string, offset: number): Promise<GiphyPage> {
  return parseGiphy(await (await get(giphyUrl(KEY, kind, query, offset))).json(), query);
}

/** Kept in memory only: GIPHY doesn't allow stored copies. */
export async function fetchGif(url: string): Promise<Uint8Array> {
  return new Uint8Array(await (await get(url)).arrayBuffer());
}

/** Slideshow GIFs in use, in memory only. */
const links = new Map<string, string>();
const loaded = new Map<string, Uint8Array>();
export const keepLink = (id: string, url: string) => links.set(id, url);
export function dropGif(id: string) {
  links.delete(id);
  loaded.delete(id);
}

/** A saved slideshow knows only ids. `all` is every id in it, so one call finds them all. */
export async function gifById(id: string, all: readonly string[]): Promise<Uint8Array> {
  const have = loaded.get(id);
  if (have) return have;
  if (!links.has(id)) {
    const missing = all.filter((x) => !links.has(x));
    const found = parseGiphy(await (await get(giphyIdsUrl(KEY, missing))).json(), "");
    for (const x of found.items) links.set(x.id, x.gif);
  }
  const url = links.get(id);
  if (!url) throw new Error("This GIF is no longer on GIPHY.");
  const bytes = await fetchGif(url);
  loaded.set(id, bytes);
  return bytes;
}
