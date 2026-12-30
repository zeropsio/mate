// The conversation's behaviour contract (docs/internals/zerops/conversation.md): what a person
// sees of a turn in each state of its engine records, as the rows the timeline draws from them.
import type { MessageWaitsFor } from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import {
  callItem,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  markerItem,
  noteItem,
  personItem,
  workItem,
  type EngineRecords,
} from "@t3tools/client-runtime/data/fixtures";
import type { RuntimeSubagent } from "@t3tools/client-runtime/state/subagentRuntime";
import { crewLandedLine } from "@t3tools/shared/crewPieces";
import { expect, it } from "vite-plus/test";
import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { engineRunCards } from "@t3tools/client-runtime/data";
import { crewToldOf } from "../../zerops/crew/crewTold";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { deriveConversationStructure } from "./conversation.logic";
import { helperRecord } from "./helpers.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const r = (n: number) => `c1/r/${n}`;
const T = 1_760_000_000_000;
const s = (sec: number) => T + sec * 1000;
const run = (n: number, from: number, to: number | null, patch: object = {}) =>
  engineRun("c1", n, {
    queuedAt: s(from),
    admittedAt: s(from),
    startedAt: s(from),
    endedAt: to === null ? null : s(to),
    ...(to === null ? { state: "running", end: null } : {}),
    ...patch,
  } as never);
let seq = 0;
const at = <I extends { seq: number; at: number }>(item: I, sec: number): I => ({
  ...item,
  seq: ++seq,
  at: s(sec),
});
const states: Record<string, () => EngineRecords> = {
  wordsOnly: () => ({
    runs: [
      run(1, 0, 4, {
        summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
      }),
    ],
    items: [at(personItem(r(1), 1, "Add the footer."), 0), at(noteItem(r(1), 2, "Done."), 3)],
  }),
  ended: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 3, calls: { Bash: 1 }, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "Add the footer."), 0),
      at(callItem(r(1), 2), 2),
      at(noteItem(r(1), 3, "Done."), 9),
    ],
  }),
  running: () => ({
    runs: [run(1, 0, null)],
    items: [at(personItem(r(1), 1, "Add the footer."), 0), at(callItem(r(1), 2), 2)],
  }),
  steerFirst: () => ({
    runs: [run(1, 0, null)],
    items: [
      at(personItem(r(1), 1, "Look at the logs."), 0),
      at(
        personItem(r(1), 2, "How long will it take?", {
          delivery: { state: "steered", at: s(1) },
        } as never),
        1,
      ),
    ],
  }),
  crewTells: () => ({
    runs: [run(1, 0, null)],
    items: [
      at(personItem(r(1), 1, "Build the slot picker."), 0),
      at(callItem(r(1), 2), 2),
      at(
        noteItem(r(1), 3, "[Crew task card] Piece 13 “Slot picker” · landed meanwhile", {
          card: {
            kind: "message",
            taskId: "task-13",
            number: 13,
            title: "Slot picker",
            why: `${crewLandedLine({ handle: "max", number: 12, title: "Delivery dates" })}\nTake it in with crew_take_landed.`,
            doneWhen: null,
            links: [{ kind: "crewmate", handle: "max" }],
          },
        } as never),
        4,
      ),
    ],
  }),
  steerThenWords: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 3, calls: {}, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "Look at the logs."), 0),
      at(
        personItem(r(1), 2, "How long will it take?", {
          delivery: { state: "steered", at: s(2) },
        } as never),
        2,
      ),
      at(noteItem(r(1), 3, "About a minute."), 9),
    ],
  }),
  queuedWaiting: () => ({
    runs: [
      run(1, 0, null),
      engineRun("c1", 2, {
        state: "queued",
        queuedAt: s(5),
        admittedAt: null,
        startedAt: null,
        endedAt: null,
        end: null,
      } as never),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(callItem(r(1), 2), 2),
      at(personItem(r(2), 1, "Two."), 5),
    ],
  }),
  queuedUnread: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
      }),
      run(2, 30, null, {
        joins: r(1),
        trigger: { kind: "wake", cause: "self", wakeId: "w1" },
      }),
      engineRun("c1", 3, {
        state: "queued",
        queuedAt: s(40),
        admittedAt: null,
        startedAt: null,
        endedAt: null,
        end: null,
      } as never),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(noteItem(r(1), 2, "Started."), 9),
      at(callItem(r(2), 1), 32),
      at(personItem(r(3), 1, "Two.", { delivery: { state: "queued", at: null } }), 40),
    ],
  }),
  queuedTwo: () => ({
    runs: [
      run(1, 0, null),
      ...[2, 3].map((n) =>
        engineRun("c1", n, {
          state: "queued",
          queuedAt: s(n + 3),
          admittedAt: null,
          startedAt: null,
          endedAt: null,
          end: null,
        } as never),
      ),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(callItem(r(1), 2), 2),
      at(personItem(r(2), 1, "Two.", { delivery: { state: "queued", at: null } }), 5),
      at(personItem(r(3), 1, "Three.", { delivery: { state: "queued", at: null } }), 6),
    ],
  }),
  queuedAfter: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 3, calls: { Bash: 1 }, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      }),
      run(2, 10, null),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(callItem(r(1), 2), 2),
      at(personItem(r(2), 1, "Two."), 5),
      at(noteItem(r(1), 3, "Done."), 9),
      at(callItem(r(2), 2), 11),
    ],
  }),
  unheld: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 3, calls: { Bash: 1 }, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      }),
      run(2, 30, 35, {
        trigger: { kind: "wake", cause: "work-finished", wakeId: "w1" },
        summary: { items: 1, calls: { Bash: 1 }, answerItemId: null, lastItemSeq: 1 },
      }),
      run(3, 60, 70, {
        summary: { items: 2, calls: {}, answerItemId: `${r(3)}/i/2`, lastItemSeq: 2 },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(callItem(r(1), 2), 2),
      at(noteItem(r(1), 3, "Done."), 9),
      at(personItem(r(3), 1, "Three."), 60),
      at(noteItem(r(3), 2, "Also done."), 69),
    ],
  }),
  woken: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 3, calls: {}, answerItemId: `${r(1)}/i/3`, lastItemSeq: 3 },
      }),
      run(2, 30, 35, {
        joins: r(1),
        trigger: { kind: "wake", cause: "work-finished", wakeId: "w1" },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(workItem(r(1), 2), 2),
      at(noteItem(r(1), 3, "Started."), 9),
      at(noteItem(r(2), 1, "It finished."), 34),
    ],
  }),
  stopped: () => ({
    runs: [
      run(1, 0, 6, {
        end: { kind: "stopped", by: { kind: "person", subject: "user-ada" } },
        stopAsked: { at: s(5) },
      }),
    ],
    items: [at(personItem(r(1), 1, "One."), 0), at(callItem(r(1), 2), 2)],
  }),
  stopUnanswered: () => ({
    runs: [
      run(1, 0, 60, {
        end: { kind: "stopped", by: { kind: "person", subject: "user-ada" } },
        endSource: "stop-unanswered",
        stopAsked: { at: s(5) },
      }),
    ],
    items: [at(personItem(r(1), 1, "One."), 0), at(callItem(r(1), 2), 2)],
  }),
  limited: () => ({
    runs: [run(1, 0, 6, { end: { kind: "usage-limit" } })],
    items: [at(personItem(r(1), 1, "One."), 0), at(callItem(r(1), 2), 2)],
  }),
  restartCut: () => ({
    runs: [run(1, 0, 6, { end: { kind: "cut-by-restart" } })],
    items: [at(personItem(r(1), 1, "One."), 0), at(callItem(r(1), 2), 2)],
  }),
  restartWaits: () => ({
    runs: [
      run(1, 0, 6, { end: { kind: "cut-by-restart", continuedBy: r(2) } }),
      run(2, 8, 12, {
        joins: r(1),
        end: {
          kind: "cut-by-restart",
          continuedBy: null,
          notContinued: "cut by 3 restarts in a row",
        },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(callItem(r(1), 2), 2),
      at(callItem(r(2), 1), 10),
    ],
  }),
  compaction: () => ({
    runs: [
      run(1, 0, 10, {
        summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
      }),
      run(2, 11, 40, {
        trigger: { kind: "wake", cause: "compaction", wakeId: "w2" },
        maintenance: true,
        joins: r(1),
      }),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(noteItem(r(1), 2, "Done."), 9),
      at(markerItem(r(2), 1, { kind: "compacted" } as never), 30),
    ],
  }),
  nextDay: () => ({
    runs: [
      run(1, 0, 4, {
        summary: { items: 2, calls: {}, answerItemId: `${r(1)}/i/2`, lastItemSeq: 2 },
      }),
      run(2, 90000, 90004, {
        summary: { items: 2, calls: {}, answerItemId: `${r(2)}/i/2`, lastItemSeq: 2 },
      }),
    ],
    items: [
      at(personItem(r(1), 1, "One."), 0),
      at(noteItem(r(1), 2, "Done."), 3),
      at(personItem(r(2), 1, "Two."), 90000),
      at(noteItem(r(2), 2, "Done again."), 90003),
    ],
  }),
};
const keep = [
  "kind",
  "seam",
  "turnId",
  "live",
  "face",
  "unfinished",
  "worked",
  "wrote",
  "workedMs",
  "receipt",
  "aside",
  "cardOver",
  "cardKey",
  "askedSince",
  "atWork",
  "starting",
];
const flat = (o: Record<string, unknown>) =>
  keep
    .filter((k) => o[k] !== null && o[k] !== undefined)
    .map((k) => `${k}=${typeof o[k] === "object" ? JSON.stringify(o[k]) : String(o[k])}`)
    .join(" ");
/** A row as the contract reads it: what it is, whose turn, its standing, never its words' copy or its look. */
const shapeOf = (rows: ReadonlyArray<object>) =>
  (rows as ReadonlyArray<Record<string, unknown>>).map((row) => {
    const st = row.status as Record<string, unknown> | undefined | null;
    const items = Array.isArray(row.items)
      ? " items=" + (row.items as Array<{ kind: string }>).map((i) => i.kind).join(",")
      : "";
    const msg = row.message as { role?: string; text?: string } | undefined;
    return (
      flat(row) +
      (msg ? ` msg=${msg.role}:${msg.text}` : "") +
      items +
      (st
        ? " | " + flat(st) + (st.now ? " now=" + String((st.now as { kind?: string }).kind) : "")
        : "")
    );
  });
const NOW = s(60);
/** Each card the records draw, by its id, with the runs it holds. */
const cardsOfState = (name: string) => {
  seq = 0;
  const cards = engineRunCardsOfRecords(key, states[name]!());
  return Object.fromEntries(
    Object.entries(cards).map(([id, card]) => [id, card.runs.map((run) => run.id)]),
  );
};
const rowsOfState = (name: string) => {
  seq = 0;
  const records = states[name]!();
  const thread = engineThreadOfRecords(key, records);
  if (thread === null) return null;
  const isWorking = records.runs.some((x) => x.turnState === "running");
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, records),
    isWorking,
    activeTurnStartedAt: isWorking ? (thread.latestTurn?.startedAt ?? null) : null,
    latestTurn: thread.latestTurn,
    runningTurnId: isWorking ? (thread.latestTurn?.turnId ?? null) : null,
    nowMs: NOW,
  });
};

const shapeOfState = (name: string) => {
  const rows = rowsOfState(name);
  return rows === null ? ["no thread"] : shapeOf(rows);
};

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | if (working) { → if (false) {
it("CS-TURN-CARD: A person's turn is one card under their message: at work, its card stands live with its working row; ended after work, a settled card with the answer under it; ended with words alone, the worked line over the answer and no card; breaks: a turn draws as loose parts with no card, or a finished card holds its working row", () => {
  expect(
    Object.fromEntries(["running", "ended", "wordsOnly"].map((name) => [name, shapeOfState(name)])),
  ).toEqual({
    running: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:Add the footer.",
      "kind=record turnId=c1/r/1 live=true items=step | live=true face=working worked=true",
      "kind=working cardKey=msg:send-c1/r/1-1",
      "kind=card-end",
    ],
    ended: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:Add the footer.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=step | live=false face=idle worked=true wrote=true workedMs=10000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
      "kind=message aside=false msg=assistant:Done.",
    ],
    wordsOnly: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:Add the footer.",
      "kind=work-line turnId=c1/r/1 live=false face=idle worked=false wrote=true workedMs=4000",
      "kind=message aside=false msg=assistant:Done.",
    ],
  });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ? waitsBehind(run) → ? undefined
it("CS-QUEUED-LINE: A message sent into a working run is one bubble in that run's card and no line above it, also once a run of that card ended with an answer and the next run is a card of its own; breaks: a sent message stands twice, above the card and in it", () => {
  expect(
    Object.fromEntries(["queuedWaiting", "queuedAfter"].map((name) => [name, shapeOfState(name)])),
  ).toEqual({
    queuedWaiting: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=true items=step,person | live=true face=working worked=true",
      "kind=working cardKey=msg:send-c1/r/1-1",
      "kind=card-end",
    ],
    queuedAfter: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=step | live=false face=idle worked=true wrote=true workedMs=10000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
      "kind=message aside=false msg=assistant:Done.",
      "kind=record turnId=c1/r/2 live=true items=step,person | live=true face=working worked=true",
      "kind=working cardKey=turn:c1/r/2",
      "kind=card-end",
    ],
  });
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |     rows.push(...exchanges); →     rows.splice(rows.findLastIndex((row) => row.kind === "record"), 0, ...exchanges);
it("CS-QUEUED-UNREAD: A message still waiting in the queue behind the working run, a turn the agent opened itself included, stands queued after that run's card, where its own card will follow it; breaks: the queued message stands between the message that started the run and the run's card", () => {
  expect(shapeOfState("queuedUnread")).toEqual([
    "kind=seam seam=day",
    "kind=message receipt=seen aside=false msg=user:One.",
    "kind=work-line turnId=c1/r/1 live=false face=idle worked=false wrote=true workedMs=10000",
    "kind=message aside=false askedSince=send-c1/r/3-1 msg=assistant:Started.",
    "kind=record turnId=c1/r/2 live=true items=step | live=true face=working worked=true",
    "kind=working cardKey=turn:c1/r/2",
    "kind=card-end",
    "kind=message receipt=queued aside=true msg=user:Two.",
  ]);
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |         else if (delivery !== null) →         else if (delivery !== null || stretch.lead.message.queued === true)
it("CS-QUEUED-FOLD: Messages waiting in a row behind the working run stand after its card in the order sent, each once, and the card holds no line of them; breaks: the card also says the waiting messages are next, so each is said twice", () => {
  expect(shapeOfState("queuedTwo")).toEqual([
    "kind=seam seam=day",
    "kind=message receipt=seen aside=false msg=user:One.",
    "kind=record turnId=c1/r/1 live=true items=step | live=true face=working worked=true",
    "kind=working cardKey=msg:send-c1/r/1-1",
    "kind=card-end",
    "kind=message receipt=queued aside=true msg=user:Two.",
    "kind=message receipt=queued aside=true msg=user:Three.",
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       run.summary.answerItemId !== null && →       run.summary.answerItemId === undefined &&
it("CS-WOKEN-CARD: A run woken after its turn answered, by a background command it started, is a card of its own under that answer; breaks: a woken run continues a card that already answered, above its answer", () => {
  expect(Object.fromEntries(["woken"].map((name) => [name, shapeOfState(name)]))).toEqual({
    woken: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=helpers | live=false face=idle worked=true wrote=true workedMs=10000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
      "kind=message aside=false msg=assistant:Started.",
      "kind=record turnId=c1/r/2 live=false cardOver=turn:c1/r/2 items=note | live=false face=idle worked=false wrote=true workedMs=5000",
      "kind=card-end cardOver=turn:c1/r/2",
    ],
  });
});

// witness: apps/web/src/components/chat/conversation.logic.ts | (run?.end?.kind === "stopped" || run?.end?.kind === "cut-by-restart") → (run?.end?.kind === "cut-by-restart")
it("CS-STOPPED-FACE: A run its person stopped and a run a restart cut both end on the stopped face, unfinished; a run cut at a usage limit is unfinished on the plain face; breaks: a stopped run reads as finished, or a usage limit reads as stopped", () => {
  expect(
    Object.fromEntries(
      ["stopped", "restartCut", "limited"].map((name) => [name, shapeOfState(name)]),
    ),
  ).toEqual({
    stopped: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=step | live=false face=stopped unfinished=true worked=true workedMs=6000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
    ],
    restartCut: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=step | live=false face=stopped unfinished=true worked=true workedMs=6000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
    ],
    limited: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=step | live=false face=idle unfinished=true worked=true workedMs=6000",
      "kind=card-end cardOver=msg:send-c1/r/1-1",
    ],
  });
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | lastRun?.endSource === "stop-unanswered" → lastRun?.endSource === undefined
it("CS-STOP-UNANSWERED: A turn whose agent did not answer the Stop says so on its card, and one that answered it does not; breaks: a person waits a minute on their Stop and never learns why", () => {
  const unansweredOf = (name: string) =>
    rowsOfState(name)?.find((each) => each.kind === "record")?.status?.stopUnanswered;
  expect(unansweredOf("stopUnanswered")).toBe(true);
  expect(unansweredOf("stopped")).toBeUndefined();
});

// witness: apps/web/src/components/chat/conversation.logic.ts | ("manual" as const) → ("none" as const)
it("CS-RESTART-WAITS: A turn a restart cut again and the Mate does not carry on by itself waits for its person on its card, for the run it cut last, the one Continue goes on with; breaks: the card offers no Continue, so the work stands until the person thinks of writing", () => {
  const row = rowsOfState("restartWaits")?.find((each) => each.kind === "record");
  expect(row?.status?.interruption).toMatchObject({ turnId: r(2), continuation: "manual" });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | run.maintenance && → !run.maintenance &&
it("CS-COMPACTION: The engine's own compaction after an answer draws no card: the turn it joined reads as it did when it answered; breaks: the engine's compaction draws an empty card after the answer", () => {
  expect({
    cards: cardsOfState("compaction"),
    ...Object.fromEntries(["compaction"].map((name) => [name, shapeOfState(name)])),
  }).toEqual({
    cards: { "c1/r/1": ["c1/r/1"] },
    compaction: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=work-line turnId=c1/r/1 live=false face=idle worked=false wrote=true workedMs=10000",
      "kind=message aside=false msg=assistant:Done.",
    ],
  });
});

// witness: apps/web/src/components/chat/timelineRows/seams.logic.ts | day !== lastDay) { → lastDay === null) {
it("CS-DAY-LINE: A turn on a later day opens with that day's line, and the conversation is dated once at its top; breaks: a turn on another day reads as the same day, or lines of time repeat", () => {
  expect(Object.fromEntries(["nextDay"].map((name) => [name, shapeOfState(name)]))).toEqual({
    nextDay: [
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:One.",
      "kind=work-line turnId=c1/r/1 live=false face=idle worked=false wrote=true workedMs=4000",
      "kind=message aside=false askedSince=send-c1/r/2-1 msg=assistant:Done.",
      "kind=seam seam=day",
      "kind=message receipt=seen aside=false msg=user:Two.",
      "kind=work-line turnId=c1/r/2 live=false face=idle worked=false wrote=true workedMs=4000",
      "kind=message aside=false msg=assistant:Done again.",
    ],
  });
});

const iso = (sec: number) => new Date(s(sec)).toISOString();
const helperStep = (id: string, kind: string, sec: number): OrchestrationThreadActivity =>
  ({
    id,
    tone: "tool",
    kind,
    summary: "Ran command",
    turnId: null,
    createdAt: iso(sec),
    payload: { agentId: "h1", itemType: "command_execution", title: "Ran command", detail: "ls" },
  }) as unknown as OrchestrationThreadActivity;
const helper = (patch: Partial<RuntimeSubagent>) =>
  ({
    id: "h1",
    kind: "subagent",
    title: "Review",
    role: null,
    model: null,
    effort: null,
    status: "running",
    activationCount: 1,
    usage: null,
    progress: null,
    lastToolName: null,
    result: null,
    error: null,
    outputFile: null,
    parentAgentId: null,
    agentIndex: null,
    phaseIndex: null,
    phaseTitle: null,
    attempt: null,
    workflowName: null,
    phases: [],
    runHandles: null,
    recentActivity: [],
    prompt: null,
    toolUseId: "tu1",
    spawnedBy: null,
    startedAt: iso(0),
    firstSeenAt: iso(0),
    completedAt: null,
    updatedAt: iso(2),
    ...patch,
  }) as unknown as RuntimeSubagent;
const steps = [helperStep("a1", "tool.updated", 1), helperStep("a2", "tool.completed", 2)];
const helperShape = (patch: Partial<RuntimeSubagent>, nowSec: number) => {
  const record = helperRecord({ helper: helper(patch), activities: steps, nowMs: s(nowSec) });
  return record === null ? ["none"] : shapeOf([record]);
};

// witness: apps/web/src/components/chat/helpers.logic.ts | const live = isActiveSubagentStatus(helper.status); → const live = false;
it("CS-HELPER-RECORD: A helper's record is live while the helper runs, settled once it ended or failed, and on the stopped face once cancelled, its steps its own; breaks: a helper that ended still reads at work, or a running helper's record reads settled", () => {
  expect({
    running: helperShape({}, 3),
    ended: helperShape(
      { status: "completed" as never, result: "All good.", completedAt: iso(3) },
      9,
    ),
    failed: helperShape({ status: "failed" as never, error: "Broke.", completedAt: iso(3) }, 9),
    cancelled: helperShape({ status: "cancelled" as never, completedAt: iso(3) }, 9),
  }).toEqual({
    running: [
      "kind=record turnId=helper:h1 live=true items=step | live=true face=working worked=true atWork=true",
    ],
    ended: [
      "kind=record turnId=helper:h1 live=false cardOver=turn:helper:h1 items=step | live=false face=idle worked=true wrote=true",
    ],
    failed: [
      "kind=record turnId=helper:h1 live=false cardOver=turn:helper:h1 items=step | live=false face=idle worked=true wrote=true",
    ],
    cancelled: [
      "kind=record turnId=helper:h1 live=false cardOver=turn:helper:h1 items=step | live=false face=stopped worked=true",
    ],
  });
});

/** A conversation whose record has not come: the account holds nothing of it yet. */
const notYetRead = { fact: () => ({ kind: "unknown" }) } as never;
const sentOnly = (working: boolean, waitsFor?: MessageWaitsFor) => {
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      [
        {
          id: "send-1" as never,
          role: "user",
          text: "Add the footer.",
          turnId: null,
          streaming: false,
          createdAt: iso(0),
          updatedAt: iso(0),
          ...(waitsFor === undefined ? {} : { waitsFor }),
        },
      ],
      [],
    ),
    runCards: engineRunCards.derive(notYetRead, key),
    isWorking: working,
    activeTurnStartedAt: working ? iso(0) : null,
    nowMs: s(3),
  });
  // What its card says it does now: the engine's first step, or what the Mate is at.
  const now = rows.flatMap((row) =>
    row.kind === "record" && row.now != null
      ? [row.now.kind === "starting" ? `starting:${row.now.on}` : row.now.kind]
      : [],
  );
  return [...shapeOf(rows), `now=${now.join(",")}`];
};

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | const starting = engineCard === undefined ? "admission" : engineStartOf(engineCard); → const starting = engineCard === undefined ? null : engineStartOf(engineCard);
it("CS-FIRST-STEP: A person's message sent before its conversation's record has come has its card say the engine's first step at once, as it will once the record lands, never that the Mate thinks; breaks: the card says Thinking, then steps back to checking access when the record lands", () => {
  expect({ sending: sentOnly(true), sent: sentOnly(false) }).toEqual({
    sending: [
      "kind=seam seam=day",
      "kind=message receipt=sent aside=false msg=user:Add the footer.",
      "kind=record live=true items= | live=true face=working worked=false",
      "kind=working cardKey=msg:send-1",
      "kind=card-end",
      "now=starting:admission",
    ],
    sent: [
      "kind=seam seam=day",
      "kind=message receipt=sent aside=false msg=user:Add the footer.",
      "now=",
    ],
  });
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts | starting === "admission" && lead?.message → starting === "session" && lead?.message
it("CS-SESSION-STEP: The card of a message that waits for its agent says the session starts, the step it is at; breaks: the card says access is checked for the whole start of an agent already let in", () => {
  expect(sentOnly(true, { on: "agent" }).at(-1)).toBe("now=starting:session");
});

// witness: apps/web/src/components/chat/conversation.logic.ts | placed.set(span, after); → placed.set(span, Infinity);
it("CS-UNLOADED-CARD: A settled card the page holds none of yet, its lines to page in as it opens, stands after the card before it in its runs' order, between the rows it came between; breaks: a card whose lines page in later stands at the conversation's top or end, or by its clock", () => {
  seq = 0;
  const records = states.unheld!();
  const thread = engineThreadOfRecords(key, records)!;
  const structure = deriveConversationStructure({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, records),
    isWorking: false,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
  });
  expect(structure.turns.map((turn) => [turn.key, turn.span.at])).toEqual([
    ["msg:send-c1/r/1-1", 0],
    ["turn:c1/r/2", 2.5],
    ["msg:send-c1/r/3-1", 3],
  ]);
});

// witness: apps/web/src/components/chat/runCard.logic.ts |     if (selected.length === 0 && theirs && !sentInto) continue; →     if (selected.length === 0 && theirs) continue;
it("CS-STEER-FIRST: A message sent into a run before the Mate's first step is a bubble in that run's card, live and once the run answered in words alone; breaks: the message is gone from the conversation, its standalone row removed and its bubble dropped as the card's leading person line", () => {
  const bubbles = (name: string) =>
    (rowsOfState(name) ?? []).flatMap((row) =>
      row.kind === "record"
        ? row.chatItems.flatMap(({ item }) =>
            item.kind === "person" && item.message !== undefined ? [item.message.text] : [],
          )
        : [],
    );
  expect(shapeOfState("steerFirst")).toEqual([
    "kind=seam seam=day",
    "kind=message receipt=seen aside=false msg=user:Look at the logs.",
    "kind=record turnId=c1/r/1 live=true items=person | live=true face=working worked=false",
    "kind=working cardKey=msg:send-c1/r/1-1",
    "kind=card-end",
  ]);
  expect(bubbles("steerFirst")).toEqual(["How long will it take?"]);
  expect(shapeOfState("steerThenWords")).toEqual([
    "kind=seam seam=day",
    "kind=message receipt=seen aside=false msg=user:Look at the logs.",
    "kind=record turnId=c1/r/1 live=false cardOver=msg:send-c1/r/1-1 items=person | live=false face=idle worked=false wrote=true workedMs=10000",
    "kind=card-end cardOver=msg:send-c1/r/1-1",
    "kind=message aside=false msg=assistant:About a minute.",
  ]);
  expect(bubbles("steerThenWords")).toEqual(["How long will it take?"]);
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |         if (told !== null && into) →         if (told !== null && !into)
it("CS-CREWTOLD: What a crew writes into its crewmate's turn is the crew's line in that turn, naming the piece that went into the code; breaks: the engine's words to the agent stand as a bubble the person never sent, with the time it was read", () => {
  const items = (rowsOfState("crewTells") ?? []).flatMap((row) =>
    row.kind === "record" ? row.chatItems.map(({ item }) => item) : [],
  );
  expect(items.map((item) => item.kind)).toEqual(["step", "crew"]);
  expect(items.flatMap((item) => (item.kind === "crew" ? [crewToldOf(item.card)] : []))).toEqual([
    { kind: "landed", titles: ["Delivery dates"] },
  ]);
});
