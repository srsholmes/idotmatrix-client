import {
  black,
  drawText,
  parseHex,
  setClock,
  setCountdown,
  setEffect,
  setFullscreenColor,
  setScoreboard,
  setStopwatch,
  setTime,
  type Frame,
  type Rgb,
} from "@idm/core";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ensureConnected, send } from "../ble";
import { noteMode, wantDisplay } from "../job";
import { LitPage, Panel } from "../Panel";
import { theme as t, useTablet } from "../theme";
import { Back, Button, COLOURS, COLOUR_NAMES, Icon, Row, Segments, Slider, Swatches, T, Toggle, s } from "../ui";

const rgb = (hex: string): Rgb => parseHex(hex) ?? { r: 255, g: 255, b: 255 };
async function go(label: string, ...packets: Uint8Array[]) {
  if (!(await ensureConnected())) return wantDisplay.set(true);
  if (await send(...packets)) noteMode(label);
}
const words = (lines: [text: string, y: number, hex: string, scale: number, centre?: number][]): Frame[] => {
  const rgba = black(64);
  for (const [text, y, hex, scale, centre] of lines) drawText(rgba, 64, text, y, rgb(hex), scale, centre);
  return [{ rgba, delayMs: 100 }];
};
const solid = (hex: string): Frame[] => {
  const rgba = black(64);
  const { r, g, b } = rgb(hex);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([r, g, b], i);
  return [{ rgba, delayMs: 100 }];
};
const stripes = (colours: string[]): Frame[] => {
  const rgba = black(64);
  for (let p = 0; p < 4096; p++) {
    const { r, g, b } = rgb(colours[Math.floor(((p % 64) / 64) * colours.length)] ?? "#FFFFFF");
    rgba.set([r, g, b], p * 4);
  }
  return [{ rgba, delayMs: 100 }];
};
const two = (n: number) => String(n).padStart(2, "0");

function Detail({ frames, children }: { frames: Frame[]; children: ReactNode }) {
  return (
    <LitPage frames={frames} size={64} width={256}>
      <View style={[s.pad, { alignItems: "center" }]}>
        <Panel frames={frames} size={64} width={256} label="Example" />
        <T kind="small" soft>
          Example. The display draws its own version.
        </T>
      </View>
      {children}
    </LitPage>
  );
}

function Clock() {
  const [style, setStyle] = useState(0);
  const [hex, setHex] = useState(COLOURS[0] ?? "#FFFFFF");
  const [showDate, setShowDate] = useState(true);
  const [hour24, setHour24] = useState(true);
  const now = new Date();
  const hours = hour24 ? two(now.getHours()) : String(now.getHours() % 12 || 12);
  const frames = words([
    [`${hours}:${two(now.getMinutes())}`, 20, hex, 3],
    ...(showDate ? ([[`${two(now.getDate())}-${two(now.getMonth() + 1)}`, 44, hex, 2]] as [string, number, string, number][]) : []),
  ]);
  return (
    <Detail frames={frames}>
      <View style={s.pad}>
        <T kind="label" soft>
          Style
        </T>
        {[0, 4].map((from) => (
          <Segments
            key={from}
            label="Clock style"
            value={style}
            onChange={setStyle}
            options={[0, 1, 2, 3].map((i) => ({ value: from + i, label: String(from + i + 1) }))}
          />
        ))}
        <T kind="label" soft>
          Colour
        </T>
        <Swatches value={hex} onChange={setHex} />
      </View>
      <Toggle label="Show the date" value={showDate} onChange={setShowDate} />
      <Toggle label="24-hour clock" value={hour24} onChange={setHour24} />
      <View style={s.pad}>
        <T soft>This also sets the display's time from this device.</T>
        <Button go title="Send clock" onPress={() => void go("Clock", setTime(new Date()), setClock({ style, color: rgb(hex), showDate, hour24 }))} />
      </View>
    </Detail>
  );
}

const EFFECTS = ["Horizontal rainbow", "Random pixels", "Random white", "Vertical rainbow", "Diagonal right", "Diagonal left", "Random coloured"];
function Effects() {
  const [style, setStyle] = useState(0);
  const [colours, setColours] = useState(["#FF3C32", "#FFC83C", "#3C8CFF"]);
  const toggle = (hex: string) => setColours((c) => (c.includes(hex) ? (c.length > 2 ? c.filter((v) => v !== hex) : c) : c.length < 7 ? [...c, hex] : c));
  return (
    <Detail frames={stripes(colours)}>
      {EFFECTS.map((name, i) => (
        <Row
          key={name}
          title={name}
          selected={i === style}
          right={i === style ? <Icon name="check" color={t.onPick} /> : <View />}
          onPress={() => setStyle(i)}
        />
      ))}
      <View style={s.pad}>
        <T kind="label" soft>
          Colours, 2 to 7
        </T>
        <View style={m.chips}>
          {COLOURS.map((hex, i) => (
            <View key={hex} style={{ borderWidth: 2.5, padding: 3, borderRadius: 30, borderColor: colours.includes(hex) ? t.ink : "transparent" }}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={COLOUR_NAMES[i]}
                accessibilityState={{ checked: colours.includes(hex) }}
                onPress={() => toggle(hex)}
                style={[m.chip, { backgroundColor: hex }]}
              >
                {colours.includes(hex) ? <Icon name="check" color={t.onGo} /> : null}
              </Pressable>
            </View>
          ))}
        </View>
        <Button go title="Send effect" onPress={() => void go("Effect", setEffect(style, colours.map(rgb)))} />
      </View>
    </Detail>
  );
}

function Colour() {
  const [c, setC] = useState({ r: 255, g: 120, b: 60 });
  const hex = `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  return (
    <Detail frames={solid(hex)}>
      <View style={s.pad}>
        <Swatches value={hex} onChange={(v) => setC(rgb(v))} />
      </View>
      {(["r", "g", "b"] as const).map((k) => (
        <Slider key={k} label={{ r: "Red", g: "Green", b: "Blue" }[k]} min={0} max={255} value={c[k]} onDone={(v) => setC({ ...c, [k]: v })} />
      ))}
      <View style={s.pad}>
        <Button go title="Send colour" onPress={() => void go("Colour", setFullscreenColor(c))} />
      </View>
    </Detail>
  );
}

function Countdown() {
  const [minutes, setMinutes] = useState(5);
  const [seconds, setSeconds] = useState(0);
  const act = (a: Parameters<typeof setCountdown>[0]) => void go("Countdown", setCountdown(a, minutes, seconds));
  return (
    <Detail frames={words([[`${two(minutes)}:${two(seconds)}`, 24, "#FF8C28", 3]])}>
      <Slider label="Minutes" min={0} max={99} value={minutes} onDone={setMinutes} />
      <Slider label="Seconds" min={0} max={59} value={seconds} onDone={setSeconds} />
      <View style={s.pad}>
        <Button go title="Start" disabled={!minutes && !seconds} onPress={() => act("start")} />
        <Button title="Pause" onPress={() => act("pause")} />
        <Button title="Restart" onPress={() => act("restart")} />
        <Button title="Stop" onPress={() => act("disable")} />
      </View>
    </Detail>
  );
}

function Stopwatch() {
  const act = (a: Parameters<typeof setStopwatch>[0]) => void go("Stopwatch", setStopwatch(a));
  return (
    <Detail frames={words([["00:00", 24, "#46DC64", 3]])}>
      <View style={s.pad}>
        <Button go title="Start" onPress={() => act("start")} />
        <Button title="Pause" onPress={() => act("pause")} />
        <Button title="Continue" onPress={() => act("continue")} />
        <Button title="Reset" onPress={() => act("reset")} />
      </View>
    </Detail>
  );
}

function Scoreboard() {
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const change = (a: number, b: number) => {
    const next: [number, number] = [Math.min(999, Math.max(0, a)), Math.min(999, Math.max(0, b))];
    setScore(next);
    void go("Scoreboard", setScoreboard(...next));
  };
  const [a, b] = score;
  const big = a > 99 || b > 99 ? 2 : 3;
  return (
    <Detail
      frames={words([
        [String(a), 24, "#FF3C32", big, 16],
        [String(b), 24, "#3C8CFF", big, 48],
      ])}
    >
      <View style={[s.pad, { flexDirection: "row", gap: 16 }]}>
        {(["Left", "Right"] as const).map((side, i) => (
          <View key={side} style={[s.grow, { gap: 10 }]}>
            <View style={s.between}>
              <T kind="row">{side}</T>
              <T kind="huge">{score[i]}</T>
            </View>
            <Button strong title={`${side} +1`} onPress={() => (i ? change(a, b + 1) : change(a + 1, b))} style={{ minHeight: 88 }} />
            <Button title={`${side} −1`} onPress={() => (i ? change(a, b - 1) : change(a - 1, b))} />
          </View>
        ))}
      </View>
      <View style={s.pad}>
        <Button title="Reset to 0 – 0" onPress={() => change(0, 0)} />
        <T soft>Each tap updates the display.</T>
      </View>
    </Detail>
  );
}

const MODES = [
  { id: "clock", title: "Clock", detail: "Time, and the date if you like", Screen: Clock, thumb: () => words([["18:45", 24, "#FFE6BE", 3]]) },
  { id: "effects", title: "Effects", detail: "Moving colour patterns", Screen: Effects, thumb: () => stripes(COLOURS.slice(2)) },
  { id: "colour", title: "Colour", detail: "The whole display in one colour", Screen: Colour, thumb: () => solid("#FF783C") },
  { id: "countdown", title: "Countdown", detail: "Counts down to zero", Screen: Countdown, thumb: () => words([["04:59", 24, "#FF8C28", 3]]) },
  { id: "stopwatch", title: "Stopwatch", detail: "Counts up from zero", Screen: Stopwatch, thumb: () => words([["00:42", 24, "#46DC64", 3]]) },
  {
    id: "scoreboard",
    title: "Scoreboard",
    detail: "Two scores in big numbers",
    Screen: Scoreboard,
    thumb: () =>
      words([
        ["3", 20, "#FF3C32", 5, 16],
        ["2", 20, "#3C8CFF", 5, 48],
      ]),
  },
] as const;

export function Modes({ mode, setMode }: { mode: string | null; setMode: (m: string | null) => void }) {
  const tablet = useTablet();
  const thumbs = useMemo(() => MODES.map((x) => x.thumb()), []);
  const current = MODES.find((x) => x.id === mode) ?? (tablet ? MODES[0] : null);
  const list = (
    <ScrollView style={tablet ? m.left : undefined}>
      <View style={[s.pad, { gap: 2 }]}>
        <T kind="title" accessibilityRole="header">
          Modes
        </T>
        <T soft>Built into the display. Nothing to upload.</T>
      </View>
      <View>
        {MODES.map((x, i) => (
          <Row
            key={x.id}
            title={x.title}
            detail={x.detail}
            selected={tablet && x === current}
            left={<Panel frames={thumbs[i] ?? []} size={64} width={48} still label="" />}
            onPress={() => setMode(x.id)}
          />
        ))}
      </View>
    </ScrollView>
  );
  if (!current) return list;
  if (!tablet) {
    return (
      <View style={s.grow}>
        <Back title={current.title} onPress={() => setMode(null)} />
        <current.Screen />
      </View>
    );
  }
  return (
    <View style={m.panes}>
      {list}
      <View style={s.grow}>
        <current.Screen key={current.id} />
      </View>
    </View>
  );
}
const m = StyleSheet.create({
  chip: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  panes: { flex: 1, flexDirection: "row" },
  left: { flexGrow: 0, width: 360 },
});
