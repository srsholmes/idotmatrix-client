import { christmasFrames, countdownText } from "@idm/core";
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Panel } from "../Panel";
import { hasGiphy } from "../giphy";
import { recents, sourceUri, thumbUri } from "../recents";
import { useValue } from "../store";
import { theme as t, useTablet } from "../theme";
import { Icon, Row, T, s } from "../ui";

export type Source =
  { kind: "file"; name: string; uri: string } | { kind: "giphy"; name: string; url: string } | { kind: "christmas" } | { kind: "slideshow" } | { kind: "draw" };

export function Create({ open, search, today }: { open: (s: Source) => void; search: () => void; today: Date }) {
  const tablet = useTablet();
  const list = useValue(recents);
  const [problem, setProblem] = useState("");
  const tree = useMemo(() => christmasFrames(today).slice(0, 1), [today]);

  async function pick(from: "photos" | "files") {
    setProblem("");
    try {
      // No editing and full quality: either would turn a GIF into a still.
      const r =
        from === "photos"
          ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 })
          : await DocumentPicker.getDocumentAsync({ type: "image/*", copyToCacheDirectory: true });
      const a = r.assets?.[0];
      if (a) open({ kind: "file", name: ("name" in a ? a.name : a.fileName) ?? "Picture", uri: a.uri });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  }

  const sources = (
    <View>
      <T kind="title" accessibilityRole="header" style={c.title}>
        Create
      </T>
      {hasGiphy ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Search GIFs" onPress={search} style={c.search}>
          <Icon name="search" color={t.soft} />
          <T soft>Search GIFs</T>
        </Pressable>
      ) : null}
      <View>
        <Row title="Photos" detail="GIFs and pictures from your gallery" onPress={() => void pick("photos")} />
        <Row title="Files" detail="GIF, PNG or JPG saved on this device" onPress={() => void pick("files")} />
        <Row
          title="Christmas countdown"
          detail={`Today: ${countdownText(today).toLowerCase()}`}
          left={<Panel frames={tree} size={64} width={48} still label="Christmas tree" />}
          onPress={() => open({ kind: "christmas" })}
        />
        <Row title="Draw" detail="Pixel art and small animations" onPress={() => open({ kind: "draw" })} />
        <Row title="Slideshow" detail="Several pictures or GIFs, one after another" onPress={() => open({ kind: "slideshow" })} />
      </View>
      {problem ? (
        <T color={t.bad} accessibilityLiveRegion="polite" style={s.pad}>
          {problem}
        </T>
      ) : null}
    </View>
  );
  const recent = (
    <View style={s.pad}>
      <T kind="label" soft accessibilityRole="header">
        Recent
      </T>
      {list.length ? (
        <View style={c.grid}>
          {list.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${r.name}, sent before`}
              onPress={() => open({ kind: "file", name: r.name, uri: sourceUri(r) })}
              style={c.tile}
            >
              <Image source={{ uri: thumbUri(r) }} style={c.thumb} contentFit="contain" allowDownscaling={false} />
              <T kind="small" soft numberOfLines={1}>
                {r.name}
              </T>
            </Pressable>
          ))}
        </View>
      ) : (
        <T soft>Pictures you send will be kept here.</T>
      )}
    </View>
  );
  if (!tablet) {
    return (
      <ScrollView>
        {sources}
        {recent}
      </ScrollView>
    );
  }
  return (
    <View style={c.panes}>
      <ScrollView style={c.left}>{sources}</ScrollView>
      <ScrollView style={s.grow}>{recent}</ScrollView>
    </View>
  );
}

const c = StyleSheet.create({
  title: { paddingHorizontal: 16, paddingVertical: 12 },
  search: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 18,
    borderRadius: 28,
    backgroundColor: t.raised,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { width: 96, gap: 4 },
  thumb: { width: 96, height: 96, borderRadius: 22, backgroundColor: t.led },
  panes: { flex: 1, flexDirection: "row" },
  left: { flexGrow: 0, width: 360 },
});
