import { useColorScheme, useWindowDimensions } from "react-native";

const light = { wall: "#D9DFDB", strip: "#CFD6D2", ink: "#171B19", soft: "#46504B", line: "#BEC7C2", field: "#E6EBE8", go: "#F2B92B", onGo: "#171B19", bad: "#961F16" };
const dark: typeof light = { wall: "#343D39", strip: "#2C3431", ink: "#F0F3F1", soft: "#BAC4BF", line: "#4B5651", field: "#3E4844", go: "#F2B92B", onGo: "#171B19", bad: "#FFB0A6" };
export type Theme = typeof light;

export const useTheme = () => (useColorScheme() === "dark" ? dark : light);
export const useTablet = () => useWindowDimensions().width >= 700;

export const font = { head: "BarlowSemiCondensed_600SemiBold", text: "AtkinsonHyperlegibleNext_400Regular" };
