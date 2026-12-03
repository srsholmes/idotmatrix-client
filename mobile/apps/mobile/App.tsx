import { Outfit_400Regular } from "@expo-google-fonts/outfit/400Regular";
import { Outfit_500Medium } from "@expo-google-fonts/outfit/500Medium";
import { Outfit_600SemiBold } from "@expo-google-fonts/outfit/600SemiBold";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, BackHandler, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { VIRTUAL, disconnect, link, stopScan } from "./src/ble";
import { drawPage, stepBackDraw } from "./src/drawings";
import { cancel, job, lastSent, wantDisplay } from "./src/job";
import { Panel } from "./src/Panel";
import { Adjust } from "./src/screens/Adjust";
import { Create, type Source } from "./src/screens/Create";
import { Display } from "./src/screens/Display";
import { Draw } from "./src/screens/Draw";
import { Find } from "./src/screens/Find";
import { Gifs } from "./src/screens/Gifs";
import { Modes } from "./src/screens/Modes";
import { Sending } from "./src/screens/Sending";
import { Slideshow } from "./src/screens/Slideshow";
import { settings } from "./src/settings";
import { closeShow, stepBack } from "./src/slides";
import { useValue } from "./src/store";
import { font, theme as t, useTablet } from "./src/theme";
import { Icon, T, s, type IconName } from "./src/ui";
import { checkForUpdate, sweepUpdates } from "./src/update";
import { UpdatePrompt } from "./src/UpdatePrompt";

const TABS = ["Create", "Modes", "Display"] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, IconName> = { Create: "plus-square", Modes: "sliders", Display: "monitor" };

/** Which display, its state, and what this phone last sent. Never "now showing": the display can't say. */
function Strip() {
  const state = useValue(link);
  const last = useValue(lastSent);
  const { device } = useValue(settings);
  const name = state.kind === "connected" || state.kind === "connecting" ? state.name : (device?.name ?? "No display yet");
  const words = { none: "Not connected", scanning: "Searching", connecting: "Connecting", connected: "Connected" }[state.kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${words}`}
      disabled={state.kind === "connected"}
      onPress={() => wantDisplay.set(true)}
      style={a.strip}
    >
      <View style={s.grow}>
        <T kind="row" numberOfLines={1}>
          {name}
        </T>
        <View style={a.state}>
          <View style={[a.dot, { backgroundColor: state.kind === "connected" ? t.good : t.line }]} />
          <T kind="small" color={state.kind === "connected" ? t.good : t.soft}>
            {words}
          </T>
        </View>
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
  const tablet = useTablet();
  const today = useToday();
  const sending = useValue(job);
  const finding = useValue(wantDisplay);
  const [tab, setTab] = useState<Tab>("Create");
  const [source, setSource] = useState<Source | null>(null);
  const [gifs, setGifs] = useState(false);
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

  const closeCreate = () => {
    closeShow();
    stepBackDraw();
    setSource(null);
    setGifs(false);
  };
  const closeFind = () => {
    void stopScan();
    wantDisplay.set(false);
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (sending.kind === "connecting" || sending.kind === "sending") cancel();
      else if (sending.kind !== "idle") job.set({ kind: "idle" });
      else if (finding) closeFind();
      else if (tab === "Create" && source) {
        const inside = source.kind === "slideshow" ? stepBack() : source.kind === "draw" && stepBackDraw();
        if (!inside) setSource(null);
      } else if (tab === "Create" && gifs) setGifs(false);
      else if (tab === "Modes" && mode) setMode(null);
      else if (tab !== "Create") setTab("Create");
      else return false;
      return true;
    });
    return () => sub.remove();
  }, [sending.kind, finding, tab, source, gifs, mode]);

  const drawing = useValue(drawPage) === "edit" && tab === "Create";
  const cover = sending.kind !== "idle" || finding;
  const nav = (
    <View accessibilityRole="tablist" style={tablet ? a.rail : a.bar}>
      {TABS.map((name) => (
        <Pressable
          key={name}
          accessibilityRole="tab"
          accessibilityLabel={name}
          accessibilityState={{ selected: tab === name }}
          onPress={() => {
            // Pressing the open tab goes back to its first page.
            if (tab === name) {
              closeCreate();
              setMode(null);
            }
            setTab(name);
          }}
          style={[a.tab, { backgroundColor: tab === name ? t.pick : "transparent" }]}
        >
          <Icon name={ICONS[name]} color={tab === name ? t.onPick : t.soft} />
          <T kind="small" color={tab === name ? t.onPick : t.soft} style={{ fontFamily: font.mid }}>
            {name}
          </T>
        </Pressable>
      ))}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.wall }}>
      {/* The drawing gets the whole screen. */}
      {drawing && !cover ? null : <Strip />}
      {sending.kind !== "idle" ? <Sending state={sending} done={closeCreate} /> : finding ? <Find back={closeFind} /> : null}
      {/* Kept mounted underneath, so Adjust keeps its settings while a picture is sent. */}
      <View style={cover ? { display: "none" } : { flex: 1, flexDirection: tablet ? "row" : "column" }}>
        {tablet && !drawing ? nav : null}
        <View style={s.grow}>
          {/* Kept under Adjust, so Back returns to the same results. */}
          {tab === "Create" && gifs ? (
            <View style={source ? { display: "none" } : s.grow}>
              <Gifs open={(x) => setSource({ kind: "giphy", name: x.title, url: x.gif })} back={() => setGifs(false)} />
            </View>
          ) : null}
          {tab === "Create" ? (
            source?.kind === "slideshow" ? (
              <Slideshow today={today} back={() => setSource(null)} />
            ) : source?.kind === "draw" ? (
              <Draw back={() => setSource(null)} />
            ) : source ? (
              <Adjust source={source} today={today} back={() => setSource(null)} />
            ) : gifs ? null : (
              <Create open={setSource} search={() => setGifs(true)} today={today} />
            )
          ) : tab === "Modes" ? (
            <Modes mode={mode} setMode={setMode} />
          ) : (
            <Display />
          )}
        </View>
        {tablet || drawing ? null : nav}
      </View>
      {cover ? null : <UpdatePrompt />}
    </SafeAreaView>
  );
}

export default function App() {
  const [loaded, failed] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, ...Feather.font, ...MaterialCommunityIcons.font });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

const a = StyleSheet.create({
  strip: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 12,
    marginVertical: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    backgroundColor: t.surface,
    zIndex: 1,
  },
  state: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bar: { flexDirection: "row", gap: 4, marginHorizontal: 12, marginBottom: 8, marginTop: 4, padding: 5, borderRadius: 28, backgroundColor: t.surface },
  rail: { width: 104, gap: 6, marginLeft: 12, marginBottom: 12, padding: 6, borderRadius: 28, backgroundColor: t.surface, zIndex: 1 },
  tab: { flexGrow: 1, minHeight: 60, maxHeight: 72, gap: 3, borderRadius: 23, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
});
