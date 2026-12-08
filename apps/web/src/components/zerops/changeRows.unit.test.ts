import { TurnId } from "@t3tools/contracts";
import { assert, expect, it } from "vite-plus/test";

import { handedChanges } from "../../design/handed-work.fixtures";
import {
  acceptedBySettingReport,
  acceptedBySettingWork,
  brokenReport,
  draftAddressReport,
  mergedAutomaticallyReport,
  previewBuildingReport,
  previewFailedReport,
  standupStoppedReport,
  standupWaitsOnSetupReport,
  twoDraftReport,
} from "../../design/change-rows.fixtures";
import type { TimelineEntry } from "../../session-logic";
import {
  conversationWorkPlacement,
  deriveConversationStructure,
  deriveOutcome,
} from "../chat/conversation.logic";
import { resultRows } from "../chat/runResult.logic";

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | detail?.updatedAt === navigation.updatedAt ? detail.authorUserId : undefined, → detail?.authorUserId,
it("MN307: The result names your setting from matching detail and keeps navigation's press while it reads.", () => {
  const { facts, outcome } = acceptedBySettingReport;
  const change = acceptedBySettingWork.rows[0]!;
  const record = acceptedBySettingWork.ended[0]!;
  const current = resultRows(outcome, facts)[0];
  const stale = resultRows(outcome, {
    changes: handedChanges({
      ...acceptedBySettingWork,
      ended: [{ ...record, updatedAt: "2026-01-15T08:00:00.000Z" }],
    }),
  })[0];
  expect(current?.words).toContain("Accepted by your setting");
  expect(stale?.words).toBe("ready to merge");
  expect(stale?.action).toEqual(current?.action);
  expect(current?.action).toMatchObject({
    kind: "review",
    target: { kind: "change", repository: change.repo, number: change.number },
  });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | const label = status.press === "Stop" ? "View" : (askToMerge?.label ?? button); → const label = status.press === "Stop" ? "Review" : (askToMerge?.label ?? button);
it("MN314: The turn result shows the reported Preview build progress with Stop and View when the reader can stop it.", () => {
  const { facts, outcome } = previewBuildingReport;
  const change = facts.changes.reading.changes[0]!;
  const build = change.previewBuild;
  assert(build !== undefined);
  expect(resultRows(outcome)).toEqual([]);
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: {
        status: {
          place: "preview",
          kind: "building",
          build: { progress: { number: 1, total: 3 } },
          stop: { buildId: build.id },
        },
      },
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

// witness: apps/web/src/components/chat/runResult.logic.ts | label: review && askToMerge === undefined ? "Review" : (label ?? "Review"), → label: review && askToMerge === undefined ? "View" : (label ?? "Review"),
it("MN315: The turn result shows the failed Preview's reason and offers Review for that change.", () => {
  const { facts, outcome } = previewFailedReport;
  const change = facts.changes.reading.changes[0]!;
  const reason = change.previewBuild?.parts?.[0]?.reason;
  assert(reason !== undefined);
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: {
        status: { place: "preview", kind: "failed", sentence: expect.stringContaining(reason) },
      },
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
  expect(resultRows(outcome, facts)).toMatchObject([{ tone: "ok", action: null }]);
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

// witness: apps/web/src/components/chat/runResult.logic.ts | return (outcome.cards ?? []).flatMap((own) => { → return outcome.changes.flatMap((own) => {
it("MN532: A turn draws the work cards placed at it, never every change it left: a Draft a later turn worked on again draws its one card at that later turn, and the turn that opened it draws only the others; breaks: a Draft has two cards, or its card stays above the turn that last worked on it", () => {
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
  const { cards } = conversationWorkPlacement(turns, () => false);
  const drawn = (at: typeof turn, after: ReadonlyArray<typeof turn>) => {
    const outcome = deriveOutcome({ turn: at, landed: [], later: after, cards: cards.get(at.key) });
    return outcome === null
      ? []
      : resultRows(outcome, twoDraftReport.facts).map((row) => row.change?.link.number);
  };
  expect({ first: drawn(turn, [later]), later: drawn(later, []) }).toEqual({
    first: [5],
    later: [6],
  });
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

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | .filter((change) => change.repo === RECIPE_REPO) → .filter((change) => change.repo !== RECIPE_REPO)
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
