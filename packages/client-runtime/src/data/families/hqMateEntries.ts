import type { HqMateEntriesPage } from "@t3tools/shared/hqActivity";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export const MATE_ENTRIES_INTERVAL_MS = 5 * 60_000;

export interface MateEntriesKey {
  readonly orgId: string;
  readonly projectId: string;
  readonly before: string | null;
}

export const mateEntriesId = (key: MateEntriesKey) =>
  JSON.stringify([key.orgId, key.projectId, key.before]);
export const mateEntriesScope = (key: MateEntriesKey): ScopeKey =>
  `hq:${key.orgId}:mate-entries:${mateEntriesId(key)}`;
export const mateEntriesLink = (key: MateEntriesKey): LinkKey =>
  `hq:mate-entries-${encodeURIComponent(mateEntriesId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMateEntries: HqMateEntriesPage | "notKept";
  }
}

export const hqMateEntriesFamily: FamilySpec<"hqMateEntries"> = {
  family: "hqMateEntries",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "mate-entries",
    leaving: "removed",
    demand: "detail",
    mode: "sampled",
  },
};
