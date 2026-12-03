import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { BarlowSemiCondensed_600SemiBold } from "@expo-google-fonts/barlow-semi-condensed/600SemiBold";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, BackHandler, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { VIRTUAL, disconnect, link, stopScan } from "./src/ble";
import { cancel, job, lastSent, wantDisplay } from "./src/job";
import { Panel } from "./src/Panel";
import { Adjust } from "./src/screens/Adjust";
import { Create, type Source } from "./src/screens/Create";
import { Display } from "./src/screens/Display";
import { Find } from "./src/screens/Find";
import { Modes } from "./src/screens/Modes";
import { Sending } from "./src/screens/Sending";
import { Slideshow } from "./src/screens/Slideshow";
import { settings } from "./src/settings";
import { useValue } from "./src/store";
import { useTablet, useTheme } from "./src/theme";
import { T, s } from "./src/ui";
import { checkForUpdate, sweepUpdates } from "./src/update";
import { UpdatePrompt } from "./src/UpdatePrompt";

const TABS = ["Create", "Modes", "Display"] as const;
type Tab = (typeof TABS)[number];

/** Which display, its state, and what this phone last sent. Never "now showing": the display can't say. */
function Strip() {
  const t = useTheme();
  const state = useValue(link);
  const last = useValue(lastSent);
  const { device } = useValue(settings);
  const name = state.kind === "connected" || state.kind === "connecting" ? state.name : (device?.name ?? "No display yet");
  const words = { none: "Not connected", scanning: "Searching", connecting: "Connecting", connected: "Connected" }[state.kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${words}`} disabled={state.kind === "connected"} onPress={() => wantDisplay.set(true)} style={[a.strip, { backgroundColor: t.strip, borderColor: t.line }]}>
      <View style={s.grow}>
        <T kind="row" numberOfLines={1}>
          {name}
        </T>
        <T kind="small" soft>
          {state.kind === "connected" ? "■" : "□"} {words}
        </T>
      </View>
      {last ? (
        <>
          <View style={{ alignItems: "flex-end", flexShrink: 1 }}>
            <T kind="small" soft numberOfLines={1}>
              Last sent {last.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </T>
            <T kind="small" numberOfLines={1}>
              {last.label}
            </T>
          </View>
          {last.frames && last.size ? <Panel frames={last.frames} size={last.size} width={40} still label="" /> : null}
        </>
      ) : (
        <T kind="small" soft>
          Nothing sent yet
        </T>
      )}
    </Pressable>
  );
}

function useToday() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const check = () => setToday((d) => (d.toDateString() === new Date().toDateString() ? d : new Date()));
    const timer = setInterval(check, 60_000);
    const sub = AppState.addEventListener("change", check);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}

function Main() {
  const t = useTheme();
  const tablet = useTablet();
  const today = useToday();
  const sending = useValue(job);
  const finding = useValue(wantDisplay);
  const [tab, setTab] = useState<Tab>("Create");
  const [source, setSource] = useState<Source | null>(null);
  const [mode, setMode] = useState<string | null>(null);

  // The display takes one phone at a time, so let go when the app is put away. Send connects again.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (now) => {
      const l = link.get();
      if (now === "background" && l.kind === "connected" && l.id !== VIRTUAL.id && job.get().kind !== "sending") void disconnect();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    sweepUpdates();
    void checkForUpdate();
    const sub = AppState.addEventListener("change", (now) => {
      if (now === "active") void checkForUpdate();
    });
    return () => sub.remove();
  }, []);

  const closeFind = () => {
    void stopScan();
    wantDisplay.set(false);
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sending.kind === "connecting" || sending.kind === "sending") cancel();
      else if (sending.kind !== "idle") job.set({ kind: "idle" });
      else if (finding) closeFind();
      else if (tab === "Create" && source) setSource(null);
      else if (tab === "Modes" && mode) setMode(null);
      else if (tab !== "Create") setTab("Create");
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [sending.kind, finding, tab, source, mode]);

  const cover = sending.kind !== "idle" || finding;
  const nav = (
    <View accessibilityRole="tablist" style={[tablet ? a.rail : a.bar, { borderColor: t.line }]}>
      {TABS.map((name) => (
        <Pressable
          key={name}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === name }}
          onPress={() => {
            // Pressing the open tab goes back to its first page.
            if (tab === name) {
              setSource(null);
              setMode(null);
            }
            setTab(name);
          }}
          style={[a.tab, { backgroundColor: tab === name ? t.ink : "transparent" }]}
        >
          <T kind="row" color={tab === name ? t.wall : t.ink}>
            {name}
          </T>
        </Pressable>
      ))}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.wall }}>
      <Strip />
      {sending.kind !== "idle" ? <Sending state={sending} done={() => setSource(null)} /> : finding ? <Find back={closeFind} /> : null}
      {/* Kept mounted underneath, so Adjust keeps its settings while a picture is sent. */}
      <View style={cover ? { display: "none" } : { flex: 1, flexDirection: tablet ? "row" : "column" }}>
        {tablet ? nav : null}
        <View style={s.grow}>
          {tab === "Create" ? source?.kind === "slideshow" ? <Slideshow today={today} back={() => setSource(null)} /> : source ? <Adjust source={source} today={today} back={() => setSource(null)} /> : <Create open={setSource} today={today} /> : tab === "Modes" ? <Modes mode={mode} setMode={setMode} /> : <Display />}
        </View>
        {tablet ? null : nav}
      </View>
      {cover ? null : <UpdatePrompt />}
    </SafeAreaView>
  );
}

export default function App() {
  const [loaded, failed] = useFonts({ BarlowSemiCondensed_600SemiBold, AtkinsonHyperlegibleNext_400Regular });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Main />
    </SafeAreaProvider>
  );
}

const a = StyleSheet.create({
  strip: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: 1 },
  bar: { flexDirection: "row", gap: 8, padding: 8, borderTopWidth: 1 },
  rail: { width: 104, gap: 8, padding: 8, borderRightWidth: 1 },
  tab: { flexGrow: 1, minHeight: 48, maxHeight: 56, borderRadius: 4, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
});
