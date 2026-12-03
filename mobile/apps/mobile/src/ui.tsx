import Feather from "@expo/vector-icons/Feather";
import { useRef, useState, type ReactNode } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { font, theme as t } from "./theme";

export type IconName =
  | "arrow-left"
  | "arrow-up"
  | "check"
  | "chevron-right"
  | "minimize"
  | "monitor"
  | "more-vertical"
  | "pause"
  | "play"
  | "plus"
  | "plus-square"
  | "rotate-ccw"
  | "rotate-cw"
  | "search"
  | "sliders"
  | "x";
export const Icon = ({ name, size = 22, color = t.ink }: { name: IconName; size?: number; color?: string }) => (
  <Feather name={name} size={size} color={color} />
);

type Kind = "title" | "head" | "row" | "text" | "small" | "label" | "huge";
export function T({ kind = "text", soft, color, style, ...rest }: TextProps & { kind?: Kind; soft?: boolean; color?: string }) {
  return <Text {...rest} style={[s[kind], { color: color ?? (soft ? t.soft : t.ink) }, style]} />;
}

export function Button({
  title,
  detail,
  onPress,
  go,
  strong,
  disabled,
  style,
}: {
  title: string;
  detail?: string;
  onPress: () => void;
  go?: boolean;
  strong?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const color = go ? t.onGo : strong ? t.onPick : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: strong ? t.pick : t.raised, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        go ? s.goButton : null,
        go && !disabled ? s.goLit : null,
        style,
      ]}
    >
      <T kind={go ? "head" : "row"} color={color} style={{ textAlign: "center" }}>
        {title}
      </T>
      {detail ? (
        <T kind="small" color={color} style={{ textAlign: "center" }}>
          {detail}
        </T>
      ) : null}
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.iconButton, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }, style]}
    >
      <Icon name={icon} />
    </Pressable>
  );
}

export function Segments<V extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.segments}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={[s.segment, { backgroundColor: on ? t.pick : "transparent" }]}
          >
            <T kind="row" color={on ? t.onPick : t.soft} style={{ textAlign: "center" }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={s.line}>
      <T kind="row" style={s.grow}>
        {label}
      </T>
      <View style={[s.track, { backgroundColor: value ? t.go : t.line, alignItems: value ? "flex-end" : "flex-start" }]}>
        <View style={[s.knob, { backgroundColor: value ? t.onGo : t.ink }]} />
      </View>
    </Pressable>
  );
}

/** Sends `onDone` once, when the finger lifts, so the display isn't flooded. */
export function Slider({
  label,
  value,
  min,
  max,
  show,
  onDone,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  show?: (v: number) => string;
  onDone: (v: number) => void;
}) {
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
    <View style={s.slider}>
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
        <View pointerEvents="none" style={[s.rail, { backgroundColor: t.go, right: undefined, width: `${part * 100}%` }]} />
        <View pointerEvents="none" style={[s.thumb, { backgroundColor: t.ink, left: `${part * 100}%` }]} />
      </View>
    </View>
  );
}

export function Row({
  title,
  detail,
  onPress,
  left,
  right,
  selected,
}: {
  title: string;
  detail?: string;
  onPress?: () => void;
  left?: ReactNode;
  right?: ReactNode;
  selected?: boolean;
}) {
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
      {right ?? (onPress ? <Icon name="chevron-right" color={t.soft} /> : null)}
    </>
  );
  const style = [s.line, selected ? { backgroundColor: t.pick } : null];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={style}
    >
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

export const COLOURS = ["#FFE6BE", "#FFFFFF", "#FF3C32", "#FF8C28", "#FFC83C", "#46DC64", "#3C8CFF", "#FF50C8"];
export const COLOUR_NAMES = ["Warm white", "White", "Red", "Orange", "Yellow", "Green", "Blue", "Pink"];

export function Swatches({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={s.swatches}>
      {COLOURS.map((c, i) => (
        <Pressable
          key={c}
          accessibilityRole="radio"
          accessibilityLabel={COLOUR_NAMES[i]}
          accessibilityState={{ checked: c === value }}
          onPress={() => onChange(c)}
          style={[s.swatchRing, { borderColor: c === value ? t.ink : "transparent" }]}
        >
          <View style={[s.swatch, { backgroundColor: c }]} />
        </Pressable>
      ))}
    </View>
  );
}

export function Back({ title, detail, onPress }: { title: string; detail?: string; onPress: () => void }) {
  return (
    <View style={s.back}>
      <IconButton icon="arrow-left" label="Back" onPress={onPress} style={s.backButton} />
      <T kind="head" accessibilityRole="header">
        {title}
      </T>
      <T kind="small" soft numberOfLines={1} style={[s.grow, { textAlign: "right" }]}>
        {detail}
      </T>
    </View>
  );
}

const CARD = { marginHorizontal: 16, marginBottom: 8, borderRadius: 22, paddingHorizontal: 16, backgroundColor: t.surface } as const;
export const s = StyleSheet.create({
  title: { fontFamily: font.head, fontSize: 30 },
  huge: { fontFamily: font.head, fontSize: 56 },
  head: { fontFamily: font.head, fontSize: 22 },
  row: { fontFamily: font.mid, fontSize: 17 },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: font.text, fontSize: 14 },
  label: { fontFamily: font.mid, fontSize: 15, marginTop: 4 },
  grow: { flex: 1 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  button: { minHeight: 52, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  goButton: { minHeight: 60, borderRadius: 26, backgroundColor: t.go },
  goLit: { boxShadow: "0 6px 24px rgba(246,166,35,0.28)" },
  iconButton: { width: 48, height: 48, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.raised },
  segments: { flexDirection: "row", borderRadius: 22, padding: 4, backgroundColor: t.surface },
  segment: { flex: 1, minHeight: 48, minWidth: 48, borderRadius: 18, paddingHorizontal: 6, paddingVertical: 6, justifyContent: "center" },
  line: { ...CARD, minHeight: 68, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 },
  track: { width: 54, height: 32, borderRadius: 16, padding: 4, justifyContent: "center" },
  knob: { width: 24, height: 24, borderRadius: 12 },
  slider: { ...CARD, paddingTop: 12 },
  sliderTouch: { height: 48, justifyContent: "center", marginHorizontal: 11 },
  rail: { position: "absolute", left: 0, right: 0, height: 6, borderRadius: 3 },
  thumb: { position: "absolute", width: 24, height: 24, marginLeft: -12, borderRadius: 12 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  swatchRing: { padding: 4, borderWidth: 2.5, borderRadius: 26 },
  swatch: { width: 40, height: 40, borderRadius: 20 },
  back: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 60, zIndex: 1 },
  backButton: { borderRadius: 24 },
  input: {
    minHeight: 52,
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 0,
    backgroundColor: t.raised,
    color: t.ink,
    fontFamily: font.text,
    fontSize: 17,
  },
  pad: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
});
