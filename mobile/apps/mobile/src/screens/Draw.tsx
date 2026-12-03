import {
  MAX_DRAWN_FRAMES,
  PictureError,
  blankArt,
  encodeWithin,
  hsvToRgb,
  isBlank,
  parseHex,
  resizeToSquare,
  rgbToHsv,
  toHex,
  type Frame,
  type Rgb,
} from "@idm/core";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  addFrame,
  asFrames,
  deleteDrawing,
  deleteFrame,
  drawPage,
  drawing,
  drawings,
  keepStroke,
  loadDrawings,
  newDrawing,
  openDrawing,
  redo,
  saveProblem,
  setDelay,
  setName,
  showFrame,
  stepBackDraw,
  undo,
  type Open,
} from "../drawings";
import { sendPicture } from "../job";
import { Paint, WHOLE, type Tool } from "../Paint";
import { BEZEL, Panel } from "../Panel";
import { readPicture } from "../pictures";
import { settings } from "../settings";
import { useValue } from "../store";
import { font, theme as t } from "../theme";
import { Back, Button, Icon, IconButton, Row, Slider, T, Toggle, s } from "../ui";

/** Same limit as any other picture: 40 KB is proven on the real display. */
const BUDGET = 96 * 1024;
const DELAYS = [100, 200, 300, 500, 1000];

const SIZES = [
  { size: 16, title: "Big pixels" },
  { size: 32, title: "Medium" },
  { size: 64, title: "Fine" },
] as const;

const TOOLS = [
  { tool: "pencil", label: "Pencil", icon: "pencil-outline" },
  { tool: "eraser", label: "Eraser", icon: "eraser" },
  { tool: "fill", label: "Fill", icon: "format-color-fill" },
  { tool: "picker", label: "Picker", icon: "eyedropper" },
] as const;

const PALETTE = [
  ["#FF3C32", "Red"],
  ["#FF8C28", "Orange"],
  ["#FFD23C", "Yellow"],
  ["#46DC64", "Green"],
  ["#8CC8FF", "Light blue"],
  ["#2850DC", "Blue"],
  ["#A046F0", "Purple"],
  ["#FF78BE", "Pink"],
  ["#A0643C", "Brown"],
  ["#FFE1C3", "Cream"],
  ["#FFFFFF", "White"],
] as const;

export function Draw({ back }: { back: () => void }) {
  const at = useValue(drawPage);
  const open = useValue(drawing);
  useEffect(loadDrawings, []);
  if (at === "edit" && open) return <Editor key={open.id} now={open} />;
  return at === "new" ? <NewDrawing /> : <List back={back} />;
}

function List({ back }: { back: () => void }) {
  const list = useValue(drawings);
  return (
    <View style={s.grow}>
      <Back title="Drawings" onPress={back} />
      <ScrollView contentContainerStyle={c.narrow}>
        <View style={s.pad}>
          <Button go title="New drawing" onPress={() => drawPage.set("new")} />
        </View>
        {list.length ? (
          <DrawingRows open={openDrawing} />
        ) : (
          <T soft style={s.pad}>
            Draw your own picture or animation. Drawings are kept here.
          </T>
        )}
      </ScrollView>
    </View>
  );
}

/** Also used to add a drawing to a slideshow. */
export function DrawingRows({ open }: { open: typeof openDrawing }) {
  return useValue(drawings).map((d) => (
    <Row
      key={d.id}
      title={d.name || "Drawing"}
      detail={`${d.size} × ${d.size}${d.frames.length > 1 ? `, ${d.frames.length} frames` : ""}`}
      left={<Thumb rgba={d.frames[0]} size={d.size} />}
      onPress={() => open(d)}
    />
  ));
}

function Thumb({ rgba, size, width = 48 }: { rgba: Uint8Array | undefined; size: number; width?: number }) {
  const frames = useMemo(() => (rgba ? [{ rgba, delayMs: 0 }] : []), [rgba]);
  return <Panel frames={frames} size={size} width={width} still label="" />;
}

function heart(size: number): Frame[] {
  const art = blankArt(size);
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) / size - 0.5) * 2.7;
    const y = (0.46 - (Math.floor(i / size) + 0.5) / size) * 2.7;
    if ((x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0) art.set([255, 60, 50], i * 4);
  }
  // Shown at one size, so only the pixels differ.
  return [{ rgba: resizeToSquare(art, size, size, 64, "contain", "nearest"), delayMs: 0 }];
}

function NewDrawing() {
  const { size: panel } = useValue(settings);
  const choices = useMemo(() => SIZES.filter((x) => x.size <= panel).map((x) => ({ ...x, heart: heart(x.size) })), [panel]);
  const [size, setSize] = useState<number>(Math.min(32, panel));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function fromPicture() {
    setStatus("");
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 });
      const a = r.assets?.[0];
      if (!a) return;
      setBusy(true);
      setStatus("Reading the picture");
      const { frames } = await readPicture(a.uri, { size, fit: "cover", scaling: "auto" });
      // Back was pressed while it was being read.
      if (drawPage.get() === "new") newDrawing(size, frames);
    } catch (e) {
      setStatus(e instanceof PictureError ? e.message : "That picture can't be read.");
    }
    setBusy(false);
  }
  return (
    <View style={s.grow}>
      <Back title="New drawing" onPress={() => stepBackDraw()} />
      <ScrollView contentContainerStyle={c.narrow}>
        <T kind="head" accessibilityRole="header" style={s.pad}>
          How big are the pixels?
        </T>
        <View accessibilityRole="radiogroup">
          {choices.map((x) => {
            const on = x.size === size;
            return (
              <Pressable
                key={x.size}
                accessibilityRole="radio"
                accessibilityLabel={`${x.title}, ${x.size} by ${x.size}`}
                accessibilityState={{ checked: on }}
                onPress={() => setSize(x.size)}
                style={[s.line, c.choice, on ? { backgroundColor: t.pick } : null]}
              >
                <Panel frames={x.heart} size={64} width={64} still label="" />
                <View style={s.grow}>
                  <T kind="row">{x.title}</T>
                  <T kind="small" color={on ? t.onPick : t.soft}>
                    {x.size} × {x.size}
                  </T>
                </View>
                <View style={[c.tick, { backgroundColor: on ? t.go : t.raised }]}>{on ? <Icon name="check" size={18} color={t.onGo} /> : null}</View>
              </Pressable>
            );
          })}
        </View>
        <Row title="Start from a picture" detail="A photo or GIF from your gallery, to draw over" onPress={busy ? undefined : () => void fromPicture()} />
        {status ? (
          <T accessibilityLiveRegion="polite" color={busy ? t.ink : t.bad} style={s.pad}>
            {status}
          </T>
        ) : null}
      </ScrollView>
      <View style={[s.pad, c.narrow]}>
        <Button go title="Start drawing" disabled={busy} onPress={() => newDrawing(size)} />
      </View>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  on,
  toggle,
  words,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  on: boolean;
  toggle?: boolean;
  words?: boolean;
  onPress: () => void;
}) {
  const color = on ? t.onPick : t.soft;
  return (
    <Pressable
      accessibilityRole={toggle ? "switch" : "radio"}
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[c.tool, words ? c.toolWide : null, { backgroundColor: on ? t.pick : "transparent" }]}
    >
      <MaterialCommunityIcons name={icon} size={24} color={color} />
      {words ? (
        <T kind="small" color={color}>
          {label}
        </T>
      ) : null}
    </Pressable>
  );
}

function Editor({ now }: { now: Open }) {
  const { size, frames, at, delayMs, name } = now;
  const { size: panel } = useValue(settings);
  const problem = useValue(saveProblem);
  const window = useWindowDimensions();
  const edge = useSafeAreaInsets();
  const wide = window.width >= 700 && window.width > window.height;
  const [view, setView] = useState(WHOLE);
  const [tool, setTool] = useState<Tool>("pencil");
  const [colour, setColour] = useState<string>(PALETTE[0][0]);
  const [own, setOwn] = useState("#14B4A0");
  const [mirror, setMirror] = useState(false);
  const [grid, setGrid] = useState(true);
  const [sheet, setSheet] = useState<"more" | "own" | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);

  useEffect(() => {
    if (playing === null) return;
    const timer = setTimeout(() => setPlaying((playing + 1) % frames.length), delayMs);
    return () => clearTimeout(timer);
  }, [playing, frames.length, delayMs]);

  const art = frames[playing ?? at] ?? frames[0];
  const blank = useMemo(() => frames.every(isBlank), [frames]);
  const untouched = blank && !now.past.length;

  /** Every change stops playing, so it lands on the frame that is shown as current. */
  const still =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      setPlaying(null);
      fn(...a);
    };
  const pick = (hex: string) => {
    setColour(hex);
    if (tool === "eraser" || tool === "picker") setTool("pencil");
  };
  const picked = (rgb: Rgb) => {
    if (!rgb.r && !rgb.g && !rgb.b) return setTool("eraser");
    const hex = toHex(rgb).toUpperCase();
    if (!PALETTE.some(([p]) => p === hex)) setOwn(hex);
    pick(hex);
  };

  function send() {
    setPlaying(null);
    const full = asFrames(now).map((f) => ({ ...f, rgba: size === panel ? f.rgba : resizeToSquare(f.rgba, size, size, panel, "contain", "auto") }));
    const out = encodeWithin(full, panel, BUDGET);
    const title = name.trim() || "Drawing";
    const part = out.frames.length < full.length ? `${title}, ${out.frames.length} of ${full.length} frames to fit` : title;
    void sendPicture({ name: part, gif: out.gif, frames: out.frames, size: panel });
  }
  const askDelete = () =>
    Alert.alert(`Delete "${name || "Drawing"}"?`, "It is removed from this phone. The display keeps showing what was sent.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteDrawing(now.id) },
    ]);

  const high = window.height - edge.top - edge.bottom;
  // A phone on its side: the frames move next to the canvas.
  const low = wide && high < 560;
  const room = wide ? Math.min(high - (low ? 104 : 260), window.width - 120 - 300 - 80) : Math.min(window.width - 56, high - 400);
  const width = Math.max(200, Math.floor(room));

  const tools = TOOLS.map((x) => (
    <ToolButton key={x.tool} icon={x.icon} label={x.label} on={tool === x.tool} words={wide} onPress={still(() => setTool(x.tool))} />
  ));
  const header = (
    <View style={c.header}>
      <IconButton icon="arrow-left" label="Back" onPress={() => stepBackDraw()} style={c.plain} />
      <T kind="head" numberOfLines={1} accessibilityRole="header" style={s.grow}>
        {name}
      </T>
      <IconButton icon="rotate-ccw" label="Undo" disabled={!now.past.length} onPress={still(undo)} style={c.plain} />
      <IconButton icon="rotate-cw" label="Redo" disabled={!now.future.length} onPress={still(redo)} style={c.plain} />
      <IconButton icon="more-vertical" label="More" onPress={still(() => setSheet("more"))} style={c.plain} />
      {wide ? null : <Button go title="Send" disabled={blank} onPress={send} style={c.send} />}
    </View>
  );
  const canvas = art ? (
    <Paint
      art={art}
      size={size}
      width={width}
      view={view}
      setView={setView}
      tool={tool}
      colour={parseHex(colour) ?? { r: 255, g: 255, b: 255 }}
      mirror={mirror}
      grid={grid && playing === null}
      locked={playing !== null}
      label={`Drawing, frame ${at + 1} of ${frames.length}`}
      onStroke={keepStroke}
      onPick={picked}
      onTouch={() => setPlaying(null)}
    />
  ) : null;
  const colours = (
    <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={c.colours}>
      {PALETTE.map(([hex, label]) => (
        <Swatch key={hex} hex={hex} label={label} on={colour === hex && tool !== "eraser"} across={wide ? 4 : 6} onPress={() => pick(hex)} />
      ))}
      <Swatch
        hex={own}
        label="Your own colour"
        on={colour === own && tool !== "eraser"}
        across={wide ? 4 : 6}
        plus
        onPress={() => {
          pick(own);
          setSheet("own");
        }}
      />
    </View>
  );
  const fullUp = frames.length >= MAX_DRAWN_FRAMES;
  const strip =
    frames.length === 1 ? (
      <Button title="Add frame" onPress={addFrame} style={{ alignSelf: "stretch" }} />
    ) : (
      <View style={c.strip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.grow} contentContainerStyle={c.thumbs}>
          {frames.map((f, i) => (
            <Pressable
              // Frames have no identity of their own; their place is it.
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Frame ${i + 1}${i === at ? ", current. Opens its options" : ""}`}
              accessibilityState={{ selected: i === at }}
              onPress={still(() => (i === at ? setSheet("more") : showFrame(i)))}
              style={[c.thumb, { borderColor: i === (playing ?? at) ? t.go : "transparent" }]}
            >
              <Thumb rgba={f} size={size} width={44} />
            </Pressable>
          ))}
        </ScrollView>
        <IconButton icon="plus" label="Add frame" disabled={fullUp} onPress={still(addFrame)} />
        <IconButton
          icon={playing === null ? "play" : "pause"}
          label={playing === null ? "Play" : "Stop"}
          onPress={() => setPlaying(playing === null ? 0 : null)}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Speed, ${delayMs / 1000} seconds a frame`}
          onPress={() => setDelay(DELAYS.find((d) => d > delayMs) ?? DELAYS[0] ?? 100)}
          style={c.speed}
        >
          <T kind="small" style={{ fontFamily: font.mid }}>
            {delayMs / 1000} s
          </T>
        </Pressable>
      </View>
    );
  const note = problem ? (
    <T kind="small" color={t.bad} accessibilityLiveRegion="polite">
      {problem}
    </T>
  ) : view.zoom > 1 ? (
    // Not on the canvas, where it would cover pixels.
    <Button title="Show the whole drawing" onPress={() => setView(WHOLE)} style={c.fit} />
  ) : untouched ? (
    <T kind="small" soft>
      Draw with one finger, zoom with two
    </T>
  ) : null;

  return (
    <View style={s.grow}>
      {wide ? (
        <View style={c.wide}>
          <View accessibilityRole="radiogroup" accessibilityLabel="Tool" style={c.rail}>
            {tools}
          </View>
          <View style={s.grow}>
            {header}
            <View style={c.middle}>
              {canvas}
              {low ? null : (
                <>
                  <View style={{ width: width + BEZEL * 2 }}>{strip}</View>
                  <View style={c.note}>{note}</View>
                </>
              )}
            </View>
          </View>
          <View style={c.side}>
            <ScrollView>
              <T kind="label" soft>
                Colours
              </T>
              {colours}
              <View style={c.toggles}>
                <Toggle label="Mirror" value={mirror} onChange={setMirror} />
                <Toggle label="Grid" value={grid} onChange={setGrid} />
              </View>
              {low ? (
                <>
                  {strip}
                  <View style={c.note}>{note}</View>
                </>
              ) : null}
            </ScrollView>
            <Button go title="Send" disabled={blank} onPress={send} />
          </View>
        </View>
      ) : (
        <>
          {header}
          <View style={{ alignItems: "center" }}>{canvas}</View>
          <ScrollView contentContainerStyle={c.controls}>
            <View style={c.tools}>
              {tools}
              <ToolButton toggle icon="flip-horizontal" label="Mirror" on={mirror} onPress={() => setMirror(!mirror)} />
              <ToolButton toggle icon="grid" label="Grid" on={grid} onPress={() => setGrid(!grid)} />
            </View>
            {colours}
            {strip}
            {note}
          </ScrollView>
        </>
      )}
      {sheet === "more" ? (
        <Sheet close={() => setSheet(null)}>
          <T kind="label" soft>
            Name
          </T>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={40}
            selectTextOnFocus
            returnKeyType="done"
            accessibilityLabel="Name"
            selectionColor={t.go}
            style={s.input}
          />
          <Button
            title={frames.length > 1 ? `Clear frame ${at + 1}` : "Clear the drawing"}
            onPress={() => {
              keepStroke(blankArt(size));
              setSheet(null);
            }}
          />
          {frames.length > 1 ? (
            <Button
              title={`Delete frame ${at + 1}`}
              onPress={() => {
                deleteFrame();
                setSheet(null);
              }}
            />
          ) : null}
          <Button
            title="Delete drawing"
            onPress={() => {
              setSheet(null);
              askDelete();
            }}
          />
          <T kind="small" soft>
            Changes are saved as you draw. Undo brings back a cleared or deleted frame.
          </T>
          <Button strong title="Done" onPress={() => setSheet(null)} />
        </Sheet>
      ) : null}
      {sheet === "own" ? (
        <Sheet close={() => setSheet(null)}>
          <OwnColour
            hex={own}
            onChange={(hex) => {
              setOwn(hex);
              setColour(hex);
            }}
          />
          <Button strong title="Done" onPress={() => setSheet(null)} />
        </Sheet>
      ) : null}
    </View>
  );
}

function Swatch({ hex, label, on, plus, across, onPress }: { hex: string; label: string; on: boolean; plus?: boolean; across: number; onPress: () => void }) {
  const { r, g, b } = parseHex(hex) ?? { r: 0, g: 0, b: 0 };
  const mark = 0.3 * r + 0.59 * g + 0.11 * b > 120 ? t.onGo : "#FFFFFF";
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[c.swatchTouch, { width: `${100 / across}%` }]}
    >
      <View style={[c.ring, { borderColor: on ? t.go : "transparent" }]}>
        <View style={[c.swatch, { backgroundColor: hex }]}>{on || plus ? <Icon name={on ? "check" : "plus"} size={18} color={mark} /> : null}</View>
      </View>
    </Pressable>
  );
}

function OwnColour({ hex, onChange }: { hex: string; onChange: (hex: string) => void }) {
  // Kept here, so the hue isn't lost when the colour passes through grey.
  const [hsv, setHsv] = useState(() => rgbToHsv(parseHex(hex) ?? { r: 255, g: 0, b: 0 }));
  const set = (next: Partial<typeof hsv>) => {
    const all = { ...hsv, ...next };
    setHsv(all);
    onChange(toHex(hsvToRgb(all.h, all.s, all.v)).toUpperCase());
  };
  const percent = (v: number) => `${v}%`;
  return (
    <View>
      <T kind="head" accessibilityRole="header">
        Your own colour
      </T>
      <View style={[c.own, { backgroundColor: hex }]} />
      <View style={c.toggles}>
        <Slider label="Colour" min={0} max={359} value={Math.round(hsv.h)} show={(v) => `${v}°`} onDone={(h) => set({ h })} />
        <Slider label="Strength" min={0} max={100} value={Math.round(hsv.s * 100)} show={percent} onDone={(v) => set({ s: v / 100 })} />
        <Slider label="Brightness" min={10} max={100} value={Math.round(hsv.v * 100)} show={percent} onDone={(v) => set({ v: v / 100 })} />
      </View>
    </View>
  );
}

function Sheet({ close, children }: { close: () => void; children: ReactNode }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" onPress={close} style={c.scrim}>
        <Pressable accessible={false} style={c.sheet}>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const c = StyleSheet.create({
  narrow: { width: "100%", maxWidth: 640, alignSelf: "center" },
  choice: { minHeight: 88 },
  tick: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 12, minHeight: 64, zIndex: 1 },
  plain: { backgroundColor: "transparent", borderRadius: 24 },
  send: { minHeight: 48, borderRadius: 20, paddingHorizontal: 16 },
  controls: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 10, alignItems: "center" },
  tools: { flexDirection: "row", alignSelf: "stretch", padding: 4, borderRadius: 24, backgroundColor: t.sheet },
  tool: { flex: 1, minHeight: 48, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  toolWide: { flex: 0, minHeight: 72, gap: 4 },
  colours: { alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap" },
  swatchTouch: { height: 48, alignItems: "center", justifyContent: "center" },
  ring: { padding: 3, borderWidth: 2.5, borderRadius: 24 },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  strip: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 6, padding: 6, borderRadius: 24, backgroundColor: t.sheet },
  thumbs: { gap: 4, alignItems: "center" },
  thumb: { padding: 2, borderWidth: 2.5, borderRadius: 16 },
  speed: { minWidth: 52, minHeight: 48, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.raised },
  fit: { minHeight: 48, paddingVertical: 4 },
  note: { height: 48, justifyContent: "center" },
  wide: { flex: 1, flexDirection: "row" },
  rail: { width: 108, gap: 6, padding: 8, justifyContent: "center", zIndex: 1 },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  side: { width: 300, margin: 12, padding: 16, gap: 12, borderRadius: 28, backgroundColor: t.sheet },
  toggles: { marginHorizontal: -16, marginTop: 12 },
  scrim: { flex: 1, backgroundColor: "#000A", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 440, gap: 12, padding: 24, borderRadius: 32, backgroundColor: t.sheet },
  own: { height: 64, borderRadius: 22, marginTop: 12 },
});
