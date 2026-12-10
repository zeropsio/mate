import { expect, it } from "@effect/vitest";
import { effectId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Conversations from "../Conversations.ts";
import type { Command } from "../domain/command.ts";
import { initialState } from "../domain/state.ts";
import * as EngineSignals from "../EngineSignals.ts";
import { EngineStore, makeEngineStore } from "../store/EngineStore.ts";
import {
  T0,
  conversation,
  drive,
  ended,
  opened,
  prepared,
  r,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../testing/fixtures.ts";
import { readAnyRunOn, readConversationView } from "./conversationView.ts";

const engine = Conversations.layer().pipe(
  Layer.provideMerge(
    Layer.mergeAll(Layer.effect(EngineStore, makeEngineStore()), EngineSignals.layer),
  ),
  Layer.provideMerge(sqliteWithEngineTables),
);

/** A Claude session, whose long context the engine compacts itself once a turn ended. */
const openedClaude: Command = {
  _tag: "EffectSettled",
  effectId: effectId(r(1), "session.open", 1),
  outcome: {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claudeAgent",
      model: null,
      nativeRef: "native-1",
      capabilities: { steer: false },
    },
  },
};

const endedWith = (run: number, usedTokens: number) =>
  signal({
    kind: "turn-ended",
    turn: turn(run),
    outcome: { kind: "completed" },
    source: "agent",
    context: { usedTokens, maxTokens: 1_000_000, autoCompactWindow: 400_000 },
  });

// witness: apps/server/src/engine/read/conversationView.ts | json_extract(trigger_json, '$.cause') = 'compaction' → json_extract(trigger_json, '$.cause') = 'compacted'
it.effect(
  "RS33: A conversation's last ended run is its latest turn, never the compaction the engine ran itself after that turn; breaks: every compaction leaves a result nobody can see, so its Mate reads unread for good",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const answered = yield* drive(
        store,
        initialState(conversation),
        [
          send("Stop the thumbnail flashing"),
          prepared(1),
          openedClaude,
          sent(1),
          endedWith(1, 320_000),
        ],
        T0,
      );
      const compacted = yield* drive(
        store,
        answered.state,
        [prepared(2), sent(2), endedWith(2, 90_000)],
        T0 + 60_000,
      );
      expect(compacted.state.runs[r(2)]).toMatchObject({ state: "ended", maintenance: true });
      const view = yield* readConversationView(conversation);
      expect(view?.lastEnded).toMatchObject({ id: r(1), endedAt: T0 });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/read/conversationView.ts | WHERE c.owner_kind = 'conversation' AND ${sql.in("r.state", ON_STATES)} LIMIT 1 → WHERE c.owner_kind = 'conversation' LIMIT 1
it.effect(
  "RS34: The Mate reads a run running from a conversation's run admission until its turn ended, and none before any run or after the last ended; breaks: zcp puts a dev pool to sleep under a running turn, or never lets a pool sleep once one turn ran",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const before = yield* readAnyRunOn;
      const asked = yield* drive(store, initialState(conversation), [send("Fix the footer")], T0);
      const admitted = yield* readAnyRunOn;
      yield* drive(store, asked.state, [prepared(1), opened(1), sent(1), ended(1)], T0 + 1_000);
      const after = yield* readAnyRunOn;
      expect({ before, admitted, after }).toStrictEqual({
        before: false,
        admitted: true,
        after: false,
      });
    }).pipe(Effect.provide(engine)),
);
