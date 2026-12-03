import { StyleSheet, View } from "react-native";
import { useValue } from "./store";
import { theme as t } from "./theme";
import { Button, T } from "./ui";
import { install, later, update, type UpdateState } from "./update";

const mb = (n: number) => `${Math.round(n / 1e6)} MB`;

function words(u: Exclude<UpdateState, { kind: "idle" }>): string {
  if (u.kind === "available") return `Version ${u.release.versionName}, ${mb(u.release.bytes)}. Your pictures and settings stay.`;
  if (u.kind === "downloading") return `Downloading ${mb(u.received)} of ${mb(u.release.bytes)}`;
  if (u.kind === "installing") return "Tap Update on the next screen. If Android asks, allow installs from this app.";
  return u.error;
}

export function UpdatePrompt() {
  const u = useValue(update);
  if (u.kind === "idle") return null;
  return (
    <View style={c.scrim} accessibilityViewIsModal>
      <View style={c.card}>
        <T kind="title" accessibilityRole="header">
          Update ready
        </T>
        <T>{words(u)}</T>
        <Button
          go
          title={u.kind === "failed" ? "Try again" : "Update"}
          disabled={u.kind === "downloading" || u.kind === "installing"}
          onPress={() => void install()}
        />
        {u.kind === "available" || u.kind === "failed" ? <Button title="Later" onPress={later} /> : null}
      </View>
    </View>
  );
}

const c = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, zIndex: 2, backgroundColor: "#000A", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 440, gap: 12, padding: 24, borderRadius: 32, backgroundColor: t.sheet },
});
