import { TurnId } from "@t3tools/contracts";
import { assert, expect, it } from "vite-plus/test";

import { handedChanges } from "../../design/handed-work.fixtures";
import {
  acceptedBySettingReport,
  acceptedBySettingWork,
  brokenReport,
  mergedAutomaticallyReport,
  partsRunningReport,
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
    target: { kind: "change", number: change.number },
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
        target: { kind: "change", number: change.number },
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
        pullRequestUrl: `https://hq.example.test/changes/project/${number}`,
      }),
    },
  };
}

/** A call of the turn that names no change: what a turn reworking a Draft does before it pushes. */
function reading(turnId: TurnId): TimelineEntry {
  const id = `${turnId}:read`;
  const createdAt = "2026-01-15T08:20:00.000Z";
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_logs",
      tone: "tool",
      toolInput: {},
      toolLifecycleStatus: "completed",
    },
  };
}

// witness: apps/web/src/components/chat/runResult.logic.ts | return (outcome.cards ?? []).flatMap((own) => { → return outcome.changes.flatMap((own) => {
it("MN532: A turn draws the work cards placed at it, never every change it left: a Draft a later turn worked on again draws its one card at that later turn, and the turn that opened it draws only the others; breaks: a Draft has two cards, or its card stays above the turn that last worked on it", () => {
  const first = TurnId.make("two-drafts");
  const next = TurnId.make("update-one-draft");
  const { turns } = deriveConversationStructure({
    runCards: {},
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
  const { cards } = conversationWorkPlacement(
    turns,
    () => false,
    () => false,
    new Set(),
    [],
  );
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

// witness: apps/web/src/components/chat/conversation.logic.ts | const named = atWork(turn) ? draftsAtWork({ subject, named: open }) : subject; → const named = subject;
it("MN-HEADATWORK: A turn its Mate is at work on names on its head the Drafts it is at work on, as their cards say their Mate is changing them: what it names, or where it names none yet every Draft the conversation named or whose copy it holds that has not ended, and once it is no longer at work only what it names; breaks: the Mate reworks a Draft after the person's feedback and its working head says nothing of which Draft, a turn that starts something new claims the Drafts already merged, a Draft its project setup opened is missing from the head while its card says the Mate is changing it, or an ended turn's head names every Draft", () => {
  const opened = TurnId.make("opens-two");
  const rework = TurnId.make("reworks");
  const entries = (reworkEntries: ReadonlyArray<TimelineEntry>) =>
    deriveConversationStructure({
      runCards: {},
      timelineEntries: [
        handover(opened, "open-change", 5),
        handover(opened, "open-change", 6),
        ...reworkEntries,
      ],
      latestTurn: null,
      runningTurnId: null,
      isWorking: false,
      activeTurnStartedAt: null,
    }).turns;
  const named = (
    turns: ReturnType<typeof entries>,
    atWork: boolean,
    ended: ReadonlyArray<number> = [],
    held: ReadonlyArray<number> = [],
  ) => {
    const { drafts } = conversationWorkPlacement(
      turns,
      () => false,
      (turn) => atWork && turn.key === turns.at(-1)?.key,
      new Set(ended),
      held.map((number) => ({ number })),
    );
    return turns.map((turn) => drafts.get(turn.key)?.map((draft) => draft.number) ?? []);
  };
  const unknown = entries([reading(rework)]);
  const known = entries([reading(rework), handover(rework, "describe-change", 6)]);
  expect({
    atWorkUnknown: named(unknown, true),
    atWorkMerged: named(unknown, true, [5]),
    atWorkHolds: named(unknown, true, [5, 6], [7]),
    atWorkKnown: named(known, true, [], [7]),
    ended: named(unknown, false),
  }).toEqual({
    atWorkUnknown: [
      [5, 6],
      [5, 6],
    ],
    atWorkMerged: [[5, 6], [6]],
    atWorkHolds: [[5, 6], [7]],
    atWorkKnown: [[5, 6], [6]],
    ended: [[5, 6], []],
  });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (opensNothing && service.word === DEV_SERVER_RUNS) continue; → if (opensNothing && service.word === "") continue;
it('MN292: A dev server that only runs, with no address to open, is not told as what a turn left; breaks: every answer ends on a "Dev server running" line the reader can do nothing with', () => {
  const [service] = partsRunningReport.props.outcome.live;
  assert(service !== undefined);
  const { outcome } = partsRunningReport.props;
  expect(resultRows({ ...outcome, live: [{ ...service, url: null }] })).toEqual([]);
  expect(resultRows({ ...outcome, live: [service] }).map((row) => row.key)).toEqual([
    "service:docsdev",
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

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | .filter((change) => change.repos.some(({ repo }) => repo === RECIPE_REPO)) → .filter((change) => change.repos.some(({ repo }) => repo !== RECIPE_REPO))
it("MN295: A stand-up stopped because something it needs is missing offers Review of the project's open setup change where the result reads one, and no press where it reads none; breaks: the person is not led to the change the setup waits on", () => {
  const waits = standupWaitsOnSetupReport.props;
  expect(resultRows(waits.outcome, waits.facts).map((row) => row.action)).toMatchObject([
    {
      kind: "review",
      target: { kind: "change", groupId: "acme-docs", number: 1 },
    },
  ]);
  const stopped = standupStoppedReport.props;
  expect(resultRows(stopped.outcome, stopped.facts).map((row) => row.action)).toEqual([null]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |         found === null || →         false ||
it("MN-DEVLOGS: A dev server's log read in a turn says nothing about whether it runs: the turn's report keeps what the turn last found of it, and a turn that only read its logs reports nothing of it; breaks: a turn that read the logs of a running dev server ends on \"appdev Dev server not running\"", () => {
  const call = (key: string, action: string, running?: boolean) =>
    ({
      kind: "operation",
      operation: {
        key,
        kind: "devServer",
        phase: "done",
        anchorAt: "2026-12-07T13:00:00Z",
        settledAt: "2026-12-07T13:00:00Z",
        target: { hostname: "appdev" },
        subject: "appdev",
        statusWord: "Done",
        steps: [],
        links: [{ url: "https://appdev.example.app" }],
        devServer: { action, ...(running === undefined ? {} : { running }) },
      },
    }) as const;
  const report = (entries: ReadonlyArray<ReturnType<typeof call>>) => {
    const turn = {
      key: "t1",
      live: false,
      limitOnly: false,
      span: { opener: null },
      stretches: [{ entries }],
    } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
    return deriveOutcome({ turn, landed: [] })?.live.map((service) => service.word) ?? [];
  };
  expect(report([call("start", "start", true), call("logs", "logs")])).toEqual([
    "Dev server running",
  ]);
  expect(report([call("logs", "logs")])).toEqual([]);
});
