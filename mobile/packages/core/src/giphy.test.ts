import { expect, test } from "bun:test";
import { giphyIdsUrl, giphyUrl, parseGiphy } from "./giphy.ts";

const gif = (id: string, width: string, height: string) => ({
  id,
  title: "",
  images: {
    fixed_width: { url: "w.gif?cid=1", webp: "w.webp?cid=1", width, height },
    fixed_width_small: { url: "ws.gif?cid=1" },
    fixed_height_small: { url: "hs.gif?cid=1" },
  },
});

test("searches are G rated and escaped, and an empty one is trending", () => {
  expect(giphyUrl("k", "gifs", " cats & dogs ", 30)).toBe("https://api.giphy.com/v1/gifs/search?api_key=k&limit=30&offset=30&rating=g&q=cats%20%26%20dogs");
  expect(giphyUrl("k", "stickers", " ", 0)).toBe("https://api.giphy.com/v1/stickers/trending?api_key=k&limit=30&offset=0&rating=g");
  expect(giphyIdsUrl("k", ["a", "b&c"])).toBe("https://api.giphy.com/v1/gifs?api_key=k&ids=a,b%26c");
});

test("keeps GIPHY's order and URLs, and picks a GIF whose short side covers the display", () => {
  const page = parseGiphy({ data: [gif("b", "200", "100"), gif("a", "200", "350")], pagination: { offset: 0, count: 2, total_count: 9 } }, "x");
  expect(page.items).toEqual([
    { id: "b", title: "GIF", preview: "w.webp?cid=1", gif: "hs.gif?cid=1" },
    { id: "a", title: "GIF", preview: "w.webp?cid=1", gif: "ws.gif?cid=1" },
  ]);
  expect(page.next).toBe(2);
});

test("stops at the end of the results and at GIPHY's offset limit", () => {
  expect(parseGiphy({ data: [], pagination: { offset: 0, count: 0 } }, "x").next).toBeNull();
  expect(parseGiphy({ data: [], pagination: { offset: 5, count: 5, total_count: 10 } }, "x").next).toBeNull();
  expect(parseGiphy({ data: [], pagination: { offset: 480, count: 30 } }, "").next).toBeNull();
  expect(() => parseGiphy({ meta: {} }, "x")).toThrow();
});
