import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

/** The Accepted version a change's preview runs, with its title and acceptance time where read. */
export interface YourAppHas {
  readonly title?: string;
  readonly at?: string;
  readonly version: number;
}

/** What a Mate's addresses read of HQ: its runs report and its application's changes. */
export interface YourAppRead {
  /** What runs for the application, the Mate's latest runs report; absent before its first. */
  readonly runs: ReadonlyArray<HqRun> | undefined;
  readonly changes: ReadonlyArray<HqNavigationChange> | undefined;
  readonly history: ReadonlyArray<HqChange> | undefined;
}

/**
 * The version a change's preview runs: its latest Accepted version, as the change's listed record
 * or its detail names it; none before the change has one or while neither record is read.
 */
export function yourAppHas(
  input: YourAppRead & {
    readonly mateProjectId: string;
    readonly change: { readonly repo: string; readonly number: number };
  },
): YourAppHas | undefined {
  const matches = (record: Pick<HqChange, "repo" | "number" | "mateProjectId">) =>
    record.repo === input.change.repo &&
    record.number === input.change.number &&
    record.mateProjectId === input.mateProjectId;
  const version =
    input.changes?.find(matches)?.acceptedVersion ?? input.history?.find(matches)?.acceptedVersion;
  return version === undefined
    ? undefined
    : { version: version.number, title: version.title, at: version.acceptedAt };
}
