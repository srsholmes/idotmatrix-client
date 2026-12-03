#!/usr/bin/env bash
# Build a release APK and publish it to the update server (apps/server), which
# offers it to the app the next time it opens.
#   scripts/release-apk.sh              build + publish
#   scripts/release-apk.sh --no-publish build only
# IDM_UPDATE_URLS: comma separated server addresses (default: this Mac's LAN and Tailscale addresses).
# BUILD_WRAPPER: optional command to run the build through, such as a lock that allows one build at a time.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/apps/mobile"
DATA="${IDM_DATA_DIR:-$ROOT/apps/server/data}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}" EXPO_NO_TELEMETRY=1 CI=1
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
AAPT="$(ls -d "$ANDROID_HOME"/build-tools/*/aapt2 | sort -V | tail -1)"

if [[ -z "${IDM_UPDATE_URLS:-}" ]]; then
  LAN="$(ipconfig getifaddr en0 || true)"
  TAIL="$( (tailscale ip -4 || /Applications/Tailscale.app/Contents/MacOS/Tailscale ip -4) 2>/dev/null | head -1 || true)"
  IDM_UPDATE_URLS="${LAN:+http://$LAN:8792}${TAIL:+,http://$TAIL:8792}"
  IDM_UPDATE_URLS="${IDM_UPDATE_URLS#,}"
fi
[[ -n "$IDM_UPDATE_URLS" ]] || { echo "no update address found, set IDM_UPDATE_URLS" >&2; exit 1; }
export EXPO_PUBLIC_UPDATE_URLS="$IDM_UPDATE_URLS"
# Minutes since 2026-01-01 UTC, so every build is newer than the last.
export APP_VERSION_CODE="${APP_VERSION_CODE:-$(( ($(date -u +%s) - 1767225600) / 60 ))}"

${BUILD_WRAPPER:-} bash -c "cd '$MOBILE' && rm -rf \"\${TMPDIR:-/tmp}/metro-cache\" && bunx expo prebuild --platform android --no-install && cd android && nice ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
BUILT="$("$AAPT" dump badging "$APK" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -1)"
[[ "$BUILT" == "$APP_VERSION_CODE" ]] || { echo "built APK has versionCode $BUILT, expected $APP_VERSION_CODE" >&2; exit 1; }
echo "Built $APK ($BUILT), updates from $IDM_UPDATE_URLS"
[[ "${1:-}" == "--no-publish" ]] && exit 0

mkdir -p "$DATA"
cp "$APK" "$DATA/new.tmp" && mv "$DATA/new.tmp" "$DATA/idotmatrix-$BUILT.apk"
bun -e '
const [code, version, commit, apk, out] = process.argv.slice(1);
const bytes = await Bun.file(apk).bytes();
const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
await Bun.write(out + ".tmp", JSON.stringify({ versionCode: Number(code), versionName: version, builtAt: new Date().toISOString(), bytes: bytes.length, sha256, commit }, null, 1));
(await import("node:fs")).renameSync(out + ".tmp", out);
' "$BUILT" "$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$MOBILE/app.json" | head -1)" "$(git -C "$ROOT" log -1 --format=%h)" "$APK" "$DATA/latest.json"
echo "Published $BUILT to $DATA"
