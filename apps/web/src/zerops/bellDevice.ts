/**
 * This browser as a device HQ rings (mate-hq `spec/bell.md`): a push subscription for HQ's key, kept
 * at HQ as the signed-in person's.
 *
 * - **On** is the person's own press here, remembered per account (`rings`), since a browser may
 *   drop a subscription by itself: then the next load makes a new one without asking.
 * - **Off** is their press here, or the device removed in another place: HQ no longer lists it.
 * - **Signing out** ends the subscription at the browser's push service, so nothing rings here even
 *   if HQ is never told. The same person signing in here again rings here again.
 * - **A subscription is the open account's or nobody's**: one left by another person, or by a press HQ
 *   never answered, ends at the next load.
 * - **One browser is one device**: a new subscription takes the place of the one HQ kept for it.
 */
import { clientPresentationMetadata } from "@t3tools/client-runtime/connection";
import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import { BELL_LABEL_MAX, type HqBellView } from "@t3tools/shared/hqIntake";
import * as Schema from "effect/Schema";

import { hasAppShellWorker, inTime, runningAppShellWorker } from "../appShell/appShellClient";
import { outcomeOf } from "../appShell/appShell.logic";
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

export function bellAbility(): BellAbility {
  // The desktop app loads the same page and worker, and its browser has no push service.
  if (window.desktopBridge !== undefined) return "none";
  // Asked only on a handheld: a Mac's WebKit may answer `standalone` too, and rings without it.
  const { standalone } = navigator as { readonly standalone?: boolean };
  if (standalone === false && handheld() !== null) return "install";
  if (!("PushManager" in window) || !hasAppShellWorker()) return "none";
  return Notification.permission === "denied" ? "blocked" : "can";
}

/** How long a press waits for the worker to run, and then for the browser's push service. */
const BROWSER_STEP_MS = 20_000;

const workerHere = async (): Promise<ServiceWorkerRegistration | null> =>
  hasAppShellWorker() ? runningAppShellWorker(navigator.serviceWorker, BROWSER_STEP_MS) : null;

/** The subscription this browser holds, without waiting for a worker. */
const heldHere = async (): Promise<PushSubscription | null> => {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
};

/** The id HQ keeps a subscription under: the first 16 bytes of its address's sha256, in hex. */
async function deviceId({ endpoint }: PushSubscription): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return [...new Uint8Array(digest, 0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const presentation = () =>
  clientPresentationMetadata({
    appVersion: "0.0.0",
    hosted: true,
    identity: navigator,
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

/** The browser's subscription for `key`, in place of one made for another. */
async function subscribe(worker: ServiceWorkerRegistration, key: string) {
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
  return { held, address: endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/** Subscribes and has HQ keep it; `false` when the browser could not. What HQ refuses throws. */
async function keepHere(api: HqApi, key: string): Promise<boolean> {
  const open = captureAccountLifetime();
  const worker = await workerHere();
  const made = worker && (await inTime(subscribe(worker, key), BROWSER_STEP_MS));
  if (made === null) return false;
  const { held, address, keys } = made;
  const before = open() ? rings.read() : null;
  let id: string;
  try {
    id = await api.keepBellDevice({
      kind: "web",
      address,
      keys,
      label: deviceLabel(),
      ...(before === null ? {} : { replaces: before.id }),
    });
  } catch (cause) {
    // HQ may have kept it and its answer been lost: what the switch shows as off never rings.
    if (before === null) await outcomeOf(held.unsubscribe());
    throw cause;
  }
  // Signed out meanwhile: the address goes with the account it was made for.
  if (!open()) {
    await held.unsubscribe();
    return false;
  }
  rings.write({ id, keptAtEpochMs: Date.now() });
  return true;
}

/**
 * The person's press: asks the browser, then rings here. Called straight from the press, since a
 * browser asks only then. `failed`: allowed, and the browser still could not.
 */
export async function ringHere(
  api: HqApi,
  key: string,
): Promise<"on" | "blocked" | "unanswered" | "failed"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "unanswered";
  return (await keepHere(api, key)) ? "on" : "failed";
}

/** Rings here without a press, where the person already allowed this browser's notifications. */
export async function ringHereAsAllowed(api: HqApi): Promise<boolean> {
  if (bellAbility() !== "can" || Notification.permission !== "granted") return false;
  const { key } = await api.bell();
  return key !== null && keepHere(api, key);
}

/** HQ forgets the device first: refused there, it still rings here and the switch says so. */
export async function stopRingingHere(api: HqApi): Promise<void> {
  const kept = rings.read();
  if (kept !== null) await api.forgetBellDevice(kept.id);
  rings.write(null);
  await outcomeOf(heldHere().then((held) => held?.unsubscribe()));
}

/** Once per load, for a person who rings here: HQ hears of the device as it is now. */
export async function keepRingingHere(api: HqApi): Promise<void> {
  const held = await heldHere();
  const kept = rings.read();
  const subscribed = held !== null && kept !== null && (await deviceId(held)) === kept.id;
  if (held !== null && !subscribed) await held.unsubscribe();
  if (kept === null || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted" || !hasAppShellWorker()) return;
  if (subscribed && Date.now() - kept.keptAtEpochMs < BELL_UPKEEP_MS) return;
  const view: HqBellView = await api.bell();
  const upkeep = bellUpkeep({ kept, subscribed, view, nowEpochMs: Date.now() });
  if (upkeep === "removed") return stopRingingHere(api);
  if (upkeep === "keep" && view.key !== null) await keepHere(api, view.key);
}

/** How often a load tells HQ that this device is still its person's. */
const BELL_UPKEEP_MS = 24 * 60 * 60_000;

onAccountLifetimeClose(() =>
  endWhenAccountLeft(() => {
    void outcomeOf(heldHere().then((held) => held?.unsubscribe()));
  }),
);
