import { SLOTS, christmasFrames, encodeWithin, joinSlides, resizeToSquare, type DecodeOptions, type Frame } from "@idm/core";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { gifById, hasGiphy } from "../giphy";
import { sendPicture, sendSlides, type Picture } from "../job";
import { LitPage, Panel } from "../Panel";
import { readGif, readPicture } from "../pictures";
import { settings } from "../settings";
import {
  addCountdown,
  addDrawing,
  addFiles,
  change,
  closeShow,
  deleteShow,
  isCountdown,
  moveUp,
  newShow,
  openShow,
  page,
  remove,
  show,
  shows,
  slideUri,
  stepBack,
  toggleGif,
  type Show,
} from "../slides";
import { asGif, drawings, loadDrawings } from "../drawings";
import { useValue } from "../store";
import { theme as t, useTablet } from "../theme";
import { Back, Button, IconButton, Row, Segments, T, s } from "../ui";
import { DrawingRows } from "./Draw";
import { Gifs } from "./Gifs";

/** 40 KB is the biggest upload proven on the real display. */
const SLIDE_BUDGET = 48 * 1024;
const JOINED_BUDGET = 96 * 1024;
const BYTES_A_SECOND = 12_500;
const DELAYS = [5, 10, 30, 60, 300].map((value) => ({ value, label: value < 60 ? `${value} s` : `${value / 60} min` }));

const NONE: Frame[] = [];
type Ready = { key: string; picture: Picture } | { key: string; error: string };

const howLong = (n: number) => DELAYS.find((d) => d.value === n)?.label ?? `${n} s`;

/** The saved slideshows, or the one that is open. */
export function Slideshow({ today, back }: { today: Date; back: () => void }) {
  const at = useValue(page);
  const list = useValue(shows);
  const { id } = useValue(show);
  if (at !== "list") return <Editor key={id} today={today} at={at} />;
  return (
    <View style={s.grow}>
      <Back title="Slideshows" onPress={back} />
      <ScrollView contentContainerStyle={c.shows}>
        <View style={s.pad}>
          <Button go title="New slideshow" onPress={newShow} />
        </View>
        {list.length ? (
          list.map((x) => (
            <Row
              key={x.id}
              title={x.name || "Slideshow"}
              detail={`${x.slides.length} picture${x.slides.length === 1 ? "" : "s"}, changing every ${howLong(x.seconds)}`}
              onPress={() => openShow(x)}
            />
          ))
        ) : (
          <T soft style={s.pad}>
            Slideshows you make are kept here, so you can change them and send them again.
          </T>
        )}
      </ScrollView>
    </View>
  );
}

function askDelete(x: Show) {
  Alert.alert(`Delete "${x.name}"?`, "It is removed from this phone. The display keeps showing what was sent.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => deleteShow(x) },
  ]);
}

function Editor({ today, at: where }: { today: Date; at: "edit" | "search" | "draw" }) {
  const tablet = useTablet();
  const window = useWindowDimensions();
  const { size } = useValue(settings);
  const now = useValue(show);
  const drawn = useValue(drawings);
  useEffect(loadDrawings, []);
  const { name, slides, seconds, fill, joined } = now;
  const [done, setDone] = useState<Record<string, Ready>>({});
  const [problem, setProblem] = useState("");
  const [at, setAt] = useState(0);
  const [tries, setTries] = useState(0);
  const giphyIds = slides.flatMap((x) => x.giphy ?? []);
  const cache = useRef(done);
  cache.current = done;
  const keyOf = (countdown: boolean) => `${size} ${countdown ? today.toDateString() : fill}`;

  // One at a time: each may be a large photo or a long GIF.
  useEffect(() => {
    let stale = false;
    void (async () => {
      for (const slide of slides) {
        const uri = slideUri(slide);
        const key = keyOf(isCountdown(slide));
        if (cache.current[slide.id]?.key === key) continue;
        let result: Ready;
        try {
          const how: DecodeOptions = { size, fit: fill ? "cover" : "contain", scaling: "auto", isCancelled: () => stale };
          const frames: Frame[] = uri
            ? (await readPicture(uri, how)).frames
            : slide.giphy
              ? await readGif(await gifById(slide.giphy, giphyIds), how)
              : christmasFrames(today).map((f) => (size === 64 ? f : { ...f, rgba: resizeToSquare(f.rgba, 64, 64, size, "contain", "smooth") }));
          const out = encodeWithin(frames, size, SLIDE_BUDGET);
          result = { key, picture: { name: slide.name, gif: out.gif, frames: out.frames, size } };
        } catch (e) {
          result = { key, error: e instanceof Error ? e.message : String(e) };
        }
        if (stale) return;
        setDone((d) => ({ ...d, [slide.id]: result }));
        await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => {
      stale = true;
    };
  }, [slides, size, fill, today, tries]);

  const ready = slides.map((x) => {
    const r = done[x.id];
    return r?.key === keyOf(isCountdown(x)) ? r : undefined;
  });
  const pictures = ready.flatMap((r) => (r && "picture" in r ? [r.picture] : []));
  const complete = pictures.length === slides.length && slides.length > 0;
  const failed = ready.some((r) => r && "error" in r);
  const current = pictures[at % Math.max(1, pictures.length)];

  useEffect(() => {
    if (pictures.length < 2) return;
    const timer = setTimeout(() => setAt((i) => (i + 1) % pictures.length), seconds * 1000);
    return () => clearTimeout(timer);
  }, [at, pictures.length, seconds]);

  const bytes = useMemo(() => (joined ? JOINED_BUDGET : pictures.reduce((n, p) => n + p.gif.length, 0)), [pictures, joined]);

  async function pick(from: "photos" | "files") {
    setProblem("");
    const room = SLOTS - slides.length;
    try {
      const r =
        from === "photos"
          ? await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              allowsEditing: false,
              quality: 1,
              allowsMultipleSelection: true,
              orderedSelection: true,
              selectionLimit: room,
            })
          : await DocumentPicker.getDocumentAsync({ type: "image/*", copyToCacheDirectory: true, multiple: true });
      const all = (r.assets ?? []).map((a) => ({ name: ("name" in a ? a.name : a.fileName) ?? "Picture", uri: a.uri }));
      if (all.length > room) setProblem(`The display holds ${SLOTS} pictures, so only the first ${room} were added.`);
      if (all.length) await addFiles(all.slice(0, room));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  }

  function go() {
    if (joined) {
      const out = joinSlides(
        pictures.map((p) => p.frames),
        size,
        seconds,
        JOINED_BUDGET,
      );
      void sendPicture({ name: `Slideshow, ${pictures.length} pictures`, gif: out.gif, frames: out.frames, size });
      return;
    }
    Alert.alert("Send the slideshow?", "It replaces everything saved in the display's 12 slots, including pictures from the official app.", [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: () => void sendSlides(pictures, seconds) },
    ]);
  }

  const full = slides.length >= SLOTS;
  const width = Math.max(192, Math.floor(Math.min(tablet ? window.height - 320 : window.height * 0.32, 384) / size) * size);
  const main = (
    <View style={[s.pad, { alignItems: "center", gap: 18 }]}>
      <Panel frames={current?.frames ?? []} size={size} width={width} label={current ? `Preview: ${current.name}` : "Empty preview"} />
      <Button
        go
        title="Send"
        disabled={!complete}
        detail={
          !slides.length
            ? "Add some pictures"
            : failed
              ? "Try again, or remove the one that failed"
              : complete
                ? `${slides.length} picture${slides.length === 1 ? "" : "s"} · ${joined ? "up to " : ""}${Math.ceil(bytes / 1024)} KB · about ${Math.max(1, Math.round(bytes / BYTES_A_SECOND))} s`
                : "Getting pictures ready"
        }
        onPress={go}
        style={{ alignSelf: "stretch" }}
      />
      {giphyIds.length ? <T kind="small">Powered By GIPHY</T> : null}
      {failed ? (
        <Button
          title="Try again"
          onPress={() => {
            setDone((d) => Object.fromEntries(Object.entries(d).filter(([, r]) => "picture" in r)));
            setTries((n) => n + 1);
          }}
        />
      ) : null}
    </View>
  );
  const list = (
    <View>
      <View style={s.pad}>
        <T kind="label" soft>
          Name
        </T>
        <TextInput
          value={name}
          onChangeText={(v) => change({ name: v })}
          maxLength={40}
          selectTextOnFocus
          returnKeyType="done"
          accessibilityLabel="Name"
          selectionColor={t.go}
          style={s.input}
        />
        <T kind="label" soft>
          Change every
        </T>
        <Segments label="Change every" value={seconds} onChange={(v) => change({ seconds: v })} options={DELAYS} />
      </View>
      <View>
        {slides.map((x, i) => {
          const r = ready[i];
          return (
            <Row
              key={x.id}
              title={`${i + 1}. ${x.name}`}
              detail={
                !r
                  ? "Getting ready"
                  : "error" in r
                    ? r.error
                    : `${r.picture.frames.length === 1 ? "Still" : `${r.picture.frames.length} frames`} · ${Math.ceil(r.picture.gif.length / 1024)} KB`
              }
              left={<Panel frames={r && "picture" in r ? r.picture.frames : []} size={size} width={48} still label="" />}
              right={
                <View style={c.actions}>
                  <IconButton icon="arrow-up" label={`Move ${x.name} up`} disabled={i === 0} onPress={() => moveUp(i)} />
                  <IconButton icon="x" label={`Remove ${x.name}`} onPress={() => remove(x)} />
                </View>
              }
            />
          );
        })}
      </View>
      <View style={s.pad}>
        {problem ? (
          <T color={t.bad} accessibilityLiveRegion="polite">
            {problem}
          </T>
        ) : null}
        <View style={c.actions}>
          <Button title="Add photos" disabled={full} onPress={() => void pick("photos")} style={s.grow} />
          <Button title="Add files" disabled={full} onPress={() => void pick("files")} style={s.grow} />
        </View>
        {hasGiphy ? <Button title="Search GIFs" disabled={full} onPress={() => page.set("search")} /> : null}
        {drawn.length ? <Button title="Add a drawing" disabled={full} onPress={() => page.set("draw")} /> : null}
        <Button title="Add Christmas countdown" disabled={full || slides.some(isCountdown)} onPress={addCountdown} />
        <T kind="label" soft>
          Fit
        </T>
        <Segments
          label="Fit"
          value={fill ? "fill" : "whole"}
          onChange={(v) => change({ fill: v === "fill" })}
          options={[
            { value: "fill", label: "Fill" },
            { value: "whole", label: "Whole picture" },
          ]}
        />
        <T kind="label" soft>
          Sent as
        </T>
        <Segments
          label="Sent as"
          value={joined ? "one" : "each"}
          onChange={(v) => change({ joined: v === "one" })}
          options={[
            { value: "each", label: "Separate pictures" },
            { value: "one", label: "One long GIF" },
          ]}
        />
        <T kind="small" soft>
          {joined
            ? "Use this if the display won't change pictures by itself. Long GIFs lose some frames."
            : "The display keeps up to 12 and changes them by itself."}
        </T>
        <T kind="small" soft>
          Changes are saved as you make them.
        </T>
        <Button title="Delete slideshow" onPress={() => askDelete(now)} />
      </View>
    </View>
  );
  if (where === "draw") {
    return (
      <View style={s.grow}>
        <Back title="Add a drawing" onPress={() => stepBack()} />
        <ScrollView contentContainerStyle={c.shows}>
          <DrawingRows
            open={(d) => {
              try {
                addDrawing(d.name || "Drawing", asGif(d));
              } catch {
                setProblem("The drawing could not be added. The phone may be full.");
              }
              stepBack();
            }}
          />
          <T kind="small" soft style={s.pad}>
            The slideshow gets a copy. If you change the drawing later, add it again.
          </T>
        </ScrollView>
      </View>
    );
  }
  if (where === "search") {
    return (
      <Gifs
        picked={giphyIds}
        open={toggleGif}
        back={() => stepBack()}
        footer={
          <View style={s.pad}>
            <Button
              go
              title="Done"
              detail={full ? `${SLOTS} of ${SLOTS}, the slideshow is full` : `${slides.length} of ${SLOTS} in the slideshow`}
              onPress={() => stepBack()}
            />
          </View>
        }
      />
    );
  }
  return (
    <View style={s.grow}>
      <Back title={name || "Slideshow"} detail={`${slides.length} of ${SLOTS}`} onPress={closeShow} />
      {tablet ? (
        <View style={c.panes}>
          <LitPage frames={current?.frames ?? NONE} size={size} width={width}>
            {main}
          </LitPage>
          <ScrollView style={s.grow}>{list}</ScrollView>
        </View>
      ) : (
        <LitPage frames={current?.frames ?? NONE} size={size} width={width}>
          {main}
          {list}
        </LitPage>
      )}
    </View>
  );
}
const c = StyleSheet.create({
  shows: { width: "100%", maxWidth: 640, alignSelf: "center" },
  actions: { flexDirection: "row", gap: 8 },
  panes: { flex: 1, flexDirection: "row" },
});
