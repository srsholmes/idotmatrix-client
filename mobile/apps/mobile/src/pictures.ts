import { PictureError, decodeGif, resizeToSquare, sniff, type DecodeOptions, type Frame } from "@idm/core";
import { AlphaType, ColorType, Skia } from "@shopify/react-native-skia";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/** PNGs this small are decoded as they are, so pixel art keeps its exact pixels. */
const EXACT = 1024;
const MAX_EDGE = 768;

function pixels(bytes: Uint8Array) {
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
  if (!image) return null;
  const width = image.width();
  const height = image.height();
  return {
    width,
    height,
    read() {
      const rgba = image.readPixels(0, 0, { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
      if (!(rgba instanceof Uint8Array)) throw new PictureError("This picture could not be read.");
      return rgba;
    },
  };
}

/** GIF bytes that are not a file, such as a search result. */
export async function readGif(bytes: Uint8Array, o: DecodeOptions): Promise<Frame[]> {
  if (sniff(bytes) !== "gif") throw new PictureError("This GIF could not be read.");
  return decodeGif(bytes, o);
}

/** Any picture from the phone to display-size frames. Stills give one frame. */
export async function readPicture(uri: string, o: DecodeOptions): Promise<{ bytes: number; frames: Frame[] }> {
  const bytes = await new File(uri).bytes();
  const kind = sniff(bytes);
  if (kind === "gif") return { bytes: bytes.length, frames: await decodeGif(bytes, o) };
  if (kind === "video") throw new PictureError("This is a video, not a GIF. Chat apps often save GIFs as videos. Videos are not supported yet.");
  if (kind === "unknown") throw new PictureError("This file is not a picture the app can read.");

  let image = kind === "png" ? pixels(bytes) : null;
  if (!image || image.width > EXACT || image.height > EXACT) {
    // The system decoder handles HEIC, photo rotation and huge photos.
    const first = await ImageManipulator.manipulate(uri).renderAsync();
    const { width, height } = first;
    const edge = Math.max(width, height);
    const resized =
      edge <= MAX_EDGE
        ? first
        : await ImageManipulator.manipulate(uri)
            .resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE })
            .renderAsync();
    const saved = await resized.saveAsync({ format: SaveFormat.PNG });
    const file = new File(saved.uri);
    image = pixels(await file.bytes());
    file.delete();
  }
  if (!image) throw new PictureError("This picture could not be read.");
  return { bytes: bytes.length, frames: [{ rgba: resizeToSquare(image.read(), image.width, image.height, o.size, o.fit, o.scaling, o.crop), delayMs: 100 }] };
}
