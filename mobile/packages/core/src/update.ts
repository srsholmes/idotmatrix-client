// In-app updates, from the LEGO MOCs app: the update server (apps/server) publishes
// its newest APK, and the app offers it when its versionCode is higher.

/** The newest APK the server has (mobile/apps/server/data/latest.json). */
export interface AppRelease {
  /** Android versionCode baked into the APK; higher = newer. */
  versionCode: number;
  /** Human label, e.g. "0.1.0 (29412345)". */
  versionName: string;
  /** ISO time the APK was built. */
  builtAt: string;
  /** APK size in bytes. */
  bytes: number;
  /** sha256 of the APK, hex. */
  sha256: string;
  /** git commit + subject it was built from. */
  commit?: string;
  notes?: string;
}

export const APP_RELEASE_PATH = "/api/app";
export const APP_APK_PATH = "/app/latest.apk";

export function parseAppRelease(body: unknown): AppRelease | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.versionCode !== "number" || !Number.isInteger(b.versionCode) || b.versionCode < 1) return null;
  if (typeof b.versionName !== "string" || typeof b.builtAt !== "string") return null;
  if (typeof b.bytes !== "number" || b.bytes <= 0 || typeof b.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(b.sha256)) return null;
  return {
    versionCode: b.versionCode,
    versionName: b.versionName,
    builtAt: b.builtAt,
    bytes: b.bytes,
    sha256: b.sha256,
    ...(typeof b.commit === "string" ? { commit: b.commit } : {}),
    ...(typeof b.notes === "string" ? { notes: b.notes } : {}),
  };
}

/**
 * Should the app offer this release? Only when it is newer than what is
 * installed and nobody has said "later" to this very build.
 */
export function shouldOfferUpdate(installedCode: number | null, release: AppRelease | null, skippedCode: number | null = null): boolean {
  if (!release || installedCode === null || !Number.isFinite(installedCode)) return false;
  return release.versionCode > installedCode && release.versionCode !== skippedCode;
}
