import {
  DEVICE_NAME_PREFIX,
  NOTIFY_UUID,
  SERVICE_UUID,
  WRITE_UUID,
  base64ToBytes,
  bytesToBase64,
  splitWrites,
  uploadGif,
  writeSize,
  type UploadLink,
  type UploadResult,
} from "@idm/core";
import { PermissionsAndroid, Platform } from "react-native";
import { BleManager, ScanMode, State, type Subscription } from "react-native-ble-plx";
import { saveSettings, settings } from "./settings";
import { observable } from "./store";

/** The only file that talks to react-native-ble-plx. Every byte in and out is logged so a hardware problem can be read from the phone. */

export interface Found {
  id: string;
  name: string;
  rssi: number | null;
}
export type LinkState =
  { kind: "none" } | { kind: "scanning" } | { kind: "connecting"; name: string } | { kind: "connected"; id: string; name: string; mtu: number | null };

export const found = observable<readonly Found[]>([]);
export const link = observable<LinkState>({ kind: "none" });
export const problem = observable<string | null>(null);
export const log = observable<readonly string[]>([]);

const started = Date.now();
export function note(text: string) {
  log.update((l) => [...l.slice(-500), `${((Date.now() - started) / 1000).toFixed(2)} ${text}`]);
}
const hex = (b: Uint8Array) => [...b].map((v) => v.toString(16).padStart(2, "0")).join(" ");
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

let manager: BleManager | null = null;
const ble = () => (manager ??= new BleManager());

async function ready(): Promise<string | null> {
  if (Platform.OS === "android") {
    const p = PermissionsAndroid.PERMISSIONS;
    const wanted = Number(Platform.Version) >= 31 ? [p.BLUETOOTH_SCAN, p.BLUETOOTH_CONNECT] : [p.ACCESS_FINE_LOCATION];
    const got = await PermissionsAndroid.requestMultiple(wanted);
    if (wanted.some((w) => got[w] !== "granted")) {
      return Number(Platform.Version) >= 31
        ? "Allow Nearby devices for iDotMatrix in Android settings."
        : "Allow location: older Android needs it to find Bluetooth devices.";
    }
  }
  // Right after start-up the state is Unknown for a moment.
  for (let i = 0; i < 20; i++) {
    const s = await ble().state();
    if (s === State.PoweredOn) return null;
    if (s === State.PoweredOff) return "Bluetooth is off.";
    await new Promise((r) => setTimeout(r, 100));
  }
  return "Bluetooth is not ready.";
}

/** Stands in for hardware: takes every command and answers uploads like the real display. */
export const VIRTUAL: Found = { id: "virtual", name: "Virtual display", rssi: null };

let scanTimer: ReturnType<typeof setTimeout> | null = null;

export async function stopScan() {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = null;
  await ble()
    .stopDeviceScan()
    .catch(() => {});
  if (link.get().kind === "scanning") link.set({ kind: "none" });
}

export async function scan() {
  problem.set(null);
  try {
    const why = await ready();
    if (why) return problem.set(why);
    found.set([]);
    link.set({ kind: "scanning" });
    note("scan");
    await ble().startDeviceScan(null, { scanMode: ScanMode.LowLatency }, (error, device) => {
      if (error) {
        problem.set(message(error));
        void stopScan();
        return;
      }
      const name = device?.localName ?? device?.name;
      if (!device || !name?.startsWith(DEVICE_NAME_PREFIX) || found.get().some((f) => f.id === device.id)) return;
      note(`found ${name} rssi ${device.rssi} manufacturer ${device.manufacturerData ? hex(base64ToBytes(device.manufacturerData)) : "none"}`);
      found.update((l) => [...l, { id: device.id, name, rssi: device.rssi }]);
    });
    scanTimer = setTimeout(() => {
      void stopScan();
      if (!found.get().length) problem.set("No display found. Is it plugged in? Close the iDotMatrix app on other phones.");
    }, 10000);
  } catch (e) {
    problem.set(message(e));
    link.set({ kind: "none" });
  }
}

const notifyListeners = new Set<(b: Uint8Array) => void>();
const lostListeners = new Set<() => void>();
let subs: Subscription[] = [];
let acksSeen = false;

function dropped(why: string) {
  note(`link down: ${why}`);
  for (const s of subs) s.remove();
  subs = [];
  link.set({ kind: "none" });
  for (const l of [...lostListeners]) l();
}

export async function connect(d: Found) {
  problem.set(null);
  await stopScan();
  if (d.id === VIRTUAL.id) {
    acksSeen = false;
    link.set({ kind: "connected", id: d.id, name: d.name, mtu: 512 });
    return;
  }
  link.set({ kind: "connecting", name: d.name });
  try {
    // The real display often drops the first attempt and takes the second.
    const open = () => ble().connectToDevice(d.id, { timeout: 10000 });
    const device = await open().catch((e) => {
      note(`first connect failed: ${message(e)}`);
      return open();
    });
    let mtu: number | null = null;
    try {
      mtu = Platform.OS === "android" ? (await device.requestMTU(512)).mtu : device.mtu;
    } catch (e) {
      note(`mtu request failed: ${message(e)}`);
    }
    await device.discoverAllServicesAndCharacteristics();
    acksSeen = false;
    subs = [
      ble().onDeviceDisconnected(d.id, (e) => dropped(e ? message(e) : "disconnected")),
      ble().monitorCharacteristicForDevice(d.id, SERVICE_UUID, NOTIFY_UUID, (e, c) => {
        if (e) return note(`notify error: ${message(e)}`);
        if (!c?.value) return;
        const bytes = base64ToBytes(c.value);
        note(`< ${hex(bytes)}`);
        for (const l of [...notifyListeners]) l(bytes);
      }),
    ];
    note(`connected ${d.name}, mtu ${mtu}, ${writeSize(mtu)} bytes a write`);
    link.set({ kind: "connected", id: d.id, name: d.name, mtu });
    saveSettings({ device: { id: d.id, name: d.name } });
  } catch (e) {
    note(`connect failed: ${message(e)}`);
    problem.set(`Could not connect: ${message(e)}`);
    await ble()
      .cancelDeviceConnection(d.id)
      .catch(() => {});
    link.set({ kind: "none" });
  }
}

export async function disconnect() {
  const l = link.get();
  if (l.kind !== "connected") return;
  if (l.id === VIRTUAL.id) dropped("virtual display closed");
  else
    await ble()
      .cancelDeviceConnection(l.id)
      .catch(() => {});
}

/** Connect to the display used last time, if there is one. True when ready to send. */
export async function ensureConnected(): Promise<boolean> {
  if (link.get().kind === "connected") return true;
  const last = settings.get().device;
  if (!last || link.get().kind === "connecting") return false;
  const why = await ready();
  if (why) {
    problem.set(why);
    return false;
  }
  await connect({ ...last, rssi: null });
  return (link.get() as LinkState).kind === "connected";
}

/** One serial queue: nothing interleaves with an upload. A failed job does not block the next. */
let tail: Promise<unknown> = Promise.resolve();
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job);
  tail = run.catch(() => {});
  return run;
}

async function writeRaw(data: Uint8Array) {
  const l = link.get();
  if (l.kind !== "connected") throw new Error("Not connected");
  if (l.id === VIRTUAL.id) return void (await new Promise((r) => setTimeout(r, data.length > 100 ? 250 : 20)));
  for (const part of splitWrites(data, writeSize(l.mtu))) {
    await ble().writeCharacteristicWithResponseForDevice(l.id, SERVICE_UUID, WRITE_UUID, bytesToBase64(part));
  }
}

/** Resolves true when every packet was written. */
export function send(...packets: Uint8Array[]): Promise<boolean> {
  return queued(async () => {
    try {
      for (const p of packets) {
        note(`> ${hex(p)}`);
        await writeRaw(p);
      }
      return true;
    } catch (e) {
      note(`write failed: ${message(e)}`);
      problem.set(message(e));
      return false;
    }
  });
}

let virtualGot = 0;
const uploadLink: UploadLink = {
  async write(p) {
    const t = Date.now();
    await writeRaw(p);
    const l = link.get();
    if (l.kind === "connected" && l.id === VIRTUAL.id) {
      virtualGot = (p[4] === 0 ? 0 : virtualGot) + p.length - 16;
      const total = new DataView(p.buffer, p.byteOffset).getUint32(5, true);
      for (const listener of [...notifyListeners]) listener(Uint8Array.of(5, 0, 1, 0, virtualGot >= total ? 3 : 1));
    }
    note(`> chunk ${p.length} bytes in ${Date.now() - t} ms`);
  },
  onNotify: (l) => (notifyListeners.add(l), () => void notifyListeners.delete(l)),
  onLost: (l) => (lostListeners.add(l), () => void lostListeners.delete(l)),
};

export function upload(
  gif: Uint8Array,
  onProgress: (sent: number, total: number, timed: boolean) => void,
  isCancelled: () => boolean,
  place: { slot?: number; seconds?: number } = {},
): Promise<UploadResult> {
  return queued(async () => {
    const t = Date.now();
    note(`upload ${gif.length} bytes, slot ${place.slot ?? "show now"}`);
    const result = await uploadGif(uploadLink, gif, { acksSeen, onAckSeen: () => (acksSeen = true), onProgress, isCancelled, ...place });
    note(`upload ${JSON.stringify(result)} after ${Date.now() - t} ms`);
    // The device is left waiting for the rest of the picture, so start a clean link.
    if (!result.ok && result.reason === "cancelled") await disconnect();
    return result;
  });
}
