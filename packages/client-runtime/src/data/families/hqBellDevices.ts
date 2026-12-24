/**
 * HQ's push key and the person's devices it rings (`@t3tools/shared/hqIntake`'s `HqBellView`),
 * read while Settings › Notifications demands it.
 */
import type { HqBellView } from "@t3tools/shared/hqIntake";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface BellKey {
  readonly orgId: string;
}
export const bellId = (key: BellKey): string => JSON.stringify([key.orgId]);
export const bellScope = (key: BellKey): ScopeKey => `hq:${key.orgId}:bell-devices:${bellId(key)}`;
/** The link the devices are read on: its fault is the read's own. */
export const bellLink = (key: BellKey): LinkKey =>
  `hq:bell-devices-${encodeURIComponent(bellId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqBellDevices: HqBellView;
  }
}

export const hqBellDevicesFamily: FamilySpec<"hqBellDevices"> = {
  family: "hqBellDevices",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "bell-devices",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // Kept through a release: Notifications shown again draws the devices while it asks again.
    released: "kept",
  },
};
