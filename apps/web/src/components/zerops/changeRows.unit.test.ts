import { TurnId } from "@t3tools/contracts";
import { assert, expect, it } from "vite-plus/test";

import {
  acceptedBySettingReport,
  brokenReport,
  draftAddressReport,
  mergedAutomaticallyReport,
  mergedLiveReport,
  previewBuildingReport,
  previewFailedReport,
  readingWorkReport,
  standupStoppedReport,
  standupWaitsOnSetupReport,
  twoDraftReport,
  workWithoutVerdictReport,
} from "../../design/change-rows.fixtures";
import type { TimelineEntry } from "../../session-logic";
import { deriveConversationStructure, deriveOutcome } from "../chat/conversation.logic";
import { resultRows } from "../chat/runResult.logic";

// witness: apps/web/src/components/zerops/work/workActivity.logic.ts | if (phase === undefined && reading) return { words: "Reading work status…" }; → if (phase !== undefined && reading) return { words: "Reading work status…" };
it("MN405: The turn result distinguishes a pending Work read from a read with no verdict and keeps its View offer.", () => {
  const { facts, outcome } = readingWorkReport;
  const pending = resultRows(outcome, facts)[0];
  const unproved = resultRows(outcome, workWithoutVerdictReport.facts)[0];
  const live = resultRows(outcome, mergedLiveReport.facts)[0];
  expect(pending?.change?.summary?.phase).toBeTruthy();
  expect(unproved?.change?.summary?.phase).toBe("");
  expect(pending?.change?.summary?.phase).not.toBe(live?.change?.summary?.phase);
  expect(pending?.action).toMatchObject({ kind: "review", label: "View" });
  expect(unproved?.action).toEqual(pending?.action);
  expect(live?.action).toEqual(pending?.action);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | detail?.updatedAt === navigation.updatedAt ? detail.authorUserId : undefined, → detail?.authorUserId,
it("MN307: The result names your setting from matching detail and keeps navigation's press while it reads.", () => {
  const { facts, outcome } = acceptedBySettingReport;
  const change = facts.changes.rows[0]!;
  const record = facts.changes.ended[0]!;
  const current = resultRows(outcome, facts)[0];
  const stale = resultRows(outcome, {
    changes: { ...facts.changes, ended: [{ ...record, updatedAt: "2026-01-15T08:00:00.000Z" }] },
  })[0];
  expect(current?.words).toContain("Accepted by your setting");
  expect(stale?.words).toBe("ready to merge");
  expect(stale?.action).toEqual(current?.action);
  expect(current?.action).toMatchObject({
    kind: "review",
    target: { kind: "change", repository: change.repo, number: change.number },
  });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | activity: standing.activity, → activity: undefined,
it("MN314: The turn result says Checking and offers View while the Preview is getting ready.", () => {
  const { facts, outcome } = previewBuildingReport;
  const change = facts.changes.rows[0]!;
  expect(resultRows(outcome)).toEqual([]);
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: { activity: { words: "Checking", tone: "busy" } },
      action: {
        kind: "review",
        label: "View",
        target: {
          kind: "change",
          groupId: facts.changes.groupId,
          repository: change.repo,
          number: change.number,
        },
      },
    },
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | standing.activity?.tone !== "busy" && → standing.activity?.tone !== "busy" && standing.activity?.tone !== "failed" &&
it("MN315: The turn result says the check did not pass and offers Review for that change.", () => {
  const { facts, outcome } = previewFailedReport;
  const change = facts.changes.rows[0]!;
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: { activity: { words: "Check did not pass", tone: "failed" } },
      action: {
        kind: "review",
        label: "Review",
        target: { kind: "change", repository: change.repo, number: change.number },
      },
    },
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | off: "muted", → off: "attention",
it("MN316: A ready Draft stays neutral in the turn result.", () => {
  const { facts, outcome } = twoDraftReport;
  expect(resultRows(outcome, facts).map((row) => row.tone)).toEqual(["muted", "muted"]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | ok: "ok", → ok: "muted",
it("MN317: The turn result marks a merged change as complete when navigation has dropped it.", () => {
  const { facts, outcome } = mergedAutomaticallyReport;
  const change = facts.changes.ended[0]!;
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      tone: "ok",
      action: {
        kind: "review",
        label: "View",
        target: {
          kind: "change",
          groupId: facts.changes.groupId,
          repository: change.repo,
          number: change.number,
        },
      },
    },
  ]);
});

function handover(
  turnId: TurnId,
  action: "open-change" | "describe-change",
  number: number,
): TimelineEntry {
  const id = `${turnId}:${number}:${action}`;
  const createdAt = "2026-01-15T08:15:00.000Z";
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify({
        pullRequest: number,
        pullRequestUrl: `https://hq.example.test/changes/project/web/${number}`,
      }),
    },
  };
}

// witness: apps/web/src/components/chat/conversation.logic.ts | changes: turnChanges(turn), → changes: turnChanges(turn).slice(-1),
it("MN186: A turn that makes two drafts offers a separate review for each, once per draft. A newer turn takes over the review when its own result can show it.", () => {
  const first = TurnId.make("two-drafts");
  const next = TurnId.make("update-one-draft");
  const { turns } = deriveConversationStructure({
    timelineEntries: [
      handover(first, "open-change", 5),
      handover(first, "describe-change", 5),
      handover(first, "open-change", 6),
      handover(first, "describe-change", 6),
      handover(next, "describe-change", 6),
    ],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const [turn, later] = turns;
  assert(turn !== undefined && later !== undefined);
  const outcome = deriveOutcome({ turn, landed: [] });
  assert(outcome !== null);
  expect(resultRows(outcome)).toEqual([]);
  expect(resultRows(outcome, twoDraftReport.facts).map((row) => row.action)).toMatchObject([
    {
      kind: "review",
      target: { kind: "change", groupId: "project", repository: "web", number: 5 },
    },
    {
      kind: "review",
      target: { kind: "change", groupId: "project", repository: "web", number: 6 },
    },
  ]);
  const earlier = deriveOutcome({ turn, landed: [], later: [later] });
  assert(earlier !== null);
  expect(resultRows(earlier, twoDraftReport.facts).map((row) => row.key)).toEqual(["change:web#5"]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | if (!turn.live && !turn.waiting) { → if (true) {
it("MN278: A later working turn leaves a Draft's result card in place until it can draw a replacement", () => {
  const first = TurnId.make("first-draft");
  const next = TurnId.make("working-on-the-draft");
  const {
    turns: [turn, later],
  } = deriveConversationStructure({
    timelineEntries: [handover(first, "describe-change", 6), handover(next, "describe-change", 6)],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  assert(turn !== undefined && later !== undefined);
  for (const update of [{ live: true }, { waiting: true }]) {
    const earlier = deriveOutcome({ turn, landed: [], later: [{ ...later, ...update }] });
    assert(earlier !== null);
    expect(resultRows(earlier, twoDraftReport.facts).map((row) => row.key)).toEqual([
      "change:web#6",
    ]);
  }
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (opensNothing && service.word === DEV_SERVER_RUNS) continue; → if (opensNothing && service.word === "") continue;
it('MN292: A dev server that only runs, with no address to open, is not told as what a turn left; breaks: every answer ends on a "Dev server running" line the reader can do nothing with', () => {
  const [service] = draftAddressReport.outcome.live;
  assert(service !== undefined);
  const outcome = { ...draftAddressReport.outcome, changes: [] };
  expect(resultRows({ ...outcome, live: [{ ...service, url: null }] })).toEqual([]);
  expect(resultRows({ ...outcome, live: [service] }).map((row) => row.key)).toEqual([
    "service:apppool-1",
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (item.standupStop !== undefined) return → if (item.standupStop === undefined) return
it("MN294: A stand-up zcp stopped before it touched anything offers no fix to its Mate, while what did not go through after it ran still does; breaks: the person is told to ask the Mate to fix a setup it just said only they can unblock", () => {
  const stopped = standupStoppedReport.props;
  expect(resultRows(stopped.outcome, stopped.facts).map((row) => row.action)).toEqual([null]);
  const broken = brokenReport.props;
  expect(
    resultRows(broken.outcome, broken.facts).map((row) => [row.key, row.action?.kind]),
  ).toEqual([
    ["service:docsdev", "fix"],
    ["not-done:op:import-1", "fix"],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | .filter((change) => change.repo === RECIPE_REPO) → .filter((change) => change.repo !== RECIPE_REPO)
it("MN295: A stand-up stopped because something it needs is missing offers Review of the project's open setup change where the result reads one, and no press where it reads none; breaks: the person is not led to the change the setup waits on", () => {
  const waits = standupWaitsOnSetupReport.props;
  expect(resultRows(waits.outcome, waits.facts).map((row) => row.action)).toMatchObject([
    {
      kind: "review",
      target: { kind: "change", groupId: "acme-docs", repository: "group", number: 1 },
    },
  ]);
  const stopped = standupStoppedReport.props;
  expect(resultRows(stopped.outcome, stopped.facts).map((row) => row.action)).toEqual([null]);
});
