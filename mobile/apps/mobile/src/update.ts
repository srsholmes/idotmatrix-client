import { APP_APK_PATH, APP_RELEASE_PATH, parseAppRelease, shouldOfferUpdate, type AppRelease } from "@idm/core";
import * as Application from "expo-application";
import { DownloadTask, File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";
import { saveSettings, settings } from "./settings";
import { observable } from "./store";

/**
 * In-app updates, from the LEGO MOCs app. The app asks the update server
 * (apps/server) for its newest APK; Update downloads it and opens Android's
 * installer, which always asks before installing. Away from home nothing
 * answers and nothing shows.
 */
type Offer = { release: AppRelease; server: string };
export type UpdateState =
  | { kind: "idle" }
  | ({ kind: "available" } & Offer)
  | ({ kind: "downloading"; received: number } & Offer)
  | ({ kind: "installing" } & Offer)
  | ({ kind: "failed"; error: string } & Offer);
export const update = observable<UpdateState>({ kind: "idle" });

const SERVERS = (process.env.EXPO_PUBLIC_UPDATE_URLS ?? "").split(",").filter(Boolean);
const EVERY_MS = 10 * 60_000;
let checkedAt = 0;

function installedCode(): number | null {
  const n = Number(Application.nativeBuildVersion);
  return Platform.OS === "android" && Number.isInteger(n) && n > 0 ? n : null;
}
export const versionLabel = `${Application.nativeApplicationVersion ?? "?"} (${Application.nativeBuildVersion ?? "?"})`;
export const canUpdate = Platform.OS === "android" && SERVERS.length > 0;

async function ask(server: string): Promise<Offer | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 5000);
  try {
    const res = await fetch(server + APP_RELEASE_PATH, { signal: stop.signal });
    const release = res.ok ? parseAppRelease(await res.json()) : null;
    return release && { release, server };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** `manual` also offers a build that was put off with Later. */
export async function checkForUpdate(manual = false): Promise<"newer" | "current" | "unknown"> {
  const now = update.get().kind;
  if (now === "downloading" || now === "installing") return "newer";
  const installed = installedCode();
  if (!canUpdate || installed === null || (!manual && Date.now() - checkedAt < EVERY_MS)) return "unknown";
  checkedAt = Date.now();
  const offer = (await Promise.all(SERVERS.map(ask))).find((o) => o !== null);
  if (!offer) {
    checkedAt = 0;
    return "unknown";
  }
  if (shouldOfferUpdate(installed, offer.release, manual ? null : settings.get().skippedUpdate)) update.set({ kind: "available", ...offer });
  return offer.release.versionCode > installed ? "newer" : "current";
}

export function later() {
  const u = update.get();
  if (u.kind === "idle") return;
  saveSettings({ skippedUpdate: u.release.versionCode });
  update.set({ kind: "idle" });
}

export async function install() {
  const u = update.get();
  if (u.kind !== "available" && u.kind !== "failed") return;
  const { release, server } = u;
  const file = new File(Paths.cache, `idotmatrix-${release.versionCode}.apk`);
  try {
    if (!file.exists || file.size !== release.bytes) {
      if (file.exists) file.delete();
      update.set({ kind: "downloading", release, server, received: 0 });
      let last = 0;
      const task = new DownloadTask(server + APP_APK_PATH, file, {
        onProgress: ({ bytesWritten }: { bytesWritten: number }) => {
          if (Date.now() - last < 250) return;
          last = Date.now();
          update.set({ kind: "downloading", release, server, received: bytesWritten });
        },
      });
      await task.downloadAsync();
      if (new File(file.uri).size !== release.bytes) {
        if (file.exists) file.delete();
        throw new Error("incomplete");
      }
    }
  } catch {
    update.set({ kind: "failed", release, server, error: "The update didn't download. Try again on the home Wi-Fi." });
    return;
  }
  try {
    update.set({ kind: "installing", release, server });
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data: file.contentUri, type: "application/vnd.android.package-archive", flags: 1 });
    // Still here: the installer was closed. A finished update restarts the app.
    update.set({ kind: "available", release, server });
  } catch {
    update.set({ kind: "failed", release, server, error: "Android's installer didn't open. Try again." });
  }
}

/** Delete downloads that are installed by now. */
export function sweepUpdates() {
  const installed = installedCode();
  if (installed === null) return;
  try {
    for (const f of Paths.cache.list()) {
      const code = /^idotmatrix-(\d+)\.apk$/.exec(f.name)?.[1];
      if (code && Number(code) <= installed && f instanceof File) f.delete();
    }
  } catch {
    // Only costs cache space.
  }
}
