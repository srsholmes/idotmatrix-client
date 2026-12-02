import { expect, test } from "bun:test";
import { sniff } from "./sniff.ts";

const b = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
test("files are recognised by content", () => {
  expect(sniff(b("GIF89a"))).toBe("gif");
  expect(sniff(b("\x89PNG\r\n"))).toBe("png");
  expect(sniff(b("\xff\xd8\xff\xe0"))).toBe("jpeg");
  expect(sniff(b("RIFF....WEBPVP8 "))).toBe("webp");
  expect(sniff(b("\0\0\0\x18ftypheic"))).toBe("heic");
  expect(sniff(b("\0\0\0\x18ftypmp42"))).toBe("video");
  expect(sniff(new Uint8Array(0))).toBe("unknown");
});
