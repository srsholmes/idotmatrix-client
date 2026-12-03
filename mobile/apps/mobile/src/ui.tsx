import { useRef, useState, type ReactNode } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { font, useTheme } from "./theme";

type Kind = "title" | "head" | "row" | "text" | "small" | "label" | "huge";
export function T({ kind = "text", soft, color, style, ...rest }: TextProps & { kind?: Kind; soft?: boolean; color?: string }) {
  const t = useTheme();
  return <Text {...rest} style={[s[kind], { color: color ?? (soft ? t.soft : t.ink) }, style]} />;
}

export function Button({ title, label, detail, onPress, go, dark, disabled, style }: { title: string; label?: string; detail?: string; onPress: () => void; go?: boolean; dark?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const color = go ? t.onGo : dark ? t.wall : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, { borderColor: go ? t.go : t.ink, backgroundColor: go ? t.go : dark ? t.ink : "transparent", opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, detail ? { justifyContent: "space-between" } : null, style]}
    >
      <T kind="head" color={color} style={go ? null : s.plainButton}>
        {title}
      </T>
      {detail ? (
        <T kind="small" color={color} style={{ flexShrink: 1, textAlign: "right" }}>
          {detail}
        </T>
      ) : null}
    </Pressable>
  );
}

export function Segments<V extends string | number>({ options, value, onChange, label }: { options: readonly { value: V; label: string }[]; value: V; onChange: (v: V) => void; label: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[s.segments, { borderColor: t.ink }]}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={[s.segment, { backgroundColor: on ? t.ink : "transparent", borderLeftWidth: i ? 1.5 : 0, borderColor: t.ink }]}>
            <T kind="row" color={on ? t.wall : t.ink} style={{ textAlign: "center" }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={[s.line, { borderColor: t.line }]}>
      <T kind="row" style={s.grow}>
        {label}
      </T>
      <View style={[s.track, { borderColor: t.ink, backgroundColor: value ? t.ink : "transparent", alignItems: value ? "flex-end" : "flex-start" }]}>
        <View style={[s.knob, { backgroundColor: value ? t.wall : t.ink }]} />
      </View>
    </Pressable>
  );
}

/** Sends `onDone` once, when the finger lifts, so the display isn't flooded. */
export function Slider({ label, value, min, max, show, onDone }: { label: string; value: number; min: number; max: number; show?: (v: number) => string; onDone: (v: number) => void }) {
  const t = useTheme();
  const [drag, setDrag] = useState<number | null>(null);
  const now = drag ?? value;
  const width = useRef(1);
  const start = useRef(0);
  const live = useRef({ min, max, onDone, value: now });
  live.current = { min, max, onDone, value: now };
  const clamp = (v: number) => Math.round(Math.min(live.current.max, Math.max(live.current.min, v)));
  const at = (x: number) => clamp(live.current.min + (x / width.current) * (live.current.max - live.current.min));
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Let the page scroll when the finger goes up or down; only sideways moves the slider.
      onShouldBlockNativeResponder: () => false,
      onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: (e) => {
        start.current = e.nativeEvent.locationX;
        setDrag(at(start.current));
      },
      onPanResponderMove: (_, g) => setDrag(at(start.current + g.dx)),
      onPanResponderRelease: (_, g) => {
        live.current.onDone(at(start.current + g.dx));
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;
  const text = show ? show(now) : String(now);
  const part = (now - min) / (max - min);
  return (
    <View style={[s.slider, { borderColor: t.line }]}>
      <View style={s.between}>
        <T kind="row">{label}</T>
        <T kind="small" soft>
          {text}
        </T>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onDone(clamp(value + ((e.nativeEvent.actionName === "increment" ? 1 : -1) * (max - min)) / 10))}
        onLayout={(e) => (width.current = Math.max(1, e.nativeEvent.layout.width))}
        style={s.sliderTouch}
        {...pan.panHandlers}
      >
        <View pointerEvents="none" style={[s.rail, { backgroundColor: t.line }]} />
        <View pointerEvents="none" style={[s.rail, { backgroundColor: t.ink, width: `${part * 100}%` }]} />
        <View pointerEvents="none" style={[s.thumb, { backgroundColor: t.ink, left: `${part * 100}%` }]} />
      </View>
    </View>
  );
}

export function Row({ title, detail, onPress, left, right, selected }: { title: string; detail?: string; onPress?: () => void; left?: ReactNode; right?: ReactNode; selected?: boolean }) {
  const t = useTheme();
  const body = (
    <>
      {left}
      <View style={s.grow}>
        <T kind="row">{title}</T>
        {detail ? (
          <T kind="small" soft>
            {detail}
          </T>
        ) : null}
      </View>
      {right ?? (onPress ? <T kind="head">›</T> : null)}
    </>
  );
  const style = [s.line, { borderColor: t.line, backgroundColor: selected ? t.strip : "transparent" }];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={style}>
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

export const COLOURS = ["#FFE6BE", "#FFFFFF", "#FF3C32", "#FF8C28", "#FFC83C", "#46DC64", "#3C8CFF", "#FF50C8"];
const COLOUR_NAMES = ["Warm white", "White", "Red", "Orange", "Yellow", "Green", "Blue", "Pink"];

export function Swatches({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={s.swatches}>
      {COLOURS.map((c, i) => (
        <Pressable key={c} accessibilityRole="radio" accessibilityLabel={COLOUR_NAMES[i]} accessibilityState={{ checked: c === value }} onPress={() => onChange(c)} style={[s.swatchRing, { borderColor: c === value ? t.ink : "transparent" }]}>
          <View style={[s.swatch, { backgroundColor: c, borderColor: t.line }]} />
        </Pressable>
      ))}
    </View>
  );
}

export function Back({ title, detail, onPress }: { title: string; detail?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={[s.back, { borderColor: t.line }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} style={s.backButton}>
        <T kind="head">←</T>
      </Pressable>
      <T kind="head" accessibilityRole="header">
        {title}
      </T>
      <T kind="small" soft numberOfLines={1} style={[s.grow, { textAlign: "right" }]}>
        {detail}
      </T>
    </View>
  );
}

export const s = StyleSheet.create({
  title: { fontFamily: font.head, fontSize: 32 },
  huge: { fontFamily: font.head, fontSize: 56 },
  head: { fontFamily: font.head, fontSize: 22 },
  row: { fontFamily: font.head, fontSize: 18 },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: font.text, fontSize: 14 },
  label: { fontFamily: font.head, fontSize: 14, letterSpacing: 1, textTransform: "uppercase" },
  grow: { flex: 1 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  button: { minHeight: 52, borderWidth: 1.5, borderRadius: 4, paddingHorizontal: 16, paddingVertical: 8, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center" },
  plainButton: { fontSize: 18 },
  segments: { flexDirection: "row", borderWidth: 1.5, borderRadius: 4, overflow: "hidden" },
  segment: { flex: 1, minHeight: 48, minWidth: 48, paddingHorizontal: 10, paddingVertical: 6, justifyContent: "center" },
  line: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 8, paddingHorizontal: 20, borderBottomWidth: 1 },
  track: { width: 52, height: 30, borderWidth: 1.5, borderRadius: 4, padding: 3, justifyContent: "center" },
  knob: { width: 21, height: 21, borderRadius: 2 },
  slider: { paddingHorizontal: 20, paddingTop: 10, borderBottomWidth: 1 },
  sliderTouch: { height: 48, justifyContent: "center" },
  rail: { position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2 },
  thumb: { position: "absolute", width: 22, height: 22, marginLeft: -11, borderRadius: 4 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  swatchRing: { padding: 4, borderWidth: 2, borderRadius: 8 },
  swatch: { width: 36, height: 36, borderRadius: 4, borderWidth: 1 },
  back: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 20, borderBottomWidth: 1, minHeight: 56 },
  backButton: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
  pad: { paddingHorizontal: 20, paddingVertical: 12, gap: 10 },
});
