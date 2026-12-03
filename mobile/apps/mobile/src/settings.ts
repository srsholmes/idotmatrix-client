import { File, Paths } from "expo-file-system";
import { observable } from "./store";

/** Small settings kept between launches in one JSON file. */
export interface Settings {
  device: { id: string; name: string } | null;
  size: 16 | 32 | 64;
  brightness: number;
  speed: number;
  /** versionCode put off with Later. */
  skippedUpdate: number | null;
}
const DEFAULTS: Settings = { device: null, size: 64, brightness: 80, speed: 128, skippedUpdate: null };
const file = new File(Paths.document, "settings.json");

function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(file.textSync()) as Partial<Settings>) };
  } catch {
    return DEFAULTS;
  }
}

export const settings = observable<Settings>(load());

export function saveSettings(change: Partial<Settings>) {
  settings.update((s) => ({ ...s, ...change }));
  try {
    file.create({ overwrite: true });
    file.write(JSON.stringify(settings.get()));
  } catch {
    // Losing a setting is not worth interrupting anyone for.
  }
}
