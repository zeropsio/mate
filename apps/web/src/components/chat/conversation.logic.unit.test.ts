import {
  engineCardPagingOfRecords,
  engineRun,
  engineRow,
  engineRunCardsOfRecords,
  engineShellThreadOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { USAGE_LIMIT_RESUME_PROMPT } from "@t3tools/shared/userAsk";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import type { ItemFrom, RunEnd, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { messageReceipt, unrecoveredFailures } from "./conversation.logic";
import { threadErrorNotice } from "./threadErrorNotice.logic";

const key = { environmentId: "env-ada", conversationId: "thread-ada" };
const run1 = "thread-ada/r/1";
const run2 = "thread-ada/r/2";
const second = 1_000;
const started = engineRun("thread-ada", 1).startedAt ?? 0;

/**
 * A run Claude's session limit refused before it did anything: its only words are the limit's
 * notice, and its end a failure with no cause; then the server's resume message runs it again.
 */
const refusedThenResumed = () => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        endedAt: started + 2 * second,
        end: { kind: "failed", reason: "The turn failed.", next: null },
        summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        queuedAt: started + 3_600 * second,
        admittedAt: started + 3_600 * second,
        startedAt: started + 3_600 * second,
        endedAt: started + 3_620 * second,
        summary: { items: 2, calls: {}, answerItemId: `${run2}/i/2` as never, lastItemSeq: 2 },
      }),
    ],
    items: [
      personItem(run1, 1, "Read server.js", { at: started }),
      noteItem(run1, 2, "You've hit your session limit · resets 11am (UTC)", {
        at: started + second,
      }),
      personItem(run2, 1, USAGE_LIMIT_RESUME_PROMPT, { at: started + 3_600 * second }),
      noteItem(run2, 2, "server.js hands each request to its route.", {
        at: started + 3_610 * second,
      }),
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], [], []),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    isWorking: false,
    activeTurnStartedAt: null,
  });
};

// witness: apps/web/src/components/chat/conversation.logic.ts |       live || pausedByLimit →       live
it("CS-LIMIT-ONCE: A run a usage limit refused is told once, by its pause, which says when the work was picked up again; breaks: the refusal reads as a failed turn, its limit notice as the Mate's words, and the reset as a row of its own", () => {
  const rows = refusedThenResumed();
  expect(rows.filter((row) => row.kind === "pause").map((row) => row.resumedAt !== null)).toEqual([
    true,
  ]);
  expect(rows.some((row) => row.kind === "event")).toBe(false);
  expect(rows.flatMap((row) => (row.kind === "message" ? [row.message.text] : []))).not.toContain(
    "You've hit your session limit · resets 11am (UTC)",
  );
});

/**
 * A message Claude's weekly limit refused, then the person's Continue on Codex: the engine runs it
 * again in the same card, on the other agent, which answers and ends as `end` says.
 */
const continuedOnAgent = (end: RunEnd = { kind: "completed" }) => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        agent: { driver: "claudeAgent", switched: false },
        endedAt: started + 2 * second,
        end: { kind: "usage-limit", resetsAt: started + 86_400 * second },
        summary: { items: 2, calls: {}, answerItemId: null, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        agent: { driver: "codex", switched: true },
        trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
        joins: run1 as never,
        queuedAt: started + 600 * second,
        admittedAt: started + 600 * second,
        startedAt: started + 600 * second,
        endedAt: started + 605 * second,
        end,
        summary: {
          items: 1,
          calls: {},
          answerItemId: end.kind === "completed" ? (`${run2}/i/1` as never) : null,
          lastItemSeq: 3,
        },
      }),
    ],
    items: [
      personItem(run1, 1, "Greet me", { at: started }),
      noteItem(run1, 2, "You've hit your weekly limit · resets Dec 16, 2am (UTC)", {
        at: started + second,
      }),
      noteItem(run2, 1, "Hi!", { at: started + 602 * second, seq: 3 }),
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread?.messages ?? [],
      [],
      deriveWorkLogEntries(thread?.activities ?? []),
    ),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    isWorking: false,
    activeTurnStartedAt: null,
  });
};

// witness: apps/web/src/components/chat/timelineRows/pauses.logic.ts |     if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind === "usage-limit") →     if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind !== "usage-limit")
it("CS-ONANOTHER: Work a usage limit held that went on with another agent is picked up when that agent's run started, on that agent, and the work does not repeat the provider's own limit words or a wait; breaks: Codex answers under a limit row that still offers Continue, until the next message", () => {
  const rows = continuedOnAgent();
  expect(
    rows.flatMap((row) => (row.kind === "pause" ? [[row.resumedAt, row.resumedOn]] : [])),
  ).toEqual([[new Date(started + 600 * second).toISOString(), "Codex"]]);
  expect(JSON.stringify(rows)).not.toContain("weekly limit");
  expect(rows.some((row) => row.kind === "event")).toBe(false);
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |     const pausedHere = !wentOn && (pause !== null || turn.limitOnly); →     const pausedHere = pause !== null || turn.limitOnly;
it("CS-WENTONHEAD: A card a usage limit held that went on with another agent is drawn as the run it was, its head on that agent, under the pause it was picked up from; breaks: the other agent's answer stands bare under the limit's line, with no head saying which agent wrote it", () => {
  const rows = continuedOnAgent();
  const pauseAt = rows.findIndex((row) => row.kind === "pause");
  const headAt = rows.findIndex((row) => row.kind === "work-line");
  const head = rows[headAt];
  expect([
    pauseAt !== -1 && pauseAt < headAt,
    head?.kind === "work-line" ? head.agent : null,
  ]).toEqual([true, "Codex"]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |       live || pausedByLimit →       live || refusal.limit !== null
it("CS-FAILEDPASTLIMIT: Work a usage limit held that went on with another agent and then failed says why it broke off, as any failed run does; breaks: the head reads worked 32s with nothing under it and nothing to press, while the menu says the conversation holds the error", () => {
  const reason = "Free usage limit reached. Connect a provider or switch models.";
  const rows = continuedOnAgent({ kind: "failed", reason, next: null });
  expect(
    rows.flatMap((row) =>
      row.kind === "record" ? [[row.status?.face, row.status?.brokeOff?.reason]] : [],
    ),
  ).toEqual([["brokeOff", reason]]);
});

/**
 * A message Claude's weekly limit cut before it answered, then the person's Continue: the engine's
 * usage resume joins the limited run and is taken up (admitted, its session not begun yet), and the
 * menu row names that run on. The view reads the thread the row lays over the records; until the
 * records hold the resume (`recordsHoldIt`), the row alone names it.
 */
const continuedAfterLimit = (recordsHoldIt: boolean) => {
  const run3 = "thread-ada/r/3";
  const limited = engineRun("thread-ada", 1, {
    endedAt: started + 2 * second,
    end: { kind: "usage-limit", resetsAt: started + 86_400 * second },
    summary: { items: 2, calls: {}, answerItemId: null, lastItemSeq: 2 },
  });
  const resume = engineRun("thread-ada", 3, {
    trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
    joins: run1 as never,
    state: "admitted",
    queuedAt: started + 600 * second,
    admittedAt: started + 600 * second,
    startedAt: null,
    endedAt: null,
    end: null,
  });
  const records = {
    runs: recordsHoldIt ? [limited, resume] : [limited],
    items: [
      personItem(run1, 1, "Greet me", { at: started }),
      noteItem(run1, 2, "You've hit your weekly limit · resets Dec 16, 2am (UTC)", {
        at: started + second,
      }),
    ],
    row: engineRow(key.environmentId, key.conversationId, {
      state: { kind: "working", since: started + 600 * second, waitsOnHelpers: false },
      activeRunId: run3 as never,
      latestRun: { id: run3 as never, end: null, endedAt: null, turnState: "running" },
    }),
  };
  const v1 = { id: key.conversationId, projectId: "project-ada", session: null, latestTurn: null };
  const shell = engineShellThreadOfRecords(key, records, v1 as never);
  const thread = engineThreadOfRecords(key, records);
  const runningTurnId = (shell?.session?.activeTurnId ?? null) as TurnId | null;
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread?.messages ?? [],
      [],
      deriveWorkLogEntries(thread?.activities ?? []),
    ),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    latestTurn: shell?.latestTurn ?? null,
    runningTurnId,
    isWorking: true,
    activeTurnStartedAt: null,
  });
  return { rows, runningTurnId };
};

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     latestRunId: latest?.id ?? null, →     latestRunId: latest === null ? null : rootOf(latest).id,
it("CS-RESUMEONECARD: A usage resume that joins the run its limit cut goes on in that run's card, which says what the resume does now and is the turn at work; breaks: Continue on a limit pause drew a second working card under the first, reading Checking access under Starting its session, for as long as the resume ran", () => {
  const { rows, runningTurnId } = continuedAfterLimit(true);
  const cards = rows.flatMap((row) => (row.kind === "record" ? [row] : []));
  expect(cards.map((card) => [card.now, card.turnId === runningTurnId])).toEqual([
    [{ kind: "starting", on: "admission" }, true],
  ]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |   const awaitsItsCard = cards.length > 0 && waiting === undefined; →   const awaitsItsCard = cards.length > 0 && waiting !== undefined;
it("CS-RESUMEBEFORERECORDS: A usage resume the menu row names before the conversation's records hold it draws no card of its own: the limit's pause stands until the records put the resume in the limited run's card; breaks: Continue drew a second working card under the pause for the moment the row led the records, which then went", () => {
  const { rows } = continuedAfterLimit(false);
  expect(
    rows.flatMap((row) => (row.kind === "pause" || row.kind === "record" ? [row.kind] : [])),
  ).toEqual(["pause"]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |   return turn.live ? "sent" : null; →   return turn.live ? "sent" : "seen";
it("CS-RECEIPT-FACT: A message drawn in a turn it did not begin reads as read only from its Mate's pickup time (`takenAt`): without it, it is sent while the turn runs and claims nothing once the turn ended, whatever the Mate did after it; breaks: work after it, or the turn's answer, passes for the Mate having read it", () => {
  const turn = (live: boolean) => ({
    key: "k",
    turnId: "t1",
    live,
    answer: { kind: "message" },
    stretches: [{ entries: [{ kind: "message", createdAt: "2026-12-19T00:00:05.000Z" }] }],
  });
  const structure = (live: boolean) =>
    ({
      stretchByIndex: new Map([[0, { aside: true, turnId: "t1", turnKey: "k" }]]),
      turns: [turn(live)],
    }) as never;
  const sent = { createdAt: "2026-12-19T00:00:01.000Z" } as never;
  const taken = {
    createdAt: "2026-12-19T00:00:01.000Z",
    takenAt: "2026-12-19T00:00:02.000Z",
  } as never;
  expect(messageReceipt(sent, structure(true), 0)).toBe("sent");
  expect(messageReceipt(sent, structure(false), 0)).toBeNull();
  expect(messageReceipt(taken, structure(false), 0)).toBe("seen");
  expect(messageReceipt(taken, structure(true), 0)).toBe("seen");
});

/** Messages sent one after another, each refused before the Mate did anything. */
const refusedMessages = (reasons: ReadonlyArray<string>, from?: ItemFrom) => {
  const runs = reasons.map((reason, index) =>
    engineRun("thread-ada", index + 1, {
      queuedAt: started + index * 60 * second,
      admittedAt: started + index * 60 * second,
      startedAt: started + index * 60 * second,
      endedAt: started + (index * 60 + 2) * second,
      end: { kind: "failed", reason, next: null },
      summary: { items: 1, calls: {}, answerItemId: null, lastItemSeq: 1 },
    }),
  );
  const records = {
    runs,
    items: reasons.map((_, index) =>
      personItem(`thread-ada/r/${index + 1}`, 1, "Read server.js", {
        at: started + index * 60 * second,
        ...(from === undefined ? {} : { from }),
      }),
    ),
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], [], []),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    latestTurn: thread?.latestTurn ?? null,
    isWorking: false,
    activeTurnStartedAt: null,
  }).flatMap((row) =>
    row.kind === "event" && row.event.type === "failed" ? [row.event.again?.run ?? null] : [],
  );
};

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | status.latest === true && status.brokeOff.settled !== true → status.latest !== true && status.brokeOff.settled !== true
it("CS-TRY-AGAIN: A message refused before its Mate did anything offers Try again where it is the conversation's last, going on with its own run, and an earlier one offers nothing; breaks: a conversation ends on a failure with nothing to press, or an old failure runs again", () => {
  expect(refusedMessages(["Claude was signed out.", "The model was not found."])).toEqual([
    null,
    run2,
  ]);
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | status.latest === true && status.brokeOff.settled !== true → status.latest === true
it("CS-SETTLED-AGAIN: A notice whose run broke off offers Try again while its change needs the Mate, and nothing once it settled; breaks: a Mate is sent after a clash that is already repaired", () => {
  const about = {
    appId: "app",
    repo: "web",
    number: 5,
    branch: "lending",
    head: "a".repeat(40),
    conflict: { version: 1, paths: ["page.ts"] },
  };
  const message = { id: "notice-1", kind: "notice", about } as const;
  const refused = (item: Extract<ItemFrom, { kind: "mate" }>["message"]) =>
    refusedMessages(["Claude was signed out."], { kind: "mate", message: item });
  expect(refused(message)).toEqual([run1]);
  expect(refused({ ...message, settled: "obsolete" })).toEqual([null]);
});

/** A run that failed, opened anew: the page holds its record and none of its lines yet. */
const failedAndReopened = (
  items: number,
  calls: Readonly<Record<string, number>>,
  reason = "The model was not found.",
  lastError: string | null = null,
) => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        endedAt: started + 32 * second,
        end: { kind: "failed", reason, next: null },
        summary: { items, calls, answerItemId: null, lastItemSeq: items },
      }),
    ],
    items: [personItem(run1, 1, "Read server.js", { at: started })],
    spans: [{ runId: run1, from: null, to: 1, reading: null }],
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], [], []),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    cardPaging: engineCardPagingOfRecords(key, records),
    isWorking: false,
    activeTurnStartedAt: null,
    endNotice: threadErrorNotice({ error: lastError }),
  }).flatMap((row) =>
    row.kind === "record"
      ? [row.status?.face]
      : row.kind === "event"
        ? [row.event.type]
        : row.kind === "error"
          ? ["notice"]
          : [],
  );
};

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |       !unheld && →       true &&
it("CS-FAILEDWORKED: A run that failed after it worked keeps its card and its steps when the conversation is opened again, and one that failed before it did anything is its failure alone; breaks: after a reload a run that worked for half a minute reads Didn't start, and what it did can no longer be opened", () => {
  // The person's words, a call of its own, and the error's line.
  expect(failedAndReopened(3, { mcp: 1 })).toEqual(["brokeOff"]);
  // The person's words and the error's line alone.
  expect(failedAndReopened(2, {})).toEqual(["failed"]);
});

// witness: apps/web/src/components/chat/timelineRows/tail.logic.ts | input.endNotice.error?.includes(lastTurn.brokeOff.reason) === true; → input.endNotice.words.includes(lastTurn.brokeOff.reason);
it("CS-FAILEDONCE: A failure its run already says is said once, however its words are put, and another one stands at the conversation's end; breaks: a run refused for a lost sign-in says so twice, one line under the other", () => {
  const refused = "Claude Code's login on this project no longer works. Sign in again.";
  expect(failedAndReopened(2, {}, refused, refused)).toEqual(["failed"]);
  expect(failedAndReopened(2, {}, refused, "The Mate did not answer.")).toEqual([
    "failed",
    "notice",
  ]);
});

/** A setup or an import by the services it names; `failed` are the ones an import could not make. */
const creation = (
  kind: "bootstrap" | "import",
  phase: ZeropsOperation["phase"],
  hostnames: ReadonlyArray<string>,
  more: { readonly failed?: ReadonlyArray<string>; readonly made?: ReadonlyArray<string> } = {},
): ZeropsOperation => ({
  key: `${kind}:${phase}:${hostnames.join()}`,
  kind,
  phase,
  anchorAt: "2026-12-26T10:00:00.000Z",
  anchorActivityId: "call",
  turnId: "run",
  subject: hostnames.join(", ") || (kind === "import" ? "the services" : "the project"),
  kicker: "",
  voice: "",
  voiceSource: "mate",
  statusWord: "",
  steps:
    kind === "bootstrap"
      ? []
      : hostnames.map((id) => ({
          id,
          label: id,
          state: phase === "failed" && (more.failed ?? hostnames).includes(id) ? "failed" : "done",
          stateLabel: "",
        })),
  links: [],
  callIds: ["call"],
  hasResult: true,
  ...(hostnames[0] === undefined ? {} : { target: { hostname: hostnames[0] } }),
  ...(more.made === undefined ? {} : { made: more.made }),
});

// witness: packages/client-runtime/src/zerops/model/madeServices.ts |   return wanted.every((hostname) => made.has(hostname)); →   return made.size > 0;
it("CS-MADELATER: A setup or an import that failed stops standing once later ones made every service it was to make, in any order and in one go or several, and stands while one of them is missing; breaks: the card says Setup failed over an app that was set up after all, or hides the service nobody made", () => {
  const app = creation("bootstrap", "failed", ["apppool", "db"]);
  const cache = creation("import", "failed", ["cache"]);
  const pair = creation("import", "failed", ["db", "cache"], { failed: ["cache"] });
  const stands = (failed: ZeropsOperation, ...later: ReadonlyArray<ZeropsOperation>) =>
    unrecoveredFailures([failed, ...later]).includes(failed);
  expect({
    otherOrder: stands(app, creation("bootstrap", "done", ["db", "apppool"])),
    inTwo: stands(
      app,
      creation("bootstrap", "done", ["db"]),
      creation("bootstrap", "done", ["apppool"]),
    ),
    namedNone: stands(
      creation("bootstrap", "failed", []),
      creation("bootstrap", "done", ["apppool"]),
    ),
    restOfAnImport: stands(pair, creation("import", "done", ["cache"])),
    withinASetupGivenUp: stands(cache, creation("bootstrap", "reset", [], { made: ["cache"] })),
  }).toEqual({
    otherOrder: false,
    inTwo: false,
    namedNone: false,
    restOfAnImport: false,
    withinASetupGivenUp: false,
  });
  expect({
    anotherService: stands(app, creation("bootstrap", "done", ["mailpool"])),
    onlyPart: stands(app, creation("bootstrap", "done", ["apppool"])),
    notFinished: stands(app, creation("bootstrap", "uncertain", ["apppool", "db"])),
    madeNotSetUp: stands(app, creation("import", "done", ["apppool", "db"])),
  }).toEqual({ anotherService: true, onlyPart: true, notFinished: true, madeNotSetUp: true });
});
