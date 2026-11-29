import { expect, it } from "@effect/vitest";
import { requestId, wakeId, type StartAskValue } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type { ItemKey } from "../bridge/spi3.ts";
import { initialState } from "../domain/state.ts";
import { makeToCore } from "../pump/toCore.ts";
import {
  conversation,
  drive,
  ended,
  envelope,
  opened,
  prepared,
  r,
  s1,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../testing/fixtures.ts";
import { makeRecords } from "../wire/records.ts";
import { makeEngineStore } from "./EngineStore.ts";

const start: StartAskValue = {
  id: "start-choices",
  repo: "web",
  candidates: [
    {
      number: 12,
      version: 3,
      title: "Layout",
      authorUserId: null,
      acceptedAt: "2026-11-29T08:15:00Z",
    },
  ],
  likely: 12,
  reason: "same-files",
};

const starting = [send("Add a search box"), prepared(1), opened(1), sent(1)];
const id = requestId(r(1), 1);

function leaseCalls(...answers: ReadonlyArray<unknown>) {
  const core = makeToCore();
  return answers.map((answer, index) => {
    const seq = index + 1;
    return signal(
      ...core.step(
        {
          session: s1,
          seq,
          type: "item.upsert",
          turn: turn(1),
          item: `r1.i${seq}` as ItemKey,
          status: "completed",
          body: {
            kind: "tool",
            toolKind: "mcp_tool_call",
            call: { name: "zerops_lease", rawName: "zerops_lease", server: "zerops" },
            facts: { result: { toolName: "zerops_lease", resultText: JSON.stringify(answer) } },
          },
        },
        100,
      ).signals,
    );
  });
}

const requested = { requested: { start } };
const answer = (choice: string, device: string) =>
  envelope(
    {
      _tag: "Answer",
      requestId: id,
      answer: { answers: { [start.id]: choice } },
      summary: "Answered",
    },
    { id: device },
  );

const readRequests = Effect.gen(function* () {
  const records = yield* makeRecords;
  const window = yield* records.windowsOf(conversation, [r(1)]);
  return window([r(1)], { oldestOrdinal: 1, earlier: false }).requests;
});

// witness: apps/server/src/engine/pump/toCore.ts | key: `${asked.kind}:${asked.kind === "start" ? asked.start.id : signal.item}`, → key: `${asked.kind}:${signal.item}`,
it.effect(
  "ES+1: A lease acquire that requests a starting choice opens one answerable card with the choices zcp gave, even if another tool item repeats that request id. Breaks: one question has two cards or asks from the wrong versions.",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ candidates: { start } }, requested, requested),
        ended(),
      ]);
      expect(yield* readRequests).toMatchObject([
        { id, state: "open", answerable: true, ask: { kind: "start", start } },
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | text: choice, → text: "main",
it.effect(
  "ES+2: Only the first answer to a starting choice settles it and tells the agent that exact choice. Breaks: two devices start the same work from different bases.",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const openedAsk = yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ]);
      const choice = "change:12@3";
      const first = answer(choice, "first-device");
      const accepted = yield* drive(store, openedAsk.state, [first]);
      expect(accepted.last?.result._tag).toBe("Accepted");
      const duplicate = yield* drive(store, accepted.state, [first]);
      expect(duplicate.last?.duplicate).toBe(true);
      const second = yield* drive(store, duplicate.state, [answer("main", "second-device")]);
      expect(second.last?.result).toMatchObject({
        _tag: "Rejected",
        rejection: { reason: "unknown-request" },
      });
      expect(second.state.requests).toEqual({});
      expect(yield* readRequests).toMatchObject([
        { id, state: "answered", answer: { summary: choice } },
      ]);
      const fired = yield* drive(store, second.state, [
        { _tag: "WakeFired", wakeId: wakeId(conversation, "start-answer", id) },
      ]);
      expect(fired.last?.events.filter((event) => event._tag === "RunQueued")).toMatchObject([
        { runId: r(2), text: choice },
      ]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
