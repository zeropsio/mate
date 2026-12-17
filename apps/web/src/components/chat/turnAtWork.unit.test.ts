// What a Mate's turn at work works on, read by its head and by every Draft's card from one answer.
import {
  callItem,
  engineConversationsAtWorkOfRecords,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
  workItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import type { RunRecord } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  deriveTimelineEntries,
  deriveWorkLogEntries,
  type TimelineEntry,
} from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const r = (n: number) => `c1/r/${n}`;
/** The Drafts numbered, of the application the hand-overs below name. */
const D = (...numbers: ReadonlyArray<number>) =>
  numbers.map((number) => ({ appId: "project", number }));
const T = 1_760_000_000_000;
const s = (sec: number) => T + sec * 1000;

const ended = (n: number, patch: Partial<RunRecord> = {}) =>
  engineRun("c1", n, {
    queuedAt: s(n * 10),
    admittedAt: s(n * 10),
    startedAt: s(n * 10),
    endedAt: s(n * 10 + 5),
    ...patch,
  });
const running = (n: number, patch: Partial<RunRecord> = {}) =>
  ended(n, { state: "running", end: null, endedAt: null, ...patch });
/** The Mate's own turn, which the engine joined to the run `joins` (`Run.joins`). */
const selfTurn = (joins: number) =>
  ({
    trigger: { kind: "wake", cause: "self", wakeId: null },
    joins: r(joins),
  }) as Partial<RunRecord>;

/**
 * One conversation whose last run is at work, as the server gives it: each run's record, and the row
 * naming what its runs at work are about (`ConversationRowState.about`), which the server reads over
 * every run at work, never a copy of the running run's record.
 */
const conversation = (
  runs: ReadonlyArray<RunRecord>,
  items: EngineRecords["items"],
  about: ReadonlyArray<number>,
): EngineRecords => {
  const atWork = runs.at(-1)!;
  return {
    runs,
    items,
    row: engineRow("e1", "c1", {
      state: {
        kind: "working",
        since: s(0),
        waitsOnHelpers: false,
        ...(about.length === 0 ? {} : { about: D(...about) }),
      },
      activeRunId: atWork.id,
      latestRun: { id: atWork.id, end: null, endedAt: null },
    }),
  };
};

/**
 * What each head of the conversation names, and what its Drafts' cards say its Mate is changing;
 * `notices`, what HQ said of its Drafts meanwhile.
 */
const named = (records: EngineRecords, notices: ReadonlyArray<TimelineEntry> = []) => {
  const thread = engineThreadOfRecords(key, records);
  if (thread === null) throw new Error("no thread");
  const rows = deriveMessagesTimelineRows({
    timelineEntries: [
      ...deriveTimelineEntries(thread.messages, [], deriveWorkLogEntries(thread.activities)),
      ...notices,
    ],
    runCards: engineRunCardsOfRecords(key, records),
    isWorking: true,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: s(100),
  });
  const heads = rows.flatMap((row) => (row.kind === "record" ? [row.drafts ?? []] : []));
  return {
    heads: heads.map((drafts) => drafts.map((draft) => draft.number)),
    cards: engineConversationsAtWorkOfRecords(key, records).flatMap(({ about }) =>
      about.map((draft) => draft.number),
    ),
  };
};

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |           card.workingOn = (card.about ?? []).filter((draft) => →           card.workingOn = rowWorksOn.filter((draft) =>
it("CS-HEADATWORK: A turn at work names on its head the Drafts its own runs are about of those its row says its runs at work are about, which every Draft's card holds as being changed: a free message beside a Draft an earlier turn worked on names none, an aimed one with a steer aimed at another names both, the Mate's own turn after a hidden compaction names the aimed run's, and a free message while an earlier aimed turn's build still runs names none while that Draft's card holds; breaks: a free turn's working head names the Draft another turn handed over and left a build running for", () => {
  const opened = ended(1, { about: D(5) });
  const said = (n: number, text: string) => ({
    ...personItem(r(n), 1, text),
    seq: n * 10,
    at: s(n * 10),
  });
  const wrote = (n: number) => ({
    ...noteItem(r(n), 2, "On it."),
    seq: n * 10 + 1,
    at: s(n * 10 + 1),
  });
  const opener = [said(1, "Add server rendering"), wrote(1)];
  const build = {
    ...workItem(r(1), 3, { workKind: "shell", title: "pnpm build" }),
    seq: 13,
    at: s(13),
  };
  const handsOver = {
    ...callItem(r(1), 4, {
      step: "mcp",
      tool: { name: "zerops_workflow" },
      words: "zerops_workflow",
      shows: { toolName: "zerops_workflow", input: { action: "describe-change", handover: true } },
      result: {
        toolName: "zerops_workflow",
        resultText: JSON.stringify({
          pullRequest: 5,
          pullRequestUrl: "https://hq.example.test/changes/project/5",
        }),
      },
    } as never),
    seq: 14,
    at: s(14),
  };
  expect({
    free: named(
      conversation(
        [opened, running(2)],
        [...opener, said(2, "The loading states are poorly done")],
        [],
      ),
    ),
    steered: named(
      conversation(
        [opened, running(2, { about: D(5, 6) })],
        [...opener, said(2, "The hydration flickers"), wrote(2)],
        [5, 6],
      ),
    ),
    compacted: named(
      conversation(
        [
          opened,
          ended(2, {
            trigger: { kind: "wake", cause: "compaction", wakeId: null },
            joins: r(1),
            maintenance: true,
            about: D(5),
          } as never),
          running(3, { ...selfTurn(2), about: D(5) }),
        ],
        [...opener, wrote(3)],
        [5],
      ),
    ),
    besideBuild: named(
      conversation(
        [opened, running(2)],
        [...opener, build, handsOver, said(2, "The loading states are poorly done")],
        [5],
      ),
    ),
  }).toEqual({
    free: { heads: [[5], []], cards: [] },
    steered: { heads: [[5], [5, 6]], cards: [5, 6] },
    compacted: { heads: [[5]], cards: [5] },
    besideBuild: { heads: [[5], []], cards: [5] },
  });
});

// witness: apps/web/src/components/chat/conversation.logic.ts |         ? turnSubject(card.workingOn) →         ? turnSubject(card.workingOn.filter((draft) => draft.number !== 5))
it("CS-HEADMERGED: A Draft merged while a turn aimed at it works stays on that turn's head while it works and once it is over, as what the turn worked on; breaks: the working head drops the Draft as HQ says it merged, and the finished head names it again", () => {
  const aimed = [
    { ...personItem(r(1), 1, "Fix #5's hydration"), seq: 10, at: s(10) },
    { ...noteItem(r(1), 2, "Fixed."), seq: 11, at: s(11) },
  ];
  const merged: TimelineEntry = {
    kind: "change-notice",
    id: "app#5:merged",
    createdAt: new Date(s(12)).toISOString(),
    event: {
      phraseKey: "merged",
      key: "app#5:merged",
      changeRef: { appId: "app", number: 5, title: "Hydration" },
      at: new Date(s(12)).toISOString(),
    },
  } as never;
  const working = conversation([running(1, { about: D(5) })], aimed, [5]);
  const over = { runs: [ended(1, { about: D(5) })], items: aimed };
  expect({
    working: named(working, [merged]).heads,
    over: named(
      {
        ...over,
        row: engineRow("e1", "c1", {
          latestRun: { id: r(1), end: { kind: "completed" }, endedAt: s(15) },
        } as never),
      },
      [merged],
    ).heads,
  }).toEqual({ working: [[5]], over: [[5]] });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |           (atWork || row.value.state.kind === "waiting") && →           atWork &&
it("CS-HEADWAITING: A turn waiting on the person's approval names on its head what it would at work, its own runs' share of what its row says its runs at work are about, never a Draft a helper of it handed over before it waits; breaks: the waiting head names a Draft its card offers to accept", () => {
  const opened = ended(1, { about: D(5) });
  const opener = [
    { ...personItem(r(1), 1, "Add server rendering"), seq: 10, at: s(10) },
    { ...noteItem(r(1), 2, "On it."), seq: 11, at: s(11) },
  ];
  const handsOver = {
    ...callItem(r(2), 2, {
      by: { kind: "helper", helperId: "h1" },
      step: "mcp",
      tool: { name: "zerops_workflow" },
      words: "zerops_workflow",
      shows: { toolName: "zerops_workflow", input: { action: "describe-change", handover: true } },
      result: {
        toolName: "zerops_workflow",
        resultText: JSON.stringify({
          pullRequest: 6,
          pullRequestUrl: "https://hq.example.test/changes/project/6",
        }),
      },
    } as never),
    seq: 21,
    at: s(21),
  };
  const waiting = (run: RunRecord, about: ReadonlyArray<number>): EngineRecords => ({
    runs: [opened, run],
    items: [
      ...opener,
      { ...personItem(r(2), 1, "Tidy the README"), seq: 20, at: s(20) },
      handsOver,
    ],
    row: engineRow("e1", "c1", {
      state: {
        kind: "waiting",
        on: "approval",
        words: null,
        ...(about.length === 0 ? {} : { about: D(...about) }),
      },
      activeRunId: run.id,
      latestRun: { id: run.id, end: null, endedAt: null },
    }),
  });
  expect({
    free: named(waiting(running(2), [])),
    aimed: named(waiting(running(2, { about: D(5) }), [5])),
  }).toEqual({
    free: { heads: [[5], []], cards: [] },
    aimed: { heads: [[5], [5]], cards: [5] },
  });
});
