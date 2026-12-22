/** What a load does about a device its person turned on, pure (`bellDevice.ts`). */
import type { HqBellView } from "@t3tools/shared/hqIntake";

/** HQ forgets a device not seen for this long (mate-hq `spec/bell.md`). */
const DEVICE_LIFE_MS = 60 * 24 * 60 * 60_000;

/**
 * `keep`: HQ hears of the device again, with a new subscription where the browser dropped the old
 * one. `removed`: its address still stands and HQ no longer lists it, so the person removed it in
 * another place, and a load must not bring it back. A device both signed out here and removed there
 * rings again once its person signs in on it: HQ drops a dead address the same way, so the two look
 * alike. `nothing`: this HQ rings no browser.
 */
export function bellUpkeep(input: {
  readonly kept: { readonly id: string; readonly keptAtEpochMs: number };
  readonly subscribed: boolean;
  readonly view: HqBellView;
  readonly nowEpochMs: number;
}): "keep" | "removed" | "nothing" {
  const { kept, subscribed, view, nowEpochMs } = input;
  if (view.key === null) return "nothing";
  const listed = view.devices.some((device) => device.id === kept.id);
  const forgotten = nowEpochMs - kept.keptAtEpochMs >= DEVICE_LIFE_MS;
  return subscribed && !listed && !forgotten ? "removed" : "keep";
}
