import type { HqChange } from "@t3tools/shared/hqChanges";

import { changeNoticeRows, type ChangeNoticeRow } from "../changeNotices.ts";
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

export const changeNoticeFixtures = {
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
