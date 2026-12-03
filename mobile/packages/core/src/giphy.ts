/** GIPHY search. Their rules: call from the phone, keep their URLs and order as they come, store nothing. */
export type GiphyKind = "gifs" | "stickers";
export interface GiphyItem {
  id: string;
  title: string;
  /** Small moving preview for the grid. */
  preview: string;
  /** The GIF to put on the display: its short side is about 100 px, enough for 64 LEDs. */
  gif: string;
}
export interface GiphyPage {
  items: GiphyItem[];
  /** Where the next page starts, or null at the end. */
  next: number | null;
}
export const GIPHY_PAGE = 30;
/** GIPHY's longest search. */
export const GIPHY_QUERY = 50;

/** An empty search gives what is trending. Always rated G. */
export function giphyUrl(key: string, kind: GiphyKind, query: string, offset: number): string {
  const q = query.trim().slice(0, GIPHY_QUERY);
  const params = [`api_key=${encodeURIComponent(key)}`, `limit=${GIPHY_PAGE}`, `offset=${offset}`, "rating=g"];
  if (q) params.push(`q=${encodeURIComponent(q)}`);
  return `https://api.giphy.com/v1/${kind}/${q ? "search" : "trending"}?${params.join("&")}`;
}

/** Looks GIFs or stickers up again by id. */
export const giphyIdsUrl = (key: string, ids: readonly string[]) =>
  `https://api.giphy.com/v1/gifs?api_key=${encodeURIComponent(key)}&ids=${ids.map(encodeURIComponent).join(",")}`;

type Rendition = { url?: string; webp?: string; width?: string; height?: string } | undefined;

export function parseGiphy(json: unknown, query: string): GiphyPage {
  const { data, pagination } = (json ?? {}) as { data?: unknown; pagination?: { offset?: number; count?: number; total_count?: number } };
  if (!Array.isArray(data)) throw new Error("GIPHY sent an answer the app can't read.");
  const items: GiphyItem[] = [];
  for (const d of data as { id?: string; title?: string; images?: Record<string, Rendition> }[]) {
    const { original, fixed_width: wide, fixed_width_small: narrow, fixed_height: tall, fixed_height_small: low } = d.images ?? {};
    const portrait = Number(wide?.height) > Number(wide?.width);
    const gif = (portrait ? narrow?.url : low?.url) ?? wide?.url ?? tall?.url ?? original?.url;
    const preview = wide?.webp ?? wide?.url ?? gif;
    if (d.id && gif && preview) items.push({ id: d.id, title: d.title?.trim() || "GIF", preview, gif });
  }
  const end = (pagination?.offset ?? 0) + (pagination?.count ?? 0);
  // The last offsets GIPHY accepts.
  const last = query.trim() ? 4999 : 499;
  const more = !!pagination?.count && end <= last && end < (pagination.total_count ?? Infinity);
  return { items, next: more ? end : null };
}

export function giphyProblem(status: number): string {
  if (status === 401 || status === 403) return `GIPHY refused the key in this app (${status}).`;
  if (status === 429) return "That was too many GIF searches for this hour. Try again later.";
  return `GIPHY didn't answer properly (${status}). Try again.`;
}
