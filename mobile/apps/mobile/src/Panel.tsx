import type { Frame } from "@idm/core";
import { AlphaType, Blur, Canvas, ColorType, Fill, FilterMode, Image, ImageShader, MipmapMode, Shader, Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import { theme as t } from "./theme";

/** Round LEDs: each takes the colour of its pixel, and unlit ones stay faintly visible. */
const leds = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform float cell;
half4 main(float2 p) {
  float2 c = (floor(p / cell) + 0.5) * cell;
  float lit = 1.0 - smoothstep(0.38, 0.48, length(p - c) / cell);
  half3 led = max(image.eval(c).rgb, half3(0.075));
  return half4(mix(half3(0.039, 0.031, 0.027), led, half(lit)), 1.0);
}`);
export const NEAREST = { filter: FilterMode.Nearest, mipmap: MipmapMode.None };
const LINEAR = { filter: FilterMode.Linear, mipmap: MipmapMode.None };
export const rgbaImage = (rgba: Uint8Array, size: number, alphaType = AlphaType.Opaque) =>
  Skia.Image.MakeImage({ width: size, height: size, colorType: ColorType.RGBA_8888, alphaType }, Skia.Data.fromBytes(rgba), size * 4);

/** The black surround of a large preview. */
export const BEZEL = 12;

/** The picture as the LEDs will show it. `part` (0 to 1) lights only the top of it, for the sending screen. */
export function Panel({
  frames,
  size,
  width,
  label,
  still,
  part = 1,
}: {
  frames: readonly Frame[];
  size: number;
  width: number;
  label: string;
  still?: boolean;
  part?: number;
}) {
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

  const image = useMemo(() => (frame ? rgbaImage(frame.rgba, size) : null), [frame, size]);
  const cell = width / size;
  const large = cell >= 3;
  const rect = { x: 0, y: 0, width, height: width };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ padding: large ? BEZEL : 0, borderRadius: large ? 28 : width / 4, backgroundColor: t.led, overflow: "hidden" }}
    >
      <View style={{ width, height: width }}>
        <View style={{ width, height: Math.round(part * size) * cell, overflow: "hidden" }}>
          <Canvas style={{ width, height: width }}>
            {image && large && leds ? (
              <Fill>
                <Shader source={leds} uniforms={{ cell }}>
                  <ImageShader image={image} rect={rect} fit="fill" sampling={NEAREST} />
                </Shader>
              </Fill>
            ) : image ? (
              <Image image={image} {...rect} fit="fill" sampling={NEAREST} />
            ) : null}
          </Canvas>
        </View>
      </View>
    </View>
  );
}

const REACH = 96;
const CELLS = 8;

/** The picture's colours on an 8 by 8 grid, averaged over the animation and kept dim enough to read text on. */
function glowImage(frames: readonly Frame[], size: number) {
  const sum = new Float64Array(CELLS * CELLS * 3);
  const step = Math.max(1, Math.floor(frames.length / 4));
  const used = frames.filter((_, i) => i % step === 0);
  for (const { rgba } of used) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = (y * size + x) * 4;
        const to = (Math.floor((y * CELLS) / size) * CELLS + Math.floor((x * CELLS) / size)) * 3;
        for (let k = 0; k < 3; k++) sum[to + k] = (sum[to + k] ?? 0) + (rgba[from + k] ?? 0);
      }
    }
  }
  const pixels = used.length * (size / CELLS) ** 2;
  // Dark pictures glow too: the brightest colour always reaches full strength.
  const gain = 255 / Math.max(24, ...Array.from(sum, (v) => v / pixels));
  const out = new Uint8Array(CELLS * CELLS * 4);
  for (let i = 0; i < CELLS * CELLS; i++) {
    const c = [0, 1, 2].map((k) => ((sum[i * 3 + k] ?? 0) / pixels) * Math.max(2.5, gain));
    const light = 0.3 * (c[0] ?? 0) + 0.59 * (c[1] ?? 0) + 0.11 * (c[2] ?? 0);
    const dim = Math.min(1, 80 / Math.max(1, light));
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, (c[k] ?? 0) * dim);
    // Premultiplied: dark parts are see-through, so they add no light and don't blacken the wall.
    out[i * 4 + 3] = Math.max(out[i * 4] ?? 0, out[i * 4 + 1] ?? 0, out[i * 4 + 2] ?? 0);
  }
  return rgbaImage(out, CELLS, AlphaType.Premul);
}

/** Light from the picture on the wall around a large preview. Drawn once per picture, not per frame. */
export function Glow({ frames, size, width }: { frames: readonly Frame[]; size: number; width: number }) {
  const image = useMemo(() => (frames.length && frames[0]?.rgba.length === size * size * 4 ? glowImage(frames, size) : null), [frames, size]);
  const outer = width + BEZEL * 2;
  const full = outer + REACH * 2;
  return (
    <Canvas style={{ width: full, height: full }}>
      {image ? (
        <Image image={image} x={REACH - 26} y={REACH - 26} width={outer + 52} height={outer + 52} fit="fill" sampling={LINEAR}>
          <Blur blur={24} />
        </Image>
      ) : null}
    </Canvas>
  );
}

/**
 * A scrolling page that starts with a large preview, lit by its glow. The glow
 * sits behind the page and moves with it, so it can shine past the page's top
 * edge. Anything above the page needs a zIndex to stay in front of it.
 */
export function LitPage({
  frames,
  size,
  width,
  top = 12,
  children,
}: {
  frames: readonly Frame[];
  size: number;
  width: number;
  top?: number;
  children: ReactNode;
}) {
  const y = useRef(new Animated.Value(0)).current;
  const up = useRef(Animated.multiply(y, -1)).current;
  // Gone before the bright middle could slide behind the header.
  const fade = useRef(y.interpolate({ inputRange: [0, 120], outputRange: [1, 0], extrapolate: "clamp" })).current;
  const onScroll = useRef(Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })).current;
  return (
    <View style={{ flex: 1 }}>
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", left: -REACH, right: -REACH, top: top - REACH, alignItems: "center", opacity: fade, transform: [{ translateY: up }] }}
      >
        <Glow frames={frames} size={size} width={width} />
      </Animated.View>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16}>
        {children}
      </Animated.ScrollView>
    </View>
  );
}

/** A large preview with its glow, for pages where the preview isn't first. */
export function LitPanel(props: Parameters<typeof Panel>[0]) {
  return (
    <View>
      <View pointerEvents="none" style={{ position: "absolute", left: -REACH, top: -REACH }}>
        <Glow frames={props.frames} size={props.size} width={props.width} />
      </View>
      <Panel {...props} />
    </View>
  );
}
