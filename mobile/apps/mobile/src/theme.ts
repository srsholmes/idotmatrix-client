import { useWindowDimensions } from "react-native";

/** "Afterglow": a warm, dark room lit by the picture. One theme, day and night. */
export const theme = {
  wall: "#14100D",
  /** Cards and quiet controls. */
  surface: "rgba(255,232,206,0.08)",
  raised: "rgba(255,232,206,0.12)",
  /** Dialogs, which need to hide what is behind them. */
  sheet: "#271F19",
  ink: "#FBF3E9",
  soft: "#CBBDAD",
  line: "rgba(255,232,206,0.2)",
  go: "#F6A623",
  onGo: "#1C1206",
  /** Selected things. */
  pick: "rgba(246,166,35,0.24)",
  onPick: "#FFCB73",
  good: "#8EDBA0",
  bad: "#FFB0A0",
  led: "#0A0807",
};
export const useTablet = () => useWindowDimensions().width >= 700;

export const font = { head: "Outfit_600SemiBold", mid: "Outfit_500Medium", text: "Outfit_400Regular" };
