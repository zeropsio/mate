import { assert, it } from "@effect/vitest";
import { ProviderInstanceId, type ConversationAgent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { makeEngineWorld, mate } from "../testing/pump/engineWorld.ts";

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

// witness: apps/server/src/engine/effects/sessionOpen.ts | if (left) { → if (left && payload.instanceId === null) {
it.effect(
  "PSE-OPENNEW: A session is opened as asked also when one its close could not end still lives on the thread: that one is ended and a new one starts; breaks: someone who picks another account for the chat goes on in the old one, and the chat names the new",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      world.provider.options.failStop = "The agent did not answer.";
      yield* world.tell({ _tag: "CloseSession", reason: "signed-out" });
      yield* world.advance(120_000);
      yield* world.tell({
        _tag: "ChooseAgent",
        instanceId: "codex-other",
        driver: "codex",
        model: "test-model",
        resumes: true,
      });
      yield* world.tell({ _tag: "Send", text: "Second." });
      yield* world.advance(120_000);
      assert.deepStrictEqual(
        world.provider.starts.map(
          (input) => (input as { providerInstanceId?: string }).providerInstanceId,
        ),
        ["codex", "codex-other"],
      );
      assert.strictEqual(world.provider.calls.filter((call) => call.startsWith("stop ")).length, 2);
      assert.strictEqual(world.provider.sends.length, 2);
    }),
);
