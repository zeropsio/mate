import { expect, it } from "vite-plus/test";
import {
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  requestId,
  runId,
  type KnownEngineEvent,
  type Principal,
  type RequestAsk,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, type ConversationState } from "./state.ts";

const conversation = ConversationId.make("mate");
const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const r = (n: number) => runId(conversation, n);
const T = (n: number) => r(n) as string as TurnHandle;
const s1 = SessionId.make("s1");

const settled = (cause: string, kind: string, value?: unknown): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(cause, kind, 1),
  outcome: value === undefined ? { kind: "ok" } : { kind: "ok", value },
});
const signal = (
  ...signals: ReadonlyArray<Extract<Command, { _tag: "ProviderSignals" }>["signals"][number]>
): Command => ({ _tag: "ProviderSignals", sessionId: s1, signals });

const running: ReadonlyArray<Command> = [
  { _tag: "Send", text: "set up development for acme/kiln" },
  settled(r(1), "run.prepare"),
  settled(r(1), "session.open", {
    sessionId: "s1",
    driver: "claude",
    model: null,
    nativeRef: "native-1",
    capabilities: { steer: false },
  }),
  settled(r(1), "provider.send", { providerTurnId: "t1" }),
];

/** Decides each command under a literal clock and folds what it emits. */
const play = (steps: ReadonlyArray<Command>, by: (command: Command) => Principal = () => ana) => {
  let state: ConversationState = initialState(conversation);
  const log: Array<KnownEngineEvent> = [];
  steps.forEach((command, index) => {
    const envelope = {
      commandId: CommandId.make(`c${index}`),
      conversationId: conversation,
      principal: by(command),
      command,
    };
    const decided = decide(state, envelope, T0 + index);
    if (decided._tag === "Reject") return;
    const events = stampEvents(state.headSeq, envelope, decided.step.events, T0 + index);
    log.push(...events);
    state = fold(state, events);
  });
  return { state, log };
};

const of = <Tag extends KnownEngineEvent["_tag"]>(
  log: ReadonlyArray<KnownEngineEvent>,
  tag: Tag,
): ReadonlyArray<Extract<KnownEngineEvent, { _tag: Tag }>> =>
  log.filter((event): event is Extract<KnownEngineEvent, { _tag: Tag }> => event._tag === tag);

const asked = (ask: RequestAsk) =>
  signal({ kind: "request-opened", turn: T(1), key: "board:call-1", ask });
const board: RequestAsk = {
  kind: "board",
  title: "Cache the menu",
  brief: "The menu reads every visit.",
};
const plan: RequestAsk = {
  kind: "board-plan",
  tasks: [
    { key: "a", title: "Step a", brief: "Do a.", needs: [] },
    { key: "b", title: "Step b", brief: "Do b.", needs: ["a"] },
  ],
};
const told = (taskIds: ReadonlyArray<string>): Command => ({
  _tag: "BoardPutTold",
  requestId: requestId(r(1), 1),
  taskIds,
});
/** What the board ask ended as after `steps`: still open, and each answer's summary and tasks. */
const ended = (ask: RequestAsk, ...steps: ReadonlyArray<Command>) => {
  const { state, log } = play([...running, asked(ask), ...steps]);
  return {
    open: Object.keys(state.requests).length,
    answered: of(log, "RequestAnswered").map((answered) => ({
      summary: answered.summary,
      taskId: answered.taskId,
      taskIds: answered.taskIds,
    })),
  };
};

// witness: apps/server/src/engine/domain/decide.asks.ts | if (request.board === undefined || told.taskIds.length !== 1) return; → if (request.board === undefined) return;
it("ED-BOARDPUT: HQ's board-put answers the board ask it names as put with its task, and a plan's with its tasks in order; tasks that do not fit the ask, and HQ telling it again, answer nothing; breaks: the card waits on the tab that put it, or a plan reads as one task", () => {
  expect(ended(board, told(["t-1"]), told(["t-1"]))).toEqual({
    open: 0,
    answered: [{ summary: "On the board", taskId: "t-1", taskIds: undefined }],
  });
  expect(ended(board, told(["t-1", "t-2"])).open).toBe(1);
  expect(ended(plan, told(["t-1", "t-2"])).answered).toEqual([
    { summary: "On the board", taskId: undefined, taskIds: ["t-1", "t-2"] },
  ]);
  expect(ended(plan, told(["t-1"])).open).toBe(1);
  expect(ended(plan, told(["t-1", "t-1"])).open).toBe(1);
});
