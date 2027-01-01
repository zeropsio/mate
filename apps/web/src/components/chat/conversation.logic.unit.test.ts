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
import { turnAsks } from "./timelineRows/asks.logic";
import { personRowsOf, taskBriefsOf } from "./timelineRows/personRows.logic";
import { placedRows } from "./timelineRows/placed.logic";
import {
  dismissThreadError,
  threadErrorDismissed,
  threadErrorNotice,
} from "./threadErrorNotice.logic";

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
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], []),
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

// witness: apps/web/src/components/chat/conversation.logic.ts | if (message.notDelivered !== undefined) return "undelivered"; → void 0;
it("CS-RECEIPT-REFUSED: a message that did not reach its agent is never read as seen, reason known or not", () => {
  const drawn = {
    stretchByIndex: new Map([[0, { aside: false, turnId: "t1", turnKey: "k" }]]),
    turns: [],
  } as never;
  const undrawn = { stretchByIndex: new Map(), turns: [] } as never;
  const sent = (notDelivered?: object) =>
    ({
      createdAt: "2026-12-19T00:00:01.000Z",
      turnId: "t1",
      delivered: true,
      notDelivered,
    }) as never;
  const refused = sent({ state: "refused", why: "The agent would not take it." });
  for (const structure of [drawn, undrawn]) {
    expect(messageReceipt(refused, structure, 0)).toBe("undelivered");
    expect(messageReceipt(sent({ state: "unknown" }), structure, 0)).toBe("undelivered");
    expect(messageReceipt(sent(), structure, 0)).toBe("seen");
  }
});

// witness: apps/web/src/components/chat/conversation.logic.ts | return message.delivered === true ? "seen" : "sent"; → return message.turnId != null ? "seen" : "sent";
it("CS-LINE-RECEIPT: Only the engine's word that a run of its own began with a message says its Mate has it, never the turn it names nor a turn after it; one whose words are not in the agent's own turn yet is only sent, though it stands at that turn's head; breaks: a message the Mate never got reads as read because a run named it", () => {
  const undrawn = { stretchByIndex: new Map(), turns: [] } as never;
  const head = {
    stretchByIndex: new Map([[0, { aside: false, turnId: "t1", turnKey: "k" }]]),
    turns: [],
  } as never;
  const message = (more: object) =>
    ({ createdAt: "2026-12-19T00:00:01.000Z", turnId: "t1", ...more }) as never;
  expect(messageReceipt(message({}), undrawn, 0)).toBe("sent");
  expect(messageReceipt(message({ delivered: true }), undrawn, 0)).toBe("seen");
  expect(messageReceipt(message({ inTurn: true }), head, 0)).toBe("sent");
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts | ...(crewRefused === undefined ? {} : { crewRefused }), → ...{},
it("CS-TASK-NOTTAKEN: A task whose named crew did not take it says why on the card that heads it, its own or its proposal's, and a later take's answer replaces an earlier one's; breaks: a task proposed here and given to a crew is done by the Mate alone with no word of it, or its card names the crew of an earlier take", () => {
  const crewRefused = { crewId: "crew2", crew: "Color", reason: "off-main" } as const;
  const source = { kind: "board", putBy: "ana", title: "Fix the footer" } as const;
  const later = { ...crewRefused, crewId: "crew3", crew: "Maps" };
  const at = (boardAsks: ReadonlyArray<object>, takes: ReadonlyArray<object>) => {
    const entries = takes.map((take, index) => ({
      kind: "message",
      id: `m${index}`,
      createdAt: "2026-12-19T00:00:01.000Z",
      message: {
        id: `m${index}`,
        role: "user",
        text: "Brief",
        task: source,
        taskId: "t1",
        ...take,
      },
    })) as never as Parameters<typeof taskBriefsOf>[0];
    const input = { timelineEntries: entries, boardAsks } as never;
    const briefs = taskBriefsOf(entries, input);
    const own = personRowsOf(
      input,
      entries,
      { stretchByIndex: new Map(), turns: [] } as never,
      briefs,
      { resumesToldByPause: new Set() } as never,
    )(entries[0] as never, 0, false);
    return [
      own,
      ...turnAsks({ turnId: "turn", stretches: [] } as never, [], false, input, briefs),
    ].map((row) =>
      row?.kind === "task-ask"
        ? row.crewRefused
        : row?.kind === "board-request"
          ? row.task?.crewRefused
          : row,
    );
  };
  const proposed = { requestId: "ask", taskId: "t1", turnId: "turn", createdAt: "2026-12-19" };
  const first = { crewRefused };
  const second = { crewRefused: later };
  expect(
    [[first], [first, second], [first, second, {}]].map((takes) => ({
      own: at([], takes),
      proposed: at([proposed], takes),
    })),
  ).toEqual([
    { own: [crewRefused], proposed: [null, crewRefused] },
    { own: [later], proposed: [null, later] },
    { own: [undefined], proposed: [null, undefined] },
  ]);
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts | : entry.message.waitsFor !== undefined → : entry.message.waitsFor === undefined
it("CS-LINE-WAITS: A waiting message is held by the limit only where its engine says the limit holds it: one in an archive or behind other messages says that, though the conversation is limited; one whose session opens has its line too; an older engine's queued message keeps the conversation's limit; breaks: a message in an archive promises to go when the limit resets", () => {
  const receipt = (more: object) => {
    const entry = {
      kind: "message",
      id: "m",
      createdAt: "2026-12-19T00:00:01.000Z",
      message: { id: "m", role: "user", text: "And the docs", ...more },
    } as never;
    const row = personRowsOf(
      { timelineEntries: [entry], limit: { kind: "limited", resetsAt: null } as never },
      [entry],
      { stretchByIndex: new Map(), turns: [] } as never,
      {
        briefIds: new Set(),
        briefTasks: new Map(),
        crewRefusals: new Map(),
        askHeads: new Set() as never,
      },
      { resumesToldByPause: new Set() } as never,
    )(entry, 0, false);
    return row?.kind === "message" ? row.receipt : null;
  };
  expect(receipt({ queued: true, waitsFor: { on: "limit" } })).toBe("held");
  expect(receipt({ queued: true, waitsFor: { on: "restore" } })).toBe("queued");
  expect(receipt({ queued: true, waitsFor: { on: "messages", ahead: 2 } })).toBe("queued");
  expect(receipt({ waitsFor: { on: "agent" } })).toBe("queued");
  expect(receipt({ queued: true })).toBe("held");
});

// witness: apps/web/src/components/chat/timelineRows/placed.logic.ts | next.now?.kind === "starting" → next.now?.kind === "paused"
it("CS-LINE-SAIDBELOW: A message whose agent starts leaves the reason to the card right under it, which says it; with no such card, or waiting for anything else, its own line says it; breaks: the same start is told twice, or a waiting message says nothing of why", () => {
  const said = (waitsFor: object, below: ReadonlyArray<object>) => {
    const message = {
      kind: "message",
      id: "m",
      receipt: "queued",
      message: { id: "m", role: "user", text: "And the docs", waitsFor },
    };
    const row = placedRows([message, ...below] as never, [], {})[0];
    return row?.kind === "message" ? row.saidBelow === true : null;
  };
  const card = (now: object | null) => ({
    kind: "record",
    id: "record:1",
    live: true,
    items: [],
    status: null,
    now,
  });
  const starts = card({ kind: "starting", on: "session" });
  expect(said({ on: "agent" }, [starts])).toBe(true);
  expect(said({ on: "agent" }, [])).toBe(false);
  expect(said({ on: "agent" }, [card({ kind: "thinking", messages: [] })])).toBe(false);
  expect(said({ on: "work" }, [starts])).toBe(false);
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
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], []),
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
  localError: string | null = null,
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
  const runCards = engineRunCardsOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], []),
    runCards,
    cardPaging: engineCardPagingOfRecords(key, records),
    isWorking: false,
    activeTurnStartedAt: null,
    endNotice: threadErrorNotice({
      threadKey: key.conversationId,
      session: thread?.session,
      localError,
      cards: runCards,
    }),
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

// witness: apps/web/src/components/chat/threadErrorNotice.logic.ts | localError === null ? engineCardsShowError(input.cards, session) : null → engineCardsShowError(input.cards, session)
it("CS-FAILEDONCE: A failure its run already says is said once, however its words are put, and another one stands at the conversation's end; breaks: a run refused for a lost sign-in says so twice, one line under the other", () => {
  const refused = "Claude Code's login on this project no longer works. Sign in again.";
  expect(failedAndReopened(2, {}, refused)).toEqual(["failed"]);
  expect(failedAndReopened(2, {}, refused, "The Mate did not answer.")).toEqual([
    "failed",
    "notice",
  ]);
});

const crashes = (held: number, reported: number) => {
  const end = { kind: "crashed", reason: "The agent's process exited." } as const;
  const runs = [1, 2].map((ordinal) =>
    engineRun(key.conversationId, ordinal, {
      end,
      endSource: "inferred-from-crash",
      queuedAt: started + ordinal * second,
      admittedAt: started + ordinal * second,
      startedAt: started + ordinal * second,
      endedAt: started + (ordinal + 1) * second,
      summary: { items: 1, calls: {}, answerItemId: null, lastItemSeq: 1 },
    }),
  );
  const latest = runs[reported - 1]!;
  const records = {
    runs: runs.slice(0, held),
    items: runs
      .slice(0, held)
      .map((run) => personItem(run.id, 1, "Read server.js", { at: run.startedAt! })),
    row: engineRow(key.environmentId, key.conversationId, {
      state: { kind: "failed", errorLine: end.reason },
      latestRun: { id: latest.id, end, endedAt: latest.endedAt, turnState: "error" },
    }),
  };
  const thread = engineThreadOfRecords(key, records)!;
  const shell = engineShellThreadOfRecords(key, records, {
    ...thread,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
  })!;
  const runCards = engineRunCardsOfRecords(key, records);
  return {
    timelineEntries: deriveTimelineEntries(thread.messages, []),
    runCards,
    latestTurn: shell.latestTurn,
    isWorking: false,
    activeTurnStartedAt: null,
    endNotice: threadErrorNotice({
      threadKey: key.conversationId,
      session: shell.session,
      localError: null,
      cards: runCards,
    }),
  };
};

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | sessionError(row.state.errorLine, latest?.id) → sessionError(row.state.errorLine, held?.latestRunId ?? latest?.id)
it("CS-FAILURE-ORDER: Each crash shows until its own card reports it. An earlier crash with the same words can hide the next one.", () => {
  const notices = (held: number, reported: number) =>
    deriveMessagesTimelineRows(crashes(held, reported)).filter((row) => row.kind === "error")
      .length;
  expect([notices(1, 2), notices(2, 1), notices(2, 2)]).toEqual([1, 0, 0]);
});

// witness: apps/web/src/components/chat/threadErrorNotice.logic.ts | failure.word === "not-known" ? error : failure.run → error
it("CS-FAILURE-DISMISS: Dismissing a crash hides it on reopening the conversation. The next crash stays visible even if the agent reports the same reason.", () => {
  dismissThreadError(crashes(0, 1).endNotice!);
  expect(threadErrorDismissed(crashes(0, 1).endNotice!)).toBe(true);
  expect(threadErrorDismissed(crashes(1, 2).endNotice!)).toBe(false);
});

// witness: apps/web/src/components/chat/threadErrorNotice.logic.ts | failure.word === "not-known" ? error : failure.run → failure.run
it("CS-FAILURE-DISMISS-UNKNOWN: Dismissing a failure whose run is not known hides those words alone; breaks: one dismissed failure hides every later one that names no run", () => {
  const session = engineThreadOfRecords(key, { runs: [], items: [] })?.session;
  const notice = (lastError: string) =>
    threadErrorNotice({
      threadKey: "thread-unknown",
      session: { ...session!, lastError },
      localError: null,
      cards: {},
    })!;
  dismissThreadError(notice("Its run state cannot be read."));
  expect(threadErrorDismissed(notice("Its run state cannot be read."))).toBe(true);
  expect(threadErrorDismissed(notice("The agent's process exited."))).toBe(false);
});

// witness: apps/web/src/components/chat/threadErrorNotice.logic.ts | if (failure?.word === "shown") return null; → if (failure?.word === "not-shown") return null;
it("CS-FAILURE-BACK: A run refused before it started, whose message went back to its sender, says why once; breaks: the refusal is said twice, or nowhere", () => {
  const records = {
    runs: [
      engineRun(key.conversationId, 1, {
        startedAt: null,
        end: { kind: "failed", reason: "The project has no room.", next: null },
      }),
    ],
    items: [
      personItem(run1, 1, "Read server.js", { delivery: { state: "refused", at: null } as never }),
    ],
  };
  const thread = engineThreadOfRecords(key, records)!;
  const runCards = engineRunCardsOfRecords(key, records);
  expect(thread.messages).toEqual([]);
  const rows = deriveMessagesTimelineRows({
    timelineEntries: [],
    runCards,
    isWorking: false,
    activeTurnStartedAt: null,
    endNotice: threadErrorNotice({
      threadKey: key.conversationId,
      session: thread.session,
      localError: null,
      cards: runCards,
    }),
  });
  expect(rows.flatMap((row) => (row.kind === "event" ? [row.event.type] : [row.kind]))).toEqual([
    "failed",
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
