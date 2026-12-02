export type FileKind = "gif" | "png" | "jpeg" | "webp" | "heic" | "video" | "unknown";

/** What a file really is, from its first bytes: names and MIME types from other apps are often wrong. */
export function sniff(b: Uint8Array): FileKind {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (text(0, 4) === "GIF8") return "gif";
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "png";
  if (b[0] === 0xff && b[1] === 0xd8) return "jpeg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "webp";
  if (text(4, 8) === "ftyp") return ["heic", "heix", "mif1", "msf1", "hevc", "avif"].includes(text(8, 12)) ? "heic" : "video";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf) return "video";
  return "unknown";
}
