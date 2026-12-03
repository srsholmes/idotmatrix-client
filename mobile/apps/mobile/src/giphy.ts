import { giphyProblem, giphyUrl, parseGiphy, type GiphyKind, type GiphyPage } from "@idm/core";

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
