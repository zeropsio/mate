/** What a load does about a device its person turned on, pure (`bellDevice.ts`). */
import type { HqBellView } from "@t3tools/shared/hqIntake";

/** HQ forgets a device not seen for this long (mate-hq `spec/bell.md`). */
const DEVICE_LIFE_MS = 60 * 24 * 60 * 60_000;

/**
 * `keep`: HQ hears of the device again, with a new address where the device dropped the old one. `removed`: its address still stands and HQ no longer lists it, so the person removed it in
 * another place, and a load must not bring it back. A device both signed out here and removed there
 * rings again once its person signs in on it: HQ drops a dead address the same way, so the two look
 * alike.
 */
export function bellUpkeep(input: {
  readonly kept: { readonly id: string; readonly keptAtEpochMs: number };
  readonly ringing: boolean;
  readonly view: HqBellView;
  readonly nowEpochMs: number;
}): "keep" | "removed" {
  const { kept, ringing, view, nowEpochMs } = input;
  const listed = view.devices.some((device) => device.id === kept.id);
  const forgotten = nowEpochMs - kept.keptAtEpochMs >= DEVICE_LIFE_MS;
  return ringing && !listed && !forgotten ? "removed" : "keep";
}
