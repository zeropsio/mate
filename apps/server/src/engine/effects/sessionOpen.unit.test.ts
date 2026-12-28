import { assert, expect, it } from "@effect/vitest";
import { ConversationId, ProviderInstanceId, type ConversationAgent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { Conversations } from "../Conversations.ts";
import { EffectOutbox } from "../outbox/EffectOutbox.ts";
import { EffectHandlers } from "../outbox/EffectWorker.ts";
import { providerThreadOf } from "../pump/TurnPump.ts";
import { ana, makeEngineWorld, mate } from "../testing/pump/engineWorld.ts";

const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: "codex",
  model: "test-model",
  profile: { kind: "mate" },
};

// witness: apps/server/src/engine/effects/sessionOpen.ts | if (refused !== null) return failed(refused.words); → if (refused === null) return failed("");
it.effect(
  "PSE-WRITING: Writing starts the agent for a person whose message would be admitted and for nobody else; breaks: an agent signed in as one person starts for another who only typed",
  () =>
    Effect.gen(function* () {
      let refused = false;
      const world = yield* makeEngineWorld({
        driver: "codex",
        refuse: () => (refused ? "Not signed in." : undefined),
      });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      yield* world.tell({ _tag: "CloseSession", reason: "signed-out" });
      const started = () => world.provider.calls.filter((call) => call.startsWith("start ")).length;
      refused = true;
      yield* world.tell({ _tag: "PrepareSession" });
      assert.strictEqual(started(), 1);
      refused = false;
      yield* world.tell({ _tag: "PrepareSession" });
      assert.strictEqual(started(), 2);
    }),
);

const other = ConversationId.make("other");

// witness: apps/server/src/engine/outbox/EffectOutbox.ts | AND rowid <= (SELECT rowid FROM engine_effect WHERE effect_id = ${effectId}) → AND EXISTS (SELECT rowid FROM engine_effect WHERE effect_id = ${effectId})
it.effect(
  "PSE-ORDINAL: After a restart a retried open keeps its session number despite another conversation's open and a later one of its own",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* engine.assignAgent(other, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      yield* world.tell({ _tag: "CloseSession", reason: "signed-out" });
      yield* world.tell({ _tag: "Send", text: "Other." }, ana, other);
      yield* world.agent((provider) => provider.finish(providerThreadOf(other)));
      world.provider.options.startHangs = true;
      yield* world.tell({ _tag: "PrepareSession" });
      const host = yield* (yield* world.pump).existing(mate);
      const opening = yield* host!.current;
      expect(opening).toBe(`${world.thread}.2`);
      const state = yield* (yield* world.within(Conversations)).state(mate);
      const open = Object.values(state.effects).find((effect) => effect.kind === "session.open");
      const original = Option.getOrThrow(yield* (yield* world.within(EffectOutbox)).row(open!.id));
      yield* world.kill;
      yield* world.boot;
      yield* world.tell({ _tag: "PrepareSession" });
      const next = yield* (yield* world.pump).existing(mate);
      expect(yield* next!.current).toBe(`${world.thread}.3`);
      // Boot cuts process-bound work. Give the original claim to the new process's handler.
      const handlers = yield* world.within(EffectHandlers);
      const replay = yield* handlers.get("session.open")!.run(original);
      expect(replay).toMatchObject({
        _tag: "Done",
        outcome: { kind: "ok", value: { sessionId: opening } },
      });
    }),
);

const second = ProviderInstanceId.make("codex-other");
const twoSessions = Effect.gen(function* () {
  const world = yield* makeEngineWorld({ driver: "codex" });
  yield* world.boot;
  const engine = yield* world.engine;
  for (const id of [mate, other]) {
    yield* engine.assignAgent(id, id === mate ? agent : { ...agent, instanceId: second });
    yield* world.tell({ _tag: "Send", text: "Check the orders." }, ana, id);
  }
  return world;
});

const resting = Effect.gen(function* () {
  const world = yield* twoSessions;
  for (const id of [mate, other])
    yield* world.agent((provider) => provider.finish(providerThreadOf(id)));
  const sql = yield* world.within(SqlClient.SqlClient);
  const sessions = sql`
    SELECT conversation_id, state FROM engine_session ORDER BY conversation_id
  `;
  return { world, engine: yield* world.engine, sql, sessions };
});

// witness: apps/server/src/engine/live.ts | !instanceIds.includes(agent.value.instanceId) → instanceIds.includes(agent.value.instanceId)
it.effect(
  "PSE-SIGNOUT: Signing out of one account leaves the other account's session on the same driver open",
  () =>
    Effect.gen(function* () {
      const { world, engine, sessions } = yield* resting;
      yield* engine.stopSessionsOn([second], "sign-out");
      yield* world.settle;
      expect(yield* sessions).toEqual([
        { conversation_id: mate, state: "open" },
        { conversation_id: other, state: "closed" },
      ]);
    }),
);

// witness: apps/server/src/engine/live.ts | const rows = yield* conversationStore.openSessionOwners; → const rows = (yield* conversationStore.openSessionOwners).slice(0, 1);
it.effect(
  "PSE-TOOLSFOLLOW: If one conversation cannot take new tools, the next session still closes for them and the caller knows to retry",
  () =>
    Effect.gen(function* () {
      const { world, engine, sql, sessions } = yield* resting;
      yield* sql`
        CREATE TRIGGER refuse_tools BEFORE INSERT ON engine_receipt
        WHEN NEW.command_id = 'tools:mate:7'
        BEGIN SELECT RAISE(ABORT, 'tools refused'); END
      `;
      assert.isFalse(yield* engine.replaceTools(7));
      yield* world.settle;
      expect(yield* sessions).toEqual([
        { conversation_id: mate, state: "open" },
        { conversation_id: other, state: "closed" },
      ]);
    }),
);

// witness: apps/server/src/engine/usageWatch.ts | changed.find((each) => each.instanceId === agent.value.instanceId) → changed[0]
it.effect(
  "PSE-USAGEREPORT: A paused conversation hears its account's report at boot and each change once, even when another account is paused",
  () =>
    Effect.gen(function* () {
      const world = yield* twoSessions;
      for (const id of [mate, other])
        yield* world.agent((provider) => provider.limit(providerThreadOf(id), null));
      yield* world.crash;
      const report = (instanceId: string, checkedAt: number) => ({
        instanceId,
        usage: {
          checkedAt,
          windows: [{ usedPercent: 100, resetsAt: null }],
          credentialFingerprint: null,
        },
      });
      const held = report(agent.instanceId, 1);
      yield* world.reportUsage([held]);
      yield* world.boot;
      const sql = yield* world.within(SqlClient.SqlClient);
      const told = sql<{ conversation_id: string }>`
        SELECT conversation_id FROM engine_receipt
        WHERE command_id LIKE 'usage:%' AND status = 'accepted' ORDER BY rowid
      `.pipe(Effect.map((rows) => rows.map((row) => row.conversation_id)));
      assert.deepStrictEqual(yield* told, [mate]);
      const reports = [held, report(second, 2)];
      yield* world.reportUsage(reports);
      yield* world.reportUsage([...reports]);
      assert.deepStrictEqual(yield* told, [mate, other]);
      yield* world.reportUsage([report(agent.instanceId, 3), report(second, 2)]);
      assert.deepStrictEqual(yield* told, [mate, other, mate]);
    }),
);
