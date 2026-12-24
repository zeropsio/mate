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
