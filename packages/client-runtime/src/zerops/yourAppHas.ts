import { acceptedTime } from "./acceptedTime.ts";
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { COPY_WORDS } from "./phaseWords.ts";
import { copyStanding } from "./work/workStep.ts";

/** The Accepted version a change's preview runs, with its title and acceptance time where read. */
export interface YourAppHas {
  readonly title?: string;
  readonly at?: string;
  readonly version: number;
  /**
   * The main its Preview was built on, as its card says it: before a repository's main moved, or
   * today's while its Draft stands beside it; absent where neither is said.
   */
  readonly main?: string;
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
    /** The change's number in the application. */
    readonly change: number;
  },
): YourAppHas | undefined {
  const matches = (record: Pick<HqChange, "number" | "mateProjectId">) =>
    record.number === input.change && record.mateProjectId === input.mateProjectId;
  const listed = input.changes?.find(matches);
  const record = listed?.acceptedVersion === undefined ? input.history?.find(matches) : listed;
  const version = record?.acceptedVersion;
  if (record === undefined || version === undefined) return undefined;
  const { behind } = copyStanding(record);
  const main =
    behind !== undefined
      ? COPY_WORDS.onMainBefore(behind)
      : record.draftCopy != null
        ? COPY_WORDS.onTodaysMain
        : undefined;
  return {
    version: version.number,
    title: version.title,
    at: acceptedTime({ acceptedVersion: version, previewBuild: record.previewBuild }),
    ...(main === undefined ? {} : { main }),
  };
}
