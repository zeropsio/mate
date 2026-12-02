import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { applicationLadder } from "../applicationLadder.ts";
import { changeNoticeRows, type ChangeNoticeRow } from "../changeNotices.ts";
import type { HqJob } from "../hq/environments.ts";
import {
  changeNoticeLiterals as changes,
  discussionLiterals,
  failedDraftTold,
  standingLiterals,
  stoppedWorkBuild,
} from "../standingLiterals.ts";

function notice(
  phrase: ChangeNoticeRow["phraseKey"],
  records: readonly [HqChange, ...HqChange[]],
  reader = changes.accepted.authorUserId,
  comments?: Parameters<typeof changeNoticeRows>[3],
): ChangeNoticeRow {
  const row = changeNoticeRows(records, records[0].mateProjectId, reader, comments).find(
    (item) => item.phraseKey === phrase,
  );
  if (row === undefined) throw new Error(`Missing fixture notice for ${phrase}`);
  return row;
}

const phonePolish = { ...changes.merged, number: 12, title: "Phone polish" };
const phoneMenu = {
  ...changes.closedOnGitHub,
  ...standingLiterals.mergedAsPartOf,
  number: 11,
  title: "Phone menu",
  landedWith: phonePolish.number,
};
const dropped = { ...changes.closedOnGitHub, ...standingLiterals.droppedInMate };
const { acceptedVersion: _accepted, versions: _versions, ...draft } = changes.accepted;

export const automaticChangeRecords = {
  accepted: changes.acceptedByRule,
  merged: changes.mergedByRule,
};

export const failedTryOnMain = {
  ...changes.laterVersion,
  ...standingLiterals.rebuildFailedAuthor,
  previewBuild: {
    ...stoppedWorkBuild,
    id: "try-on-main",
    repo: changes.laterVersion.repo,
    number: changes.laterVersion.number,
    head: changes.laterVersion.acceptedVersion.head,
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
    mergedSha,
    closedAt: mergedAt,
    mergedAt,
    updatedAt: mergedAt,
    acceptedVersion: version,
    versions: [version],
  };
}

const buildingChange = stageChange(4, "Keyboard shortcuts", "e".repeat(40), "2026-01-15T08:27:00Z");
const liveChange = stageChange(2, "Search", "f".repeat(40), "2026-01-15T08:20:00Z");
const failedChange = stageChange(3, "Inbox", "a".repeat(40), "2026-01-15T08:24:00Z");
const buildingJob = {
  id: "stage-shortcuts",
  kind: "deploy",
  service: "web",
  sha: buildingChange.mergedSha,
  ref: buildingChange.mergedSha,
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
  changes: { building: buildingChange, live: liveChange, failed: failedChange },
  jobs: {
    building: buildingJob,
    live: {
      ...buildingJob,
      id: "stage-search",
      sha: liveChange.mergedSha,
      ref: liveChange.mergedSha,
      state: "live",
      at: "2026-01-15T08:21:00Z",
      endedAt: "2026-01-15T08:23:00Z",
    },
    failed: {
      ...buildingJob,
      id: "stage-inbox",
      sha: failedChange.mergedSha,
      ref: failedChange.mergedSha,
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

export const skippedStageReason = "its deploy failed at 2026-01-15 08:14 UTC; Run again to retry";

export function stageNoticePlacement(jobs: ReadonlyArray<HqJob>) {
  const environments = [
    { id: HqEnvironmentId.make("stage"), tier: "stage", sources: ["main"], jobs },
  ] as const;
  return { ladder: applicationLadder({ environments }), environments };
}

export function stageNoticeFixtureRows() {
  const { building, live, failed } = stageNoticeEvidence.jobs;
  return changeNoticeRows(
    [failedTryOnMain, ...Object.values(stageNoticeEvidence.changes)],
    failedTryOnMain.mateProjectId,
    "ada",
    undefined,
    stageNoticePlacement([
      building,
      live,
      { ...failed, state: "skipped", reason: skippedStageReason },
    ]),
  );
}

/** Project on request so unit tests can import the source records during witness replay. */
export function projectChangeNoticeFixtures() {
  return {
    accepted: notice("accepted", [changes.accepted]),
    asked: notice("asks-you", [changes.asked], "ada"),
    acceptedByRule: notice("accepted-by-your-setting", [changes.acceptedByRule]),
    acceptedByAutomatedMate: notice("accepted-by-rule", [
      { ...changes.acceptedByRule, authorUserId: null },
    ]),
    previewFailed: notice("preview-failed", [
      {
        ...draft,
        ...failedDraftTold,
        previewBuild: {
          ...stoppedWorkBuild,
          repo: draft.repo,
          number: draft.number,
          origin: "accept",
          state: "failed",
          at: "2026-01-15T08:09:00.000Z",
        },
      },
    ]),
    newVersion: notice("version-accepted", [changes.laterVersion]),
    pullOpened: notice("pr-opened", [changes.pullOpened]),
    pullUpdated: notice("pr-updated-for-author", [changes.pullUpdated]),
    mergedByRule: notice("merged-by-rule", [changes.mergedByRule]),
    mergedByPerson: notice("merged-by-person", [changes.merged]),
    mergedOnGitHub: notice("merged-on-github", [changes.mergedOnGitHub]),
    closedOnGitHub: notice("your-change-closed-on-github", [changes.closedOnGitHub]),
    dropped: notice("dropped-in-mate", [dropped]),
    mergedPart: notice("merged-as-part-of", [phoneMenu, phonePolish]),
    mergeEnded: notice("automatic-merge-ended", [{ ...changes.refused, asks: false }]),
    commented: notice(
      "commented",
      [discussionLiterals.change],
      undefined,
      () => discussionLiterals.comments,
    ),
  };
}
