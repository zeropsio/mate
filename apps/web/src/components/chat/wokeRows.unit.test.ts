// What woke a run nobody wrote to start, read from its record (docs/internals/zerops/conversation.md).
import {
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
  workItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import { expect, it } from "vite-plus/test";
import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const r = (n: number) => `c1/r/${n}`;
const T = 1_760_000_000_000;
const s = (sec: number) => T + sec * 1000;

/**
 * A person's run started two background commands; the first ended between runs, at `firstEnd`,
 * the second at `secondEnd`; a run the agent opened itself began at 30, its record naming
 * `wokenBy`.
 */
const records = (
  wokenBy: ReadonlyArray<string> | undefined,
  firstEnd: number,
  secondEnd = 50,
): EngineRecords => ({
  runs: [
    engineRun("c1", 1, {
      queuedAt: s(0),
      admittedAt: s(0),
      startedAt: s(0),
      endedAt: s(10),
      summary: { items: 4, calls: {}, answerItemId: `${r(1)}/i/4`, lastItemSeq: 4 },
    } as never),
    engineRun("c1", 2, {
      queuedAt: s(30),
      admittedAt: s(30),
      startedAt: s(30),
      endedAt: s(35),
      joins: r(1),
      trigger: {
        kind: "wake",
        cause: "self",
        wakeId: null,
        ...(wokenBy === undefined ? {} : { wokenBy }),
      },
      summary: { items: 1, calls: {}, answerItemId: `${r(2)}/i/1`, lastItemSeq: 1 },
    } as never),
  ],
  items: [
    { ...personItem(r(1), 1, "Run the suites."), seq: 1, at: s(0) },
    {
      ...workItem(r(1), 2, {
        workKind: "command",
        status: "completed",
        title: "Unit suite",
        endedAt: s(firstEnd),
      } as never),
      seq: 2,
      at: s(1),
    },
    {
      ...workItem(r(1), 3, {
        workKind: "command",
        status: "completed",
        title: "Browser suite",
        endedAt: s(secondEnd),
      } as never),
      seq: 3,
      at: s(2),
    },
    { ...noteItem(r(1), 4, "Both started."), seq: 4, at: s(9) },
    { ...noteItem(r(2), 1, "The unit suite passed."), seq: 5, at: s(34) },
  ],
});

/** What the woken run's card says woke it, by the titles it quotes; null: nothing. */
const wokeOf = (given: EngineRecords) => {
  const thread = engineThreadOfRecords(key, given);
  if (thread === null) throw new Error("no thread");
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      [],
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, given),
    isWorking: false,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: s(60),
  });
  // Quoted inside its card, or a line over it where the card holds none of its lines.
  const said = rows.flatMap((row) =>
    row.kind === "background"
      ? row.entries.map((entry) => entry.label)
      : row.kind === "record" && row.woke !== undefined
        ? [JSON.stringify(row.woke)]
        : [],
  );
  return said.length === 0 ? null : said;
};

// witness: apps/web/src/components/chat/timelineRows/backgroundRows.logic.ts | const named = trigger?.kind === "wake" ? (trigger.wokenBy ?? []) : []; → const named = [...finishedTasks.keys()];
it("CS-WOKE-QUOTE: A run the agent opened itself quotes what its record names as having woken it: the task named, never another that ended between the runs, also one whose end landed after the run began; a run whose record names nothing says nothing of what woke it; breaks: a wake quotes every task that ended before it by the clock, or a late word goes unquoted", () => {
  expect({
    named: wokeOf(records(["work-2"], 20, 25)),
    both: wokeOf(records(["work-2", "work-3"], 20, 25)),
    late: wokeOf(records(["work-2"], 33)),
    unnamed: wokeOf(records(undefined, 20, 25)),
  }).toEqual({
    named: ["Unit suite"],
    both: ["Unit suite", "Browser suite"],
    late: ["Unit suite"],
    unnamed: null,
  });
});

/** A person's run, then a run a wake started on its own (`cause`) about Draft #32 of `app`, with a call. */
const wokenAbout = (cause: string): EngineRecords => ({
  runs: [
    engineRun("c1", 1, {
      queuedAt: s(0),
      admittedAt: s(0),
      startedAt: s(0),
      endedAt: s(10),
      summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
    } as never),
    engineRun("c1", 2, {
      queuedAt: s(30),
      admittedAt: s(30),
      startedAt: s(30),
      endedAt: s(35),
      trigger: { kind: "wake", cause, wakeId: "w1" },
      about: [{ appId: "app", number: 32 }],
      summary: { items: 2, calls: {}, answerItemId: `${r(2)}/i/2`, lastItemSeq: 2 },
    } as never),
  ],
  items: [
    { ...personItem(r(1), 1, "Ship the greeting."), seq: 1, at: s(0) },
    { ...noteItem(r(1), 2, "Handed over #32."), seq: 2, at: s(9) },
    {
      ...workItem(r(2), 1, {
        workKind: "command",
        status: "completed",
        title: "Request main's routes",
        endedAt: s(33),
      } as never),
      seq: 3,
      at: s(31),
    },
    { ...noteItem(r(2), 2, "Main's preview shows the greeting."), seq: 4, at: s(34) },
  ],
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |         first?.trigger.kind === "wake" && first.trigger.cause === DRAFT_MERGED_WAKE →         first?.trigger.kind === "wake"
it("CS-WOKE-MERGED: A run a merged Draft's wake started quotes that Draft as what woke it, and a run another wake started about the same Draft quotes nothing of a merge; breaks: a Mate's turn after its Draft merged pops up with no word of why it started", () => {
  expect({
    merged: wokeOf(wokenAbout("draft-merged")),
    other: wokeOf(wokenAbout("check")),
  }).toEqual({
    merged: [JSON.stringify({ kind: "merged", draft: { appId: "app", number: 32 } })],
    other: null,
  });
});
