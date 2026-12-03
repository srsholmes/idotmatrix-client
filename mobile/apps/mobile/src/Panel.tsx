import type { Frame } from "@idm/core";
import { AlphaType, Canvas, ColorType, FilterMode, Image, MipmapMode, Path, Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

/** The picture as the LEDs will show it. `part` (0 to 1) lights only the top of it, for the sending screen. */
export function Panel({ frames, size, width, label, still, part = 1 }: { frames: readonly Frame[]; size: number; width: number; label: string; still?: boolean; part?: number }) {
  const [at, setAt] = useState(0);
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
  }, []);
  useEffect(() => setAt(0), [frames]);
  const playing = !still && !calm && frames.length > 1;
  const frame = frames[at] ?? frames[0];
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setAt((i) => (i + 1) % frames.length), Math.max(30, frame?.delayMs ?? 100));
    return () => clearTimeout(timer);
  }, [playing, at, frames, frame]);

  const image = useMemo(
    () => (frame ? Skia.Image.MakeImage({ width: size, height: size, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque }, Skia.Data.fromBytes(frame.rgba), size * 4) : null),
    [frame, size],
  );
  const cell = width / size;
  const grid = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    for (let i = 0; i <= size; i++) {
      b.moveTo(i * cell, 0).lineTo(i * cell, width);
      b.moveTo(0, i * cell).lineTo(width, i * cell);
    }
    return b.build();
  }, [size, width, cell]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height: width, backgroundColor: "#0B0C0C", overflow: "hidden" }}>
      <View style={{ width, height: Math.round(part * size) * cell, overflow: "hidden" }}>
        <Canvas style={{ width, height: width }}>
          {image && <Image image={image} x={0} y={0} width={width} height={width} fit="fill" sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }} />}
          {cell >= 3 && <Path path={grid} style="stroke" strokeWidth={Math.max(0.5, cell * 0.16)} color="#0B0C0C" />}
        </Canvas>
      </View>
    </View>
  );
}
