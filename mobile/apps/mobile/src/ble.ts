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
import { observable } from "./store";

/** The only file that talks to react-native-ble-plx. Every byte in and out is logged so a hardware problem can be read from the phone. */

export interface Found {
  id: string;
  name: string;
  rssi: number | null;
}
export type LinkState = { kind: "none" } | { kind: "scanning" } | { kind: "connecting"; name: string } | { kind: "connected"; id: string; name: string; mtu: number | null };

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
      return Number(Platform.Version) >= 31 ? "Allow Nearby devices for iDotMatrix in Android settings." : "Allow location: older Android needs it to find Bluetooth devices.";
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
  link.set({ kind: "connecting", name: d.name });
  try {
    const device = await ble().connectToDevice(d.id, { timeout: 15000 });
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
  if (l.kind === "connected")
    await ble()
      .cancelDeviceConnection(l.id)
      .catch(() => {});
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
  for (const part of splitWrites(data, writeSize(l.mtu))) {
    await ble().writeCharacteristicWithResponseForDevice(l.id, SERVICE_UUID, WRITE_UUID, bytesToBase64(part));
  }
}

export function send(...packets: Uint8Array[]): Promise<void> {
  return queued(async () => {
    try {
      for (const p of packets) {
        note(`> ${hex(p)}`);
        await writeRaw(p);
      }
    } catch (e) {
      note(`write failed: ${message(e)}`);
      problem.set(message(e));
    }
  });
}

const uploadLink: UploadLink = {
  async write(p) {
    const t = Date.now();
    await writeRaw(p);
    note(`> chunk ${p.length} bytes in ${Date.now() - t} ms`);
  },
  onNotify: (l) => (notifyListeners.add(l), () => void notifyListeners.delete(l)),
  onLost: (l) => (lostListeners.add(l), () => void lostListeners.delete(l)),
};

export function upload(gif: Uint8Array, onProgress: (sent: number, total: number, timed: boolean) => void, isCancelled: () => boolean, slot?: number): Promise<UploadResult> {
  return queued(async () => {
    const t = Date.now();
    note(`upload ${gif.length} bytes, slot ${slot ?? "show now"}`);
    const result = await uploadGif(uploadLink, gif, { acksSeen, onAckSeen: () => (acksSeen = true), onProgress, isCancelled, slot });
    note(`upload ${JSON.stringify(result)} after ${Date.now() - t} ms`);
    // The device is left waiting for the rest of the picture, so start a clean link.
    if (!result.ok && result.reason === "cancelled") await disconnect();
    return result;
  });
}
