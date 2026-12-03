// Serves the newest published APK to the app on the home network, and nothing else.
// scripts/release-apk.sh fills data/.
import { join } from "node:path";
import { APP_APK_PATH, APP_RELEASE_PATH, parseAppRelease } from "../../packages/core/src/update.ts";

const data = process.env.IDM_DATA_DIR ?? join(import.meta.dir, "data");
const none = () => new Response("No app build published yet", { status: 404 });

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8792),
  async fetch(req) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Read only", { status: 405 });
    const path = new URL(req.url).pathname;
    if (path !== APP_RELEASE_PATH && path !== APP_APK_PATH) return new Response("Not found", { status: 404 });
    const release = parseAppRelease(
      await Bun.file(join(data, "latest.json"))
        .json()
        .catch(() => null),
    );
    if (!release) return none();
    if (path === APP_RELEASE_PATH) return Response.json(release, { headers: { "Cache-Control": "no-cache" } });
    const apk = Bun.file(join(data, `idotmatrix-${release.versionCode}.apk`));
    if (!(await apk.exists())) return none();
    return new Response(apk, { headers: { "Content-Type": "application/vnd.android.package-archive", "Cache-Control": "no-cache" } });
  },
});
console.log(`iDotMatrix update server on port ${server.port}`);
