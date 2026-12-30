/**
 * The two ways this device takes HQ's push: a browser by a push subscription its worker shows, and the
 * iPhone app by Apple's address for it (`window.mateShell.bell`). What a device that rings means for
 * its account is `bellDevice.ts`'s.
 */
import { clientPresentationMetadata } from "@t3tools/client-runtime/connection";
import type { ShellBell } from "@t3tools/contracts";
import {
  BELL_LABEL_MAX,
  type HqBellDeviceRequest,
  type HqBellView,
} from "@t3tools/shared/hqIntake";

import { hasAppShellWorker, inTime, runningAppShellWorker } from "../appShell/appShellClient";
import { keyBytes, madeForKey } from "../appShell/bell.logic";
import { inShell, shell } from "../shell";

/**
 * Whether this device can ring: `install` on an iPhone or iPad outside the home screen, where only
 * an app added there may; `blocked` once the person refused notifications, which only the device's
 * own settings take back; `none` where the page has no worker (a desktop window, an old browser).
 */
export type BellAbility = "can" | "install" | "blocked" | "none";

type DeviceAddress = HqBellDeviceRequest extends infer Request
  ? Request extends unknown
    ? Omit<Request, "label" | "replaces">
    : never
  : never;

export interface Ringer {
  readonly label: () => string;
  /** What HQ has to say to ring it, `null` where this HQ does not. */
  readonly keyIn: (view: HqBellView) => string | null;
  readonly ability: () => Promise<BellAbility>;
  readonly permission: () => Promise<NotificationPermission>;
  /** Called straight from the press, since a browser asks only then. */
  readonly ask: () => Promise<NotificationPermission>;
  /** The address it takes pushes at now, `null` where it takes none. */
  readonly held: () => Promise<string | null>;
  /** Whether what it holds takes pushes sent with `key`; `null` where no key was asked of it. */
  readonly madeFor: ((key: string) => Promise<boolean>) | null;
  /** Has it take pushes sent with `key`; `null` where it could not. */
  readonly start: (key: string) => Promise<DeviceAddress | null>;
  /** It takes none from then on, whether or not HQ is told. */
  readonly end: () => Promise<unknown>;
}

/** How long a press waits for the worker to run, and then for the push service. */
const STEP_MS = 20_000;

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

/** What stands before anything is asked. */
export function bellAbility(): BellAbility {
  if (inShell()) return shell().bell === undefined ? "none" : "can";
  // The desktop app loads the same page and worker, and its browser has no push service.
  if (window.desktopBridge !== undefined) return "none";
  // Asked only on a handheld: a Mac's WebKit may answer `standalone` too, and rings without it.
  const { standalone } = navigator as { readonly standalone?: boolean };
  if (standalone === false && handheld() !== null) return "install";
  if (!("PushManager" in window) || !hasAppShellWorker()) return "none";
  return Notification.permission === "denied" ? "blocked" : "can";
}

/** The subscription this browser holds, without waiting for a worker. */
const subscription = async (): Promise<PushSubscription | null> => {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
};

/** The browser's subscription for `key`, in place of one made for another. */
async function subscribe(worker: ServiceWorkerRegistration, key: string): Promise<DeviceAddress> {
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
  return { kind: "web", address: endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

const browser: Ringer = {
  label: () => {
    const { browser: name, os } = presentation();
    return `${name} on ${handheld() ?? os}`.slice(0, BELL_LABEL_MAX);
  },
  keyIn: ({ key }) => key,
  ability: async () => bellAbility(),
  permission: async () =>
    typeof Notification === "undefined" ? "denied" : Notification.permission,
  ask: () => Notification.requestPermission(),
  held: async () => (await subscription())?.endpoint ?? null,
  madeFor: async (key) => {
    const held = (await subscription())?.options.applicationServerKey;
    // A browser that names no key is asked again a day later, never made anew at every load.
    return held == null || madeForKey(held, key);
  },
  start: async (key) => {
    const worker = hasAppShellWorker()
      ? await runningAppShellWorker(navigator.serviceWorker, STEP_MS)
      : null;
    return worker && inTime(subscribe(worker, key), STEP_MS);
  },
  end: async () => (await subscription())?.unsubscribe(),
};

const phone = (bell: ShellBell): Ringer => ({
  label: () => `Mate on ${handheld() ?? "iPhone"}`,
  // A build under another id would be refused by Apple at every ring.
  keyIn: ({ iphone }) => (iphone === bell.app ? iphone : null),
  ability: async () => ((await bell.permission()) === "denied" ? "blocked" : "can"),
  permission: bell.permission,
  ask: bell.ask,
  held: async () => {
    if (!(await bell.on())) return null;
    const address = await inTime(bell.turnOn(), STEP_MS);
    // Unknown is not off: taken for off, a device removed in another place would come back.
    if (address === null) throw new Error("The phone gave no address to ring");
    return address;
  },
  madeFor: null,
  start: async () => {
    const address = await inTime(bell.turnOn(), STEP_MS);
    if (address === null) await bell.turnOff();
    return address === null ? null : { kind: "iphone", address };
  },
  end: bell.turnOff,
});

/** An app older than its notifications: the page in it has no way to ring. */
const silent: Ringer = {
  ...browser,
  keyIn: () => null,
  held: async () => null,
  madeFor: null,
  start: async () => null,
  end: async () => undefined,
};

export function ringer(): Ringer {
  if (!inShell()) return browser;
  const { bell } = shell();
  return bell === undefined ? silent : phone(bell);
}

/** This device takes no pushes from then on; what fails rejects, never throws at the account's close. */
export const endRinging = async (): Promise<unknown> => ringer().end();
