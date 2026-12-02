import { base64ToBytes, bytesToBase64, clearSlots, encodeWithin, setBrightness, setEffect, setScreen, setTime, type UploadResult } from "@idm/core";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { connect, disconnect, found, link, log, note, problem, scan, send, upload } from "./src/ble";
import { readPicture } from "./src/pictures";
import { useValue } from "./src/store";
import { TEST_GIF_BASE64 } from "./src/testGif";

/** Phase 0 hardware test: plain on purpose. The designed screens replace this file. */

const SIZES = [16, 32, 64];
const BUDGETS = [24, 48, 200];

function Button({ title, onPress, main, disabled }: { title: string; onPress: () => void; main?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, main && s.main, disabled && { opacity: 0.4 }]}>
      <Text style={s.buttonText}>{title}</Text>
    </Pressable>
  );
}

function outcome(r: UploadResult): string {
  if (r.ok) return r.confirmed ? "Sent. The display confirmed it." : "Sent, not confirmed. Check the display.";
  return { refused: "The display refused this picture.", noSpace: "The display says it has no space.", timeout: "The display stopped answering.", link: `Connection lost. ${r.detail ?? ""}`, cancelled: "Stopped." }[r.reason];
}

function Main() {
  const state = useValue(link);
  const devices = useValue(found);
  const error = useValue(problem);
  const lines = useValue(log);
  const [size, setSize] = useState(64);
  const [budget, setBudget] = useState(48);
  const [source, setSource] = useState<{ name: string; uri: string } | null>(null);
  const [gif, setGif] = useState<{ bytes: Uint8Array; info: string } | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"reading" | "sending" | null>(null);
  const cancelled = useRef(false);

  async function prepare(src: { name: string; uri: string }, sz = size, kb = budget) {
    setSource(src);
    setGif(null);
    setBusy("reading");
    try {
      const t0 = Date.now();
      const { bytes, frames } = await readPicture(src.uri, { size: sz, fit: "contain", scaling: "auto", onProgress: (d, n) => setStatus(`Reading frame ${d} of ${n}`) });
      const t1 = Date.now();
      const out = encodeWithin(frames, sz, kb * 1024);
      const t2 = Date.now();
      note(`${src.name}: ${bytes} bytes, ${frames.length} frames, decode ${t1 - t0} ms, encode ${t2 - t1} ms, out ${out.gif.length} bytes / ${out.frames.length} frames`);
      setGif({ bytes: out.gif, info: `${sz} x ${sz}, ${out.frames.length} of ${frames.length} frames, ${Math.ceil(out.gif.length / 1024)} KB, prepared in ${((t2 - t0) / 1000).toFixed(1)} s` });
      setStatus("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function tree() {
    const file = new File(Paths.cache, "tree.gif");
    file.create({ overwrite: true });
    file.write(base64ToBytes(TEST_GIF_BASE64));
    await prepare({ name: "tree", uri: file.uri });
  }

  async function pick(from: "photos" | "files") {
    try {
      // No editing and full quality: either would turn a GIF into a still.
      const r =
        from === "photos"
          ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 })
          : await DocumentPicker.getDocumentAsync({ type: "image/*", copyToCacheDirectory: true });
      const a = r.assets?.[0];
      if (a) await prepare({ name: ("name" in a ? a.name : a.fileName) ?? "picture", uri: a.uri });
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  }

  async function go(slot?: number) {
    if (!gif) return;
    cancelled.current = false;
    setBusy("sending");
    void activateKeepAwakeAsync("upload");
    try {
      const r = await upload(gif.bytes, (n, total, timed) => setStatus(`Sending ${Math.round((n / total) * 100)}%${timed ? " (slower mode)" : ""}`), () => cancelled.current, slot);
      setStatus(outcome(r));
    } finally {
      void deactivateKeepAwake("upload");
      setBusy(null);
    }
  }

  const connected = state.kind === "connected";
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={s.h1}>Hardware test</Text>
        <Text style={s.text}>
          {connected ? `Connected to ${state.name}` : state.kind === "connecting" ? `Connecting to ${state.name}` : state.kind === "scanning" ? "Looking for displays" : "Not connected"}
        </Text>
        {error && <Text style={s.error}>{error}</Text>}
        {connected ? <Button title="Disconnect" onPress={() => void disconnect()} disabled={busy === "sending"} /> : <Button main={state.kind === "none"} title="Find display" disabled={state.kind !== "none"} onPress={() => void scan()} />}
        {!connected && devices.map((d) => <Button key={d.id} title={`Connect to ${d.name}`} disabled={state.kind === "connecting"} onPress={() => void connect(d)} />)}

        <Text style={s.h2}>1. Choose a GIF or picture</Text>
        <View style={s.row}>
          <Button title="Christmas tree" disabled={!!busy} onPress={() => void tree()} />
          <Button title="Photos" disabled={!!busy} onPress={() => void pick("photos")} />
          <Button title="Files" disabled={!!busy} onPress={() => void pick("files")} />
        </View>
        <View style={s.row}>
          {SIZES.map((v) => (
            <Button key={v} title={`${v === size ? "✓ " : ""}${v} px`} disabled={!!busy} onPress={() => (setSize(v), source && void prepare(source, v))} />
          ))}
        </View>
        <View style={s.row}>
          {BUDGETS.map((v) => (
            <Button key={v} title={`${v === budget ? "✓ " : ""}max ${v} KB`} disabled={!!busy} onPress={() => (setBudget(v), source && void prepare(source, size, v))} />
          ))}
        </View>
        {gif && <Image source={{ uri: `data:image/gif;base64,${bytesToBase64(gif.bytes)}` }} style={s.preview} contentFit="contain" allowDownscaling={false} />}
        {gif && <Text style={s.text}>{gif.info}</Text>}

        <Text style={s.h2}>2. Send it</Text>
        {busy === "sending" ? <Button title="Cancel" onPress={() => (cancelled.current = true)} /> : <Button main title="Send" disabled={!gif || !connected || !!busy} onPress={() => void go()} />}
        <Button title="Save on display (slot 1)" disabled={!gif || !connected || !!busy} onPress={() => void go(0)} />
        <Button
          title="Clear saved pictures"
          disabled={!connected || !!busy}
          onPress={() =>
            Alert.alert("Clear saved pictures?", "Deletes everything in the display's 12 slots, including pictures saved by the official app. This can't be undone.", [
              { text: "Cancel", style: "cancel" },
              { text: "Clear", style: "destructive", onPress: () => void send(clearSlots()) },
            ])
          }
        />
        <Text accessibilityLiveRegion="polite" style={s.text}>
          {status}
        </Text>

        <Text style={s.h2}>3. Other commands</Text>
        <View style={s.row}>
          <Button title="On" disabled={!connected} onPress={() => void send(setScreen(true))} />
          <Button title="Off" disabled={!connected} onPress={() => void send(setScreen(false))} />
          <Button title="Dim" disabled={!connected} onPress={() => void send(setBrightness(20))} />
          <Button title="Bright" disabled={!connected} onPress={() => void send(setBrightness(90))} />
          <Button title="Set time" disabled={!connected} onPress={() => void send(setTime(new Date()))} />
          <Button
            title="Effect"
            disabled={!connected}
            onPress={() =>
              void send(
                setEffect(0, [
                  { r: 255, g: 0, b: 0 },
                  { r: 0, g: 0, b: 255 },
                ]),
              )
            }
          />
        </View>

        <Text style={s.h2}>Log</Text>
        <Button title="Share log" disabled={!lines.length} onPress={() => void Share.share({ message: lines.join("\n") })} />
        <Text selectable style={s.log}>
          {lines.slice(-60).join("\n")}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#D9DFDB" },
  body: { padding: 16, gap: 12, width: "100%", maxWidth: 600, alignSelf: "center" },
  h1: { fontSize: 28, fontWeight: "600", color: "#171B19" },
  h2: { fontSize: 20, fontWeight: "600", color: "#171B19", marginTop: 8 },
  text: { fontSize: 16, color: "#171B19" },
  error: { fontSize: 16, color: "#961F16" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 48, flexGrow: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#171B19", borderRadius: 4 },
  main: { backgroundColor: "#F2B92B" },
  buttonText: { fontSize: 17, fontWeight: "600", color: "#171B19" },
  preview: { width: 256, height: 256, alignSelf: "center", backgroundColor: "#0B0C0C" },
  log: { fontSize: 12, color: "#46504B" },
});
