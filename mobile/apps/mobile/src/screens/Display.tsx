import { flipScreen, freezeScreen, resetDevice, setBrightness, setScreen, setSpeed, setTime, setTimeIndicator } from "@idm/core";
import { Alert, ScrollView, Share, View } from "react-native";
import { disconnect, ensureConnected, link, log, problem, send } from "../ble";
import { wantDisplay } from "../job";
import { saveSettings, settings } from "../settings";
import { useValue } from "../store";
import { theme as t } from "../theme";
import { Button, Row, Segments, Slider, T, s } from "../ui";
import { canUpdate, checkForUpdate, versionLabel } from "../update";

const go = async (...packets: Uint8Array[]) => {
  if (!(await ensureConnected())) return wantDisplay.set(true);
  await send(...packets);
};

/** The display cannot report its state, so these are plain actions, not switches. */
function Pair({ a, b }: { a: [string, () => void]; b: [string, () => void] }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Button title={a[0]} onPress={a[1]} />
      <Button title={b[0]} onPress={b[1]} />
    </View>
  );
}

export function Display() {
  const state = useValue(link);
  const set = useValue(settings);
  const error = useValue(problem);
  const connected = state.kind === "connected";
  return (
    <ScrollView contentContainerStyle={{ width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <View style={s.pad}>
        <T kind="title" accessibilityRole="header">
          Display
        </T>
        <T soft>{connected ? `Connected to ${state.name}` : set.device ? `Last used: ${set.device.name}` : "No display yet"}</T>
        {error ? (
          <T color={t.bad} accessibilityLiveRegion="polite">
            {error}
          </T>
        ) : null}
        {connected ? (
          <Button title="Disconnect" onPress={() => void disconnect()} />
        ) : (
          <Button strong title="Find display" onPress={() => wantDisplay.set(true)} />
        )}
      </View>
      <View>
        <Row title="Power" right={<Pair a={["On", () => void go(setScreen(true))]} b={["Off", () => void go(setScreen(false))]} />} />
        <Slider
          label="Brightness"
          min={5}
          max={100}
          value={set.brightness}
          show={(v) => `${v}%`}
          onDone={(brightness) => {
            saveSettings({ brightness });
            void go(setBrightness(brightness));
          }}
        />
        <Row
          title="Panel size"
          right={
            <View style={{ width: 200 }}>
              <Segments
                label="Panel size"
                value={set.size}
                onChange={(size) => saveSettings({ size })}
                options={([16, 32, 64] as const).map((value) => ({ value, label: String(value) }))}
              />
            </View>
          }
        />
        <Row title="Upside down" right={<Pair a={["Normal", () => void go(flipScreen(false))]} b={["Flip", () => void go(flipScreen(true))]} />} />
        <Row title="Freeze" detail="Press again to carry on" right={<Button title="Freeze" onPress={() => void go(freezeScreen())} />} />
        <Slider
          label="Animation speed"
          min={0}
          max={255}
          value={set.speed}
          onDone={(speed) => {
            saveSettings({ speed });
            void go(setSpeed(speed));
          }}
        />
        <Row title="Set time" detail="Copies this device's time" right={<Button title="Set now" onPress={() => void go(setTime(new Date()))} />} />
        <Row title="Time indicator" right={<Pair a={["On", () => void go(setTimeIndicator(true))]} b={["Off", () => void go(setTimeIndicator(false))]} />} />
        <Row
          title="Reset display"
          detail="Back to its own defaults"
          right={
            <Button
              title="Reset"
              onPress={() =>
                Alert.alert("Reset the display?", "It goes back to its own defaults and replays its start-up picture.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reset", style: "destructive", onPress: () => void go(...resetDevice()) },
                ])
              }
            />
          }
        />
        <Row
          title="App version"
          detail={versionLabel}
          right={
            canUpdate ? (
              <Button
                title="Check for update"
                onPress={() =>
                  void checkForUpdate(true).then((r) => {
                    if (r === "current") Alert.alert("Up to date", "This is the newest version.");
                    if (r === "unknown") Alert.alert("Couldn't check", "Try again on the home Wi-Fi.");
                  })
                }
              />
            ) : null
          }
        />
        <Row
          title="Bluetooth log"
          detail="For finding problems"
          right={<Button title="Share" onPress={() => void Share.share({ message: log.get().join("\n") || "Nothing logged yet." })} />}
        />
      </View>
    </ScrollView>
  );
}
