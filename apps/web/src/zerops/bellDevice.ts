/**
 * This device as one HQ rings (mate-hq `spec/bell.md`), a browser or the iPhone app (`bellRingers.ts`),
 * kept at HQ as the signed-in person's.
 *
 * - **On** is the person's own press here, remembered per account (`rings`), since a browser may
 *   drop a subscription by itself: then the next load makes a new one without asking.
 * - **Off** is their press here, or the device removed in another place: HQ no longer lists it.
 * - **Signing out** ends it on the device itself, so nothing rings here even if HQ is never told. The
 *   same person signing in here again rings here again.
 * - **What rings here is the open account's or nobody's**: what another person left, or a press HQ
 *   never answered, ends at the next load.
 * - **One browser, or one phone, is one device**: a new address takes the place of the one HQ kept for it.
 */
import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import * as Schema from "effect/Schema";

import { outcomeOf } from "../appShell/appShell.logic";
import { storedValue } from "../lib/storedState";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import { bellUpkeep } from "./bellDevice.logic";
import { endRinging, ringer } from "./bellRingers";
import { endWhenAccountLeft } from "./keptSessions";

const rings = storedValue(
  "mate:bell:rings-here",
  Schema.NullOr(Schema.Struct({ id: Schema.String, keptAtEpochMs: Schema.Number })),
  null,
);

/** The id HQ keeps this device under while it rings here, `null` while it does not. */
export const useRingsHere = (): string | null => rings.useValue()[0]?.id ?? null;

/** The id HQ keeps a device under: the first 16 bytes of its address's sha256, in hex. */
async function deviceId(address: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  return [...new Uint8Array(digest, 0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Has this device ring and HQ keep it; `false` when the device could not. What HQ refuses throws. */
async function keepHere(api: HqApi, key: string): Promise<boolean> {
  const open = captureAccountLifetime();
  const here = ringer();
  const device = await here.start(key);
  if (device === null) return false;
  // Signed out meanwhile: the address goes with the account it was made for. Later than here, the
  // account's close ends it, and what rings here by then may be the next person's.
  if (!open()) {
    await here.end();
    return false;
  }
  const before = rings.read();
  let id: string;
  try {
    id = await api.keepBellDevice({
      ...device,
      label: here.label(),
      ...(before === null ? {} : { replaces: before.id }),
    });
  } catch (cause) {
    // HQ may have kept it and its answer been lost: what the switch shows as off never rings.
    if (before === null && open()) await outcomeOf(here.end());
    throw cause;
  }
  if (!open()) return false;
  rings.write({ id, keptAtEpochMs: Date.now() });
  return true;
}

/**
 * The person's press: asks them, then rings here. `failed`: allowed, and the device still could not.
 */
export async function ringHere(
  api: HqApi,
  key: string,
): Promise<"on" | "blocked" | "unanswered" | "failed"> {
  const permission = await ringer().ask();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "unanswered";
  return (await keepHere(api, key)) ? "on" : "failed";
}

const allowedHere = async (): Promise<boolean> =>
  (await ringer().ability()) === "can" && (await ringer().permission()) === "granted";

/** Rings here without a press, where the person already allowed this device's notifications. */
export async function ringHereAsAllowed(api: HqApi): Promise<boolean> {
  if (!(await allowedHere())) return false;
  const key = ringer().keyIn(await api.bell());
  return key !== null && keepHere(api, key);
}

/** HQ forgets the device first: refused there, it still rings here and the switch says so. */
export async function stopRingingHere(api: HqApi): Promise<void> {
  const kept = rings.read();
  if (kept !== null) await api.forgetBellDevice(kept.id);
  rings.write(null);
  await outcomeOf(endRinging());
}

/** Once per load, for a person who rings here: HQ hears of the device as it is now. */
export async function keepRingingHere(api: HqApi): Promise<void> {
  const here = ringer();
  const kept = rings.read();
  if (kept === null) {
    await here.end();
    return;
  }
  const held = await here.held();
  const ringing = held !== null && (await deviceId(held)) === kept.id;
  if (held !== null && !ringing) await here.end();
  if (!(await allowedHere())) return;
  if (ringing && Date.now() - kept.keptAtEpochMs < BELL_UPKEEP_MS) return;
  const view = await api.bell();
  const key = here.keyIn(view);
  if (key === null) return;
  const upkeep = bellUpkeep({ kept, ringing, view, nowEpochMs: Date.now() });
  if (upkeep === "removed") return stopRingingHere(api);
  await keepHere(api, key);
}

/** How often a load tells HQ that this device is still its person's. */
const BELL_UPKEEP_MS = 24 * 60 * 60_000;

onAccountLifetimeClose(() =>
  endWhenAccountLeft(() => {
    void outcomeOf(endRinging());
  }),
);
