import { handCheck } from "./acceptingPreviewBuild.ts";
import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { applicationLadder } from "../applicationLadder.ts";
import { changeNoticeRows, type ChangeNoticeRow } from "../changeNotices.ts";
import type { HqJob } from "../hq/environments.ts";
import {
  changeNoticeLiterals as changes,
  discussionLiterals,
  standingLiterals,
  stoppedAcceptBuild,
} from "../standingLiterals.ts";

function notice(
  phrase: ChangeNoticeRow["phraseKey"],
  records: readonly [HqChange, ...HqChange[]],
  comments?: Parameters<typeof changeNoticeRows>[2],
): ChangeNoticeRow {
  const row = changeNoticeRows(records, records[0].mateProjectId, comments).find(
    (item) => item.phraseKey === phrase,
  );
  if (row === undefined) throw new Error(`Missing fixture notice for ${phrase}`);
  return row;
}

export const automaticChangeRecords = {
  accepted: changes.acceptedByRule,
  merged: changes.mergedByRule,
};

export const failedTryOnMain = {
  ...changes.laterVersion,
  ...standingLiterals.rebuildFailedAuthor,
  previewBuild: {
    ...stoppedAcceptBuild,
    id: "try-on-main",
    check: handCheck("failed", "reported", false, "The test expected a newer API response"),
    number: changes.laterVersion.number,
    repos: changes.laterVersion.acceptedVersion.repos.map(({ repo, head }) => ({ repo, head })),
    origin: "rebuild",
    version: changes.laterVersion.acceptedVersion.number,
    state: "failed",
    reason: "The test expected a newer API response",
    steps: [{ part: "web", phase: "build", state: "failed" }],
    at: "2026-01-15T08:18:00.000Z",
  },
} as const satisfies HqChange;

function stageChange(number: number, title: string, mergedSha: string, mergedAt: string): HqChange {
  const version = { ...changes.merged.acceptedVersion, title };
  return {
    ...changes.merged,
    title,
    number,
    repos: changes.merged.repos.map((repo) => ({ ...repo, mergedSha })),
    closedAt: mergedAt,
    mergedAt,
    updatedAt: mergedAt,
    acceptedVersion: version,
    versions: changes.merged.versions.map((summary) => ({ ...summary, title })),
  };
}

const landed = { building: "e".repeat(40), live: "f".repeat(40), failed: "a".repeat(40) };
const failedChange = stageChange(3, "Inbox", landed.failed, "2026-01-15T08:24:00Z");
const buildingJob = {
  id: "stage-shortcuts",
  kind: "deploy",
  service: "web",
  sha: landed.building,
  ref: landed.building,
  state: "building",
  cause: "merge",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: "2026-01-15T08:28:00Z",
  endedAt: null,
  supersededBy: null,
} as const satisfies HqJob;

export const stageNoticeEvidence = {
  changes: { failed: failedChange },
  jobs: {
    building: buildingJob,
    live: {
      ...buildingJob,
      id: "stage-search",
      sha: landed.live,
      ref: landed.live,
      state: "live",
      at: "2026-01-15T08:21:00Z",
      endedAt: "2026-01-15T08:23:00Z",
    },
    failed: {
      ...buildingJob,
      id: "stage-inbox",
      sha: landed.failed,
      ref: landed.failed,
      state: "failed",
      reason: "The lockfile is out of date",
      at: "2026-01-15T08:25:00Z",
      endedAt: "2026-01-15T08:26:00Z",
    },
  },
} as const satisfies {
  readonly changes: Record<string, HqChange>;
  readonly jobs: Record<string, HqJob>;
};

export const skippedStageReason = "its deploy failed; Run again to retry";

export function stageNoticePlacement(jobs: ReadonlyArray<HqJob>) {
  const environments = [
    { id: HqEnvironmentId.make("stage"), tier: "stage", sources: ["main"], jobs },
  ] as const;
  return { ladder: applicationLadder({ environments }), environments };
}

/** Project on request so unit tests can import the source records during witness replay. */
export function projectChangeNoticeFixtures() {
  return {
    commented: notice("commented", [discussionLiterals.change], () => discussionLiterals.comments),
  };
}
