import {
  CENTRE,
  UNCHANGED,
  adjustFrames,
  christmasFrames,
  encodeWithin,
  resizeToSquare,
  type Adjust as Look,
  type Crop,
  type DecodeOptions,
  type Frame,
  type Scaling,
} from "@idm/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { note } from "../ble";
import { sendPicture } from "../job";
import { LitPage, Panel } from "../Panel";
import { fetchGif } from "../giphy";
import { readGif, readPicture } from "../pictures";
import { remember } from "../recents";
import { settings } from "../settings";
import { useValue } from "../store";
import { theme as t, useTablet } from "../theme";
import { Back, Button, Segments, Slider, T, Toggle, s } from "../ui";
import type { Source } from "./Create";

/** 40 KB is proven on the real display and takes about 3 s. Above this, frames are dropped evenly. */
const BUDGET = 96 * 1024;
const BYTES_A_SECOND = 12_500;
const NONE: Frame[] = [];
type FitChoice = "contain" | "cover" | "crop";

export function Adjust({ source, today, back }: { source: Exclude<Source, { kind: "slideshow" | "draw" }>; today: Date; back: () => void }) {
  const tablet = useTablet();
  const window = useWindowDimensions();
  const { size } = useValue(settings);
  const [fit, setFit] = useState<FitChoice>("contain");
  const [scaling, setScaling] = useState<Scaling>("auto");
  const [crop, setCrop] = useState<Crop>(CENTRE);
  const [look, setLook] = useState<Look>(UNCHANGED);
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [status, setStatus] = useState("Reading");
  const christmas = source.kind === "christmas";
  // Downloaded once, however often the fit or crop changes.
  const download = useRef<{ url: string; bytes: Uint8Array } | null>(null);
  const name = christmas ? "Christmas countdown" : source.name;

  useEffect(() => {
    let stale = false;
    setStatus("Reading");
    const read = async () => {
      if (source.kind === "christmas") {
        const full = christmasFrames(today);
        return size === 64 ? full : full.map((f) => ({ ...f, rgba: resizeToSquare(f.rgba, 64, 64, size, "contain", "smooth") }));
      }
      const how: DecodeOptions = {
        size,
        fit: fit === "contain" ? "contain" : "cover",
        scaling,
        crop: fit === "crop" ? crop : CENTRE,
        onProgress: (d, n) => !stale && setStatus(`Reading frame ${d} of ${n}`),
        isCancelled: () => stale,
      };
      if (source.kind === "file") return (await readPicture(source.uri, how)).frames;
      if (download.current?.url !== source.url) download.current = { url: source.url, bytes: await fetchGif(source.url) };
      return readGif(download.current.bytes, how);
    };
    read().then(
      (f) => {
        if (stale) return;
        setFrames(f);
        setStatus("");
      },
      (e) => {
        if (stale) return;
        setFrames(null);
        setStatus(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      stale = true;
    };
  }, [source, size, fit, scaling, crop, today]);

  const out = useMemo(() => {
    // A size change re-reads the picture; never encode old frames at the new size.
    if (!frames || frames[0]?.rgba.length !== size * size * 4) return null;
    return encodeWithin(adjustFrames(frames, size, look), size, BUDGET);
  }, [frames, look, size]);

  const ready = !!out && !status;
  const detail = out
    ? `${out.frames.length} frame${out.frames.length === 1 ? "" : "s"} · ${Math.ceil(out.gif.length / 1024)} KB · about ${Math.max(1, Math.round(out.gif.length / BYTES_A_SECOND))} s`
    : "";
  async function go() {
    if (!out) return;
    note(`${name}: ${out.frames.length} frames, ${out.gif.length} bytes, ${size} px`);
    const sent = await sendPicture({ name, gif: out.gif, frames: out.frames, size });
    if (sent && source.kind === "file") remember(name, source.uri, out.gif);
  }

  const room = tablet ? Math.min(window.height - 300, (window.width - 100) / 2 - 60) : Math.min(window.width - 80, window.height * 0.42);
  const width = Math.max(192, Math.floor(room / size) * size);
  const live = useRef({ crop, width, dragging: fit === "crop" });
  live.current = { crop, width, dragging: fit === "crop" };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => live.current.dragging,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        const c = live.current.crop;
        const move = (at: number, by: number) => Math.min(1, Math.max(0, at - by / live.current.width));
        setCrop({ ...c, x: move(c.x, g.dx), y: move(c.y, g.dy) });
      },
    }),
  ).current;

  const preview = (
    <View style={[s.pad, a.preview]}>
      <View {...pan.panHandlers}>
        <Panel frames={out?.frames ?? []} size={size} width={width} label={`Preview of ${name}`} />
      </View>
      {status ? (
        <T accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>
          {status}
        </T>
      ) : null}
      <Button go title="Send" detail={detail} disabled={!ready} onPress={() => void go()} style={{ alignSelf: "stretch" }} />
      {source.kind === "giphy" ? <T kind="small">Powered By GIPHY</T> : null}
    </View>
  );
  const choices = (
    <View>
      {christmas ? (
        <T soft style={s.pad}>
          The number is today's. Send it again tomorrow to update it.
          {size === 64 ? "" : " The words need a 64 px display to be readable."}
        </T>
      ) : (
        <View style={s.pad}>
          <T kind="label" soft>
            Fit
          </T>
          <Segments
            label="Fit"
            value={fit}
            onChange={setFit}
            options={[
              { value: "contain", label: "Whole picture" },
              { value: "cover", label: "Fill" },
              { value: "crop", label: "Crop" },
            ]}
          />
          {fit === "crop" ? (
            <T kind="small" soft>
              Drag the picture to choose the part that shows.
            </T>
          ) : null}
          <T kind="label" soft>
            Scaling
          </T>
          <Segments
            label="Scaling"
            value={scaling}
            onChange={setScaling}
            options={[
              { value: "auto", label: "Auto" },
              { value: "smooth", label: "Smooth" },
              { value: "nearest", label: "Pixel art" },
            ]}
          />
        </View>
      )}
      {fit === "crop" ? (
        <Slider
          label="Zoom"
          min={10}
          max={40}
          value={crop.zoom * 10}
          show={(v) => `${(v / 10).toFixed(1)}×`}
          onDone={(v) => setCrop({ ...crop, zoom: v / 10 })}
        />
      ) : null}
      {(["brightness", "contrast", "saturation"] as const).map((k) => (
        <Slider
          key={k}
          label={k[0]?.toUpperCase() + k.slice(1)}
          min={-100}
          max={100}
          value={look[k]}
          show={(v) => (v === 0 ? "Unchanged" : v > 0 ? `+${v}` : String(v))}
          onDone={(v) => setLook({ ...look, [k]: Math.abs(v) < 6 ? 0 : v })}
        />
      ))}
      <Toggle label="Dithering" value={look.dither} onChange={(dither) => setLook({ ...look, dither })} />
    </View>
  );
  return (
    <View style={s.grow}>
      <Back title="Adjust" detail={name} onPress={back} />
      {tablet ? (
        <View style={a.panes}>
          <LitPage frames={out?.frames ?? NONE} size={size} width={width}>
            {preview}
          </LitPage>
          <ScrollView style={s.grow}>{choices}</ScrollView>
        </View>
      ) : (
        <LitPage frames={out?.frames ?? NONE} size={size} width={width}>
          {preview}
          {choices}
        </LitPage>
      )}
    </View>
  );
}
const a = StyleSheet.create({ preview: { alignItems: "center", gap: 18 }, panes: { flex: 1, flexDirection: "row" } });
