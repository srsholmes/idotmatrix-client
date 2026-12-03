import type { ConfigContext, ExpoConfig } from "expo/config";

/** app.json, plus the versionCode scripts/release-apk.sh gives each build so the updater can compare them. */
export default ({ config }: ConfigContext): ExpoConfig => {
  const code = Number(process.env.APP_VERSION_CODE);
  return { ...(config as ExpoConfig), android: { ...config.android, ...(code > 1 ? { versionCode: code } : {}) } };
};
