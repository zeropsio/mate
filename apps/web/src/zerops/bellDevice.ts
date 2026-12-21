/**
 * This browser as a device HQ rings (mate-hq `spec/bell.md`): a push subscription for HQ's key, kept
 * at HQ as the signed-in person's.
 *
 * - **On** is the person's own press here, remembered per account (`rings`), since a browser may
 *   drop a subscription by itself: then the next load makes a new one without asking.
 * - **Off** is their press here, or the device removed in another place: HQ no longer lists it.
 * - **Signing out** ends the subscription at the browser's push service, so nothing rings here even
 *   if HQ is never told (it forgets a device whose address is gone). The same person signing in here
 *   again rings here again.
 */
import { clientPresentationMetadata } from "@t3tools/client-runtime/connection";
import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import { BELL_LABEL_MAX, type HqBellView } from "@t3tools/shared/hqIntake";
import * as Schema from "effect/Schema";

import { keyBytes, madeForKey } from "../appShell/bell.logic";
import { storedValue } from "../lib/storedState";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import { bellUpkeep } from "./bellDevice.logic";
import { endWhenAccountLeft } from "./keptSessions";

const rings = storedValue(
  "mate:bell:rings-here",
  Schema.NullOr(Schema.Struct({ id: Schema.String, keptAtEpochMs: Schema.Number })),
  null,
);

/** The id HQ keeps this device under while it rings here, `null` while it does not. */
export const useRingsHere = (): string | null => rings.useValue()[0]?.id ?? null;

/**
 * Whether this browser can ring: `install` on an iPhone or iPad outside the home screen, where only
 * an app added there may; `blocked` once the person refused notifications, which only the browser's
 * own settings take back; `none` where the page has no worker (a desktop window, an old browser).
 */
export type BellAbility = "can" | "install" | "blocked" | "none";

export async function bellAbility(): Promise<BellAbility> {
  if ((navigator as { readonly standalone?: boolean }).standalone === false) return "install";
  if (!("PushManager" in window) || (await workerHere()) === null) return "none";
  return Notification.permission === "denied" ? "blocked" : "can";
}

async function workerHere(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration("/")) ?? null;
}

const presentation = () =>
  clientPresentationMetadata({
    appVersion: "0.0.0",
    hosted: true,
    identity: navigator,
    desktopBridge: undefined,
  });

/** The device a person holds where they call it by its name; `null` where they mean the browser. */
export function handheld(): "iPhone" | "iPad" | null {
  const { os, deviceType } = presentation();
  return os !== "iOS" ? null : deviceType === "tablet" ? "iPad" : "iPhone";
}

/** This browser's name in the person's list of devices. */
function deviceLabel(): string {
  const { browser, os } = presentation();
  return `${browser} on ${handheld() ?? os}`.slice(0, BELL_LABEL_MAX);
}

/** Subscribes for `key`, in place of a subscription made for another, and has HQ keep it. */
async function keepHere(api: HqApi, worker: ServiceWorkerRegistration, key: string) {
  const open = captureAccountLifetime();
  let held = await worker.pushManager.getSubscription();
  if (held !== null && !madeForKey(held.options.applicationServerKey, key)) {
    await held.unsubscribe();
    held = null;
  }
  held ??= await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(key),
  });
  const { endpoint, keys } = held.toJSON();
  if (endpoint === undefined || keys?.p256dh === undefined || keys.auth === undefined)
    throw new Error("The browser gave no address to ring");
  const id = await api.keepBellDevice({
    kind: "web",
    address: endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    label: deviceLabel(),
  });
  // Signed out meanwhile: the address goes with the account it was made for.
  if (!open()) {
    await held.unsubscribe();
    return;
  }
  rings.write({ id, keptAtEpochMs: Date.now() });
}

/**
 * The person's press: asks the browser, then rings here. Called straight from the press, since a
 * browser asks only then.
 */
export async function ringHere(api: HqApi, key: string): Promise<"on" | "blocked" | "unanswered"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "unanswered";
  const worker = await workerHere();
  if (worker === null) return "unanswered";
  await keepHere(api, worker, key);
  return "on";
}

/** Rings here without a press, where the person already allowed this browser's notifications. */
export async function ringHereAsAllowed(api: HqApi): Promise<boolean> {
  if ((await bellAbility()) !== "can" || Notification.permission !== "granted") return false;
  const worker = await workerHere();
  if (worker === null) return false;
  const { key } = await api.bell();
  if (key === null) return false;
  await keepHere(api, worker, key);
  return true;
}

export async function stopRingingHere(api: HqApi): Promise<void> {
  const kept = rings.read();
  rings.write(null);
  const held = await (await workerHere())?.pushManager.getSubscription();
  await held?.unsubscribe();
  if (kept !== null) await api.forgetBellDevice(kept.id);
}

/** Once per load, for a person who rings here: HQ hears of the device as it is now. */
export async function keepRingingHere(api: HqApi): Promise<void> {
  const kept = rings.read();
  if (kept === null || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  const worker = await workerHere();
  if (worker === null) return;
  const subscribed = (await worker.pushManager.getSubscription()) !== null;
  if (subscribed && Date.now() - kept.keptAtEpochMs < BELL_UPKEEP_MS) return;
  const view: HqBellView = await api.bell();
  const upkeep = bellUpkeep({ kept, subscribed, view, nowEpochMs: Date.now() });
  if (upkeep === "removed") return stopRingingHere(api);
  if (upkeep === "keep" && view.key !== null) await keepHere(api, worker, view.key);
}

/** How often a load tells HQ that this device is still its person's. */
const BELL_UPKEEP_MS = 24 * 60 * 60_000;

onAccountLifetimeClose(() => {
  if (rings.read() === null) return;
  return endWhenAccountLeft(() => {
    void workerHere()
      .then((worker) => worker?.pushManager.getSubscription())
      .then((held) => held?.unsubscribe())
      .catch(() => undefined);
  });
});
