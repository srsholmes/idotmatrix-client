import { colourAt, drawLine, fillArea, type Point, type Rgb } from "@idm/core";
import { Canvas, Fill, ImageShader, Shader, Skia, type SkImage } from "@shopify/react-native-skia";
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import { BEZEL, Glow, NEAREST, rgbaImage } from "./Panel";
import { theme as t } from "./theme";

export type Tool = "pencil" | "eraser" | "fill" | "picker";
const BLACK = { r: 0, g: 0, b: 0 };

/** Like the LEDs in Panel, but for any part of the picture, with a grid. */
const leds = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform float cell;
uniform float2 origin;
uniform float grid;
half4 main(float2 p) {
  float2 at = p / cell + origin;
  float2 inside = fract(at) - 0.5;
  float lit = 1.0 - smoothstep(0.40, 0.40 + 0.8 / cell, length(inside));
  half3 led = max(image.eval(floor(at) + 0.5).rgb, half3(0.075));
  half3 colour = mix(half3(0.039, 0.031, 0.027), led, half(lit));
  float2 near = (0.5 - abs(inside)) * cell;
  float line = min(near.x, near.y) < 0.5 ? 0.1 : 0.0;
  float2 eighth = abs(at - 8.0 * floor(at / 8.0 + 0.5)) * cell;
  if (min(eighth.x, eighth.y) < 0.6) line = 0.2;
  return half4(mix(colour, half3(1.0, 0.91, 0.81), half(line * grid)), 1.0);
}`);

function Leds({ image, width, cell, x, y, grid }: { image: SkImage | null; width: number; cell: number; x: number; y: number; grid: boolean }) {
  return (
    <Canvas style={{ width, height: width }}>
      {image && leds ? (
        <Fill>
          <Shader source={leds} uniforms={{ cell, origin: [x, y], grid: grid ? 1 : 0 }}>
            <ImageShader image={image} fit="none" tx="decal" ty="decal" sampling={NEAREST} />
          </Shader>
        </Fill>
      ) : null}
    </Canvas>
  );
}

/** Pixels smaller than this are hidden by a fingertip. */
const FINGER = 16;
const LENS = 116;
const LENS_CELL = 20;
/** A stroke this young was the first finger of a pinch. */
const PINCH_MS = 250;

/** The part of the drawing that shows: its corner in pixels, and the zoom. */
export interface Port {
  zoom: number;
  x: number;
  y: number;
}
export const WHOLE: Port = { zoom: 1, x: 0, y: 0 };

/** One finger draws, two fingers zoom and move. */
export function Paint({
  art,
  size,
  width,
  view,
  setView,
  tool,
  colour,
  mirror,
  grid,
  label,
  locked,
  onStroke,
  onPick,
  onTouch,
}: {
  art: Uint8Array;
  size: number;
  width: number;
  view: Port;
  setView: (v: Port) => void;
  tool: Tool;
  colour: Rgb;
  mirror: boolean;
  grid: boolean;
  label: string;
  /** While playing: a touch only reports itself. */
  locked: boolean;
  onStroke: (art: Uint8Array) => void;
  onPick: (c: Rgb) => void;
  onTouch: () => void;
}) {
  const [draft, setDraft] = useState<Uint8Array | null>(null);
  const [finger, setFinger] = useState<{ px: number; py: number } | null>(null);
  const live = useRef({ view, setView, tool, colour, mirror, art, locked, onStroke, onPick, onTouch, width, size });
  live.current = { view, setView, tool, colour, mirror, art, locked, onStroke, onPick, onTouch, width, size };
  const g = useRef({
    /** The canvas corner in page coordinates. */
    left: 0,
    top: 0,
    began: 0,
    work: null as Uint8Array | null,
    last: null as Point | null,
    pinch: null as { distance: number; zoom: number; x: number; y: number } | null,
    over: false,
  }).current;

  const cellOf = (v: Port) => (live.current.width * v.zoom) / live.current.size;
  const clampView = (v: Port): Port => {
    const most = live.current.size * (1 - 1 / v.zoom);
    return { zoom: v.zoom, x: Math.min(most, Math.max(0, v.x)), y: Math.min(most, Math.max(0, v.y)) };
  };
  const move = (v: Port) => {
    // Read by the next touch event, which may come before the next render.
    live.current.view = clampView(v);
    live.current.setView(live.current.view);
  };
  const pixelAt = (px: number, py: number): Point => {
    const v = live.current.view;
    return { x: Math.floor(v.x + px / cellOf(v)), y: Math.floor(v.y + py / cellOf(v)) };
  };
  const inside = (p: Point) => p.x >= 0 && p.y >= 0 && p.x < live.current.size && p.y < live.current.size;
  const ink = () => (live.current.tool === "eraser" ? BLACK : live.current.colour);

  function stroke(to: Point) {
    const now = live.current;
    if (!g.work) return;
    const from = g.last ?? to;
    g.last = to;
    if (now.tool === "fill" || now.tool === "picker") return;
    drawLine(g.work, now.size, from, to, ink(), now.mirror);
    // A new array, so the picture is drawn again.
    g.work = g.work.slice();
    setDraft(g.work);
  }
  function end(keep: boolean) {
    const now = live.current;
    const { work, last } = g;
    g.work = null;
    g.last = null;
    setDraft(null);
    setFinger(null);
    if (!keep || !work || !last) return;
    if (now.tool === "picker") {
      if (inside(last)) now.onPick(colourAt(work, now.size, last.x, last.y));
      return;
    }
    if (now.tool === "fill" && inside(last)) fillArea(work, now.size, last, now.colour, now.mirror);
    // Nothing to undo if nothing changed.
    if (work.some((v, i) => v !== now.art[i])) now.onStroke(work);
  }

  function touch(e: GestureResponderEvent) {
    const [a, b] = e.nativeEvent.touches;
    if (g.over || !a) return;
    const ax = a.pageX - g.left;
    const ay = a.pageY - g.top;
    if (!b) {
      if (g.pinch || !g.work) return;
      setFinger({ px: ax, py: ay });
      stroke(pixelAt(ax, ay));
      return;
    }
    const mx = (ax + b.pageX - g.left) / 2;
    const my = (ay + b.pageY - g.top) / 2;
    const distance = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
    if (!g.pinch) {
      end(Date.now() - g.began > PINCH_MS && live.current.tool !== "fill" && live.current.tool !== "picker");
      const v = live.current.view;
      g.pinch = { distance, zoom: v.zoom, x: v.x + mx / cellOf(v), y: v.y + my / cellOf(v) };
      return;
    }
    // Down to 8 pixels across; the point between the fingers stays between them.
    const zoom = Math.min(live.current.size / 8, Math.max(1, (g.pinch.zoom * distance) / g.pinch.distance));
    const cell = cellOf({ ...WHOLE, zoom });
    move({ zoom, x: g.pinch.x - mx / cell, y: g.pinch.y - my / cell });
  }

  const shown = draft ?? art;
  const image = useMemo(() => rgbaImage(shown, size), [shown, size]);
  const frames = useMemo(() => [{ rgba: art, delayMs: 0 }], [art]);
  const cell = (width * view.zoom) / size;
  const lens = finger && cell < FINGER ? pixelAt(finger.px, finger.py) : null;
  const lensRight = finger ? finger.px < width / 2 && finger.py < width / 2 : false;
  return (
    <View>
      <View pointerEvents="none" style={{ position: "absolute", left: -96, top: -96 }}>
        <Glow frames={frames} size={size} width={width} />
      </View>
      <View style={p.bezel}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          style={{ width, height: width, overflow: "hidden" }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => {
            const { pageX, pageY, locationX, locationY } = e.nativeEvent;
            g.left = pageX - locationX;
            g.top = pageY - locationY;
            g.began = Date.now();
            g.pinch = null;
            g.over = live.current.locked;
            live.current.onTouch();
            if (g.over) return;
            g.work = live.current.art.slice();
            touch(e);
          }}
          onResponderStart={touch}
          onResponderMove={touch}
          onResponderRelease={() => end(true)}
          onResponderTerminate={() => end(false)}
        >
          <View pointerEvents="none">
            <Leds image={image} width={width} cell={cell} x={view.x} y={view.y} grid={grid} />
          </View>
          {lens ? (
            <View pointerEvents="none" style={[p.lens, lensRight ? { right: 4 } : { left: 4 }]}>
              <Leds image={image} width={LENS} cell={LENS_CELL} x={lens.x + 0.5 - LENS / 2 / LENS_CELL} y={lens.y + 0.5 - LENS / 2 / LENS_CELL} grid={false} />
              <View style={p.aim} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const p = StyleSheet.create({
  bezel: { padding: BEZEL, borderRadius: 28, backgroundColor: t.led, overflow: "hidden" },
  lens: {
    position: "absolute",
    top: 4,
    width: LENS + 6,
    height: LENS + 6,
    borderRadius: LENS,
    borderWidth: 3,
    borderColor: t.ink,
    overflow: "hidden",
    backgroundColor: t.led,
  },
  aim: {
    position: "absolute",
    left: LENS / 2 - LENS_CELL / 2 - 1,
    top: LENS / 2 - LENS_CELL / 2 - 1,
    width: LENS_CELL + 2,
    height: LENS_CELL + 2,
    borderWidth: 2,
    borderColor: t.ink,
    borderRadius: 4,
  },
});
