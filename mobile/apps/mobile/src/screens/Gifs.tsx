import { GIPHY_QUERY, type GiphyItem, type GiphyKind } from "@idm/core";
import { Image } from "expo-image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { searchGiphy } from "../giphy";
import { font, theme as t } from "../theme";
import { Button, Icon, IconButton, Segments, T, s } from "../ui";

const GAP = 10;

/** GIPHY search. Searches only when asked: a free key allows 100 calls an hour. */
export function Gifs({ open, back, picked, footer }: { open: (item: GiphyItem) => void; back: () => void; picked?: readonly string[]; footer?: ReactNode }) {
  const [width, setWidth] = useState(0);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<GiphyKind>("gifs");
  const [items, setItems] = useState<GiphyItem[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [problem, setProblem] = useState("");
  const [calm, setCalm] = useState(false);
  // Only the newest request may change the list.
  const request = useRef(0);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
  }, []);

  async function load(offset: number) {
    const mine = ++request.current;
    setStatus("loading");
    setProblem("");
    if (offset === 0) {
      setItems([]);
      setNext(null);
    }
    try {
      const page = await searchGiphy(kind, query, offset);
      if (mine !== request.current) return;
      setItems((old) => (offset === 0 ? page.items : [...old, ...page.items]));
      setNext(page.next);
      setStatus("ready");
    } catch (e) {
      if (mine !== request.current) return;
      setProblem(e instanceof Error ? e.message : String(e));
      setStatus("failed");
    }
  }
  useEffect(() => {
    void load(0);
    return () => {
      request.current++;
    };
  }, [kind, query]);

  const room = width - 32;
  const columns = Math.max(3, Math.floor(room / 150));
  const tile = Math.max(0, Math.floor((room - GAP * (columns - 1)) / columns));
  return (
    <View
      style={s.grow}
      onLayout={(e) => {
        // Hidden under Adjust it has no width; keep the last one, so the list stays where it was.
        if (e.nativeEvent.layout.width) setWidth(e.nativeEvent.layout.width);
      }}
    >
      <View style={g.top}>
        <IconButton icon="arrow-left" label="Back" onPress={back} style={s.backButton} />
        <View style={g.box}>
          <Icon name="search" color={t.soft} />
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => setQuery(text.trim())}
            maxLength={GIPHY_QUERY}
            returnKeyType="search"
            placeholder="Search GIFs"
            placeholderTextColor={t.soft}
            accessibilityLabel="Search GIFs"
            selectionColor={t.go}
            style={g.input}
          />
          {text ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => {
                setText("");
                setQuery("");
              }}
              style={g.clear}
            >
              <Icon name="x" color={t.soft} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={g.kinds}>
        <Segments
          label="Kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: "gifs", label: "GIFs" },
            { value: "stickers", label: "Stickers" },
          ]}
        />
      </View>
      {/* Above the list, so the keyboard never covers the credit. */}
      <View style={[s.between, g.credit]}>
        <T kind="label" soft numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1 }}>
          {query ? `Results for "${query}"` : "Trending"}
        </T>
        <T kind="small" style={{ fontFamily: font.mid }}>
          Powered By GIPHY
        </T>
      </View>
      <FlatList
        key={columns}
        data={items}
        extraData={picked}
        numColumns={columns}
        keyExtractor={(x, i) => `${i}-${x.id}`}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={g.list}
        columnWrapperStyle={{ gap: GAP }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (status === "ready" && next !== null) void load(next);
        }}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityState={picked ? { selected: picked.includes(item.id) } : undefined}
            onPress={() => open(item)}
          >
            <Image
              source={{ uri: item.preview }}
              cachePolicy="memory"
              autoplay={!calm}
              contentFit={kind === "stickers" ? "contain" : "cover"}
              style={[g.gif, { width: tile, height: tile }]}
            />
            {picked?.includes(item.id) ? (
              <View style={g.picked}>
                <View style={g.tick}>
                  <Icon name="check" color={t.onGo} />
                </View>
              </View>
            ) : null}
          </Pressable>
        )}
        ListFooterComponent={
          <View style={g.foot} accessibilityLiveRegion="polite">
            {status === "loading" ? <T soft>Loading</T> : null}
            {status === "ready" && !items.length ? <T soft>Nothing found. Try another word.</T> : null}
            {status === "failed" ? (
              <>
                <T color={t.bad}>{problem}</T>
                <Button title="Try again" onPress={() => void load(items.length ? (next ?? 0) : 0)} />
              </>
            ) : null}
          </View>
        }
      />
      {footer}
    </View>
  );
}

const g = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  box: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, borderRadius: 26, backgroundColor: t.raised },
  input: { flex: 1, minHeight: 52, paddingVertical: 0, fontFamily: font.text, fontSize: 17, color: t.ink },
  clear: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  kinds: { paddingHorizontal: 16, paddingBottom: 8 },
  list: { paddingHorizontal: 16, gap: GAP },
  gif: { borderRadius: 20, backgroundColor: t.surface },
  picked: { ...StyleSheet.absoluteFill, borderRadius: 20, borderWidth: 4, borderColor: t.go, alignItems: "flex-end", padding: 6 },
  tick: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: t.go },
  foot: { paddingVertical: 16, gap: 12, alignItems: "center" },
  credit: { paddingHorizontal: 16, paddingBottom: 8 },
});
