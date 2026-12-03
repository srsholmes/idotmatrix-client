import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import { VIRTUAL, connect, found, link, problem, scan } from "../ble";
import { useValue } from "../store";
import { useTheme } from "../theme";
import { Back, Button, Row, T, s } from "../ui";

const signal = (rssi: number | null) => (rssi === null ? "" : rssi > -70 ? "Strong signal" : rssi > -85 ? "Fair signal" : "Weak signal");

export function Find({ back }: { back: () => void }) {
  const t = useTheme();
  const state = useValue(link);
  const list = useValue(found);
  const error = useValue(problem);
  useEffect(() => {
    if (link.get().kind === "none") void scan();
  }, []);
  useEffect(() => {
    if (state.kind === "connected") back();
  }, [state.kind]);
  const busy = state.kind === "connecting";
  return (
    <View style={s.grow}>
      <Back title="Find your display" onPress={back} />
      <ScrollView>
        <T style={s.pad}>Plug the display in and stay within a few metres. Close the official iDotMatrix app on other phones.</T>
        <View style={[s.pad, s.between]}>
          <T kind="label" soft>
            Found nearby
          </T>
          <T kind="small" soft accessibilityLiveRegion="polite">
            {state.kind === "scanning" ? "Searching" : busy ? `Connecting to ${state.name}` : ""}
          </T>
        </View>
        {list.map((d) => (
          <Row key={d.id} title={d.name} detail={signal(d.rssi)} right={<Button dark title="Connect" disabled={busy} onPress={() => void connect(d)} />} />
        ))}
        {error ? (
          <T color={t.bad} accessibilityLiveRegion="polite" style={s.pad}>
            {error}
          </T>
        ) : null}
        <View style={s.pad}>
          <Button title="Search again" disabled={state.kind !== "none"} onPress={() => void scan()} />
          <Button title="Use a virtual display" disabled={busy} onPress={() => void connect(VIRTUAL)} />
        </View>
      </ScrollView>
    </View>
  );
}
