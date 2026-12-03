import { ScrollView, View, useWindowDimensions } from "react-native";
import { cancel, job, type Failure, type Job } from "../job";
import { LitPanel } from "../Panel";
import { theme as t, useTablet } from "../theme";
import { Button, T, s } from "../ui";

const FAILED: Record<Failure, [string, string]> = {
  refused: [
    "The display refused the picture",
    "Try again. If it keeps happening, try a still picture, or check that the size under Display matches your panel.",
  ],
  noSpace: ["The display has no space for it", "Try a still picture or a shorter GIF."],
  timeout: ["The display stopped answering", "Move closer to the display and try again."],
  link: ["The connection was lost", "Check that the display is plugged in, move closer and try again."],
  cancelled: ["Stopped", ""],
};

/** Covers the app while a picture is on its way, and says how it ended. */
export function Sending({ state, done }: { state: Exclude<Job, { kind: "idle" }>; done: () => void }) {
  const tablet = useTablet();
  const window = useWindowDimensions();
  const { picture } = state;
  const width = Math.max(192, Math.floor(Math.min(window.width - 80, window.height * 0.42, 448) / picture.size) * picture.size);
  const part = state.kind === "sending" ? state.part : state.kind === "connecting" ? 0 : 1;
  const close = () => job.set({ kind: "idle" });
  const title = state.kind === "connecting" ? "Connecting" : state.kind === "sending" ? "Sending" : state.kind === "sent" ? "Sent" : FAILED[state.reason][0];
  return (
    <ScrollView contentContainerStyle={[s.pad, { gap: 16, width: "100%", maxWidth: tablet ? 560 : undefined, alignSelf: "center" }]}>
      <View style={{ zIndex: 1 }}>
        <T kind="title" accessibilityRole="header" accessibilityLiveRegion="polite">
          {title}
        </T>
        <T soft>{state.kind === "sending" && state.step ? `${state.step}: ${picture.name}` : picture.name}</T>
      </View>
      <View style={{ alignSelf: "center", opacity: state.kind === "failed" ? 0.4 : 1 }}>
        <LitPanel frames={picture.frames} size={picture.size} width={width} part={part} still={state.kind !== "sent"} label={picture.name} />
      </View>
      {state.kind === "connecting" || state.kind === "sending" ? (
        <>
          <View style={s.between}>
            <T kind="huge">{Math.round(part * 100)}%</T>
            <T soft>{state.kind === "sending" && state.secondsLeft !== null ? `about ${state.secondsLeft} s left` : ""}</T>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: t.line }}>
            <View style={{ height: 10, borderRadius: 5, width: `${part * 100}%`, backgroundColor: t.go }} />
          </View>
          <T soft>Keep the app open until it finishes.</T>
          <Button title="Cancel" onPress={cancel} />
        </>
      ) : state.kind === "sent" ? (
        <>
          <T>{state.confirmed ? "The display confirmed it." : "Sent, but the display didn't confirm it. Check the display."}</T>
          <Button
            strong
            title="Done"
            onPress={() => {
              close();
              done();
            }}
          />
          <Button title="Back" onPress={close} />
        </>
      ) : (
        <>
          <T>{FAILED[state.reason][1]}</T>
          <Button go title="Send again" onPress={state.again} />
          <Button title="Back" onPress={close} />
        </>
      )}
    </ScrollView>
  );
}
