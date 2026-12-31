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
import { resumedWords } from "./runCard.logic";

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

const wokeRows = (given: EngineRecords) => {
  const thread = engineThreadOfRecords(key, given);
  if (thread === null) throw new Error("no thread");
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, given),
    isWorking: false,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: s(60),
  });
};

/** What the woken run's card says woke it, by the titles it quotes; null: nothing. */
const wokeOf = (given: EngineRecords) => {
  const rows = wokeRows(given);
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

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | !sameRunDraft(draft, quotedDraft) → draft.number !== quotedDraft.number
it("CS-QUOTEAPP: A turn omits only the quoted Draft from its head. Comparing numbers alone hides the link to another application's Draft after a move.", () => {
  const first = { appId: "app", number: 32 };
  const other = { appId: "other", number: 32 };
  const merged = wokenAbout("draft-merged");
  const notice = {
    id: "check",
    kind: "notice",
    about: { ...other, repo: "web", branch: "b", head: "a".repeat(40), failed: ["preview-build"] },
  } as const;
  const heads = (records: EngineRecords) =>
    wokeRows(records).flatMap((row) =>
      row.kind === "record" && row.woke !== undefined ? [row.drafts ?? []] : [],
    );
  expect(
    heads({
      ...merged,
      runs: [merged.runs[0]!, { ...merged.runs[1]!, about: [first, other] }],
    }),
  ).toEqual([[other]]);
  const answer = noteItem(r(1), 3, "Fixed.");
  expect(
    heads({
      runs: [
        engineRun("c1", 1, {
          about: [other, first],
          summary: { items: 3, calls: {}, answerItemId: answer.id, lastItemSeq: 3 },
        }),
      ],
      items: [
        personItem(r(1), 1, "Fix the build.", { from: { kind: "mate", message: notice } }),
        workItem(r(1), 2, {
          workKind: "shell",
          status: "completed",
          title: "Check the build",
          endedAt: T + 3,
        }),
        answer,
      ],
    }),
  ).toEqual([[first]]);
});

/** A task's brief an expired sign-in refused, then the run that starts it again after a new one. */
const signedInAgain = (startedAt: number | null): EngineRecords => ({
  runs: [
    engineRun("c1", 1, {
      queuedAt: s(0),
      admittedAt: s(0),
      startedAt: null,
      endedAt: s(1),
      end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
      taskId: "task-7",
    } as never),
    engineRun("c1", 2, {
      queuedAt: s(30),
      admittedAt: s(30),
      startedAt,
      endedAt: s(35),
      joins: r(1),
      trigger: { kind: "wake", cause: "signed-in", wakeId: null },
      taskId: "task-7",
      ...(startedAt === null
        ? { end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null } }
        : { summary: { items: 1, calls: {}, answerItemId: `${r(2)}/i/1`, lastItemSeq: 1 } }),
    } as never),
  ],
  items: [
    {
      ...personItem(r(1), 1, "Fit the menu to the picture.", {
        from: { kind: "task", taskId: "task-7", source: { kind: "board" } } as never,
        delivery: { state: "refused", at: null },
      }),
      seq: 1,
      at: s(0),
    },
    ...(startedAt === null ? [] : [{ ...noteItem(r(2), 1, "It fits."), seq: 2, at: s(34) }]),
  ],
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | trigger.cause === SIGNED_IN_WAKE → trigger.cause === "usage-resume"
it("CS-SIGNEDIN: A brief started again after a sign-in stands once as the task's heading, then the Mate's own line that it went on; a start refused again says no such line; breaks: the person reads words nobody wrote, or the work goes on with no word of why", () => {
  const rows = wokeRows(signedInAgain(s(30)));
  const said = rows.map((row) => (row.kind === "event" ? row.event : row.kind));
  expect(said.slice(0, 4)).toEqual([
    "seam",
    "task-ask",
    { type: "resumed", after: "sign-in" },
    "work-line",
  ]);
  expect(resumedWords({ after: "sign-in" }, "Wren").detail).toBe("Wren started the task");
  const refused = wokeRows(signedInAgain(null));
  expect(refused.some((row) => row.kind === "event" && row.event.type === "resumed")).toBe(false);
});
