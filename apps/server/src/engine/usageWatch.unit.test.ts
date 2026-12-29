import { assert, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { Conversations } from "./Conversations.ts";
import type { InstanceUsage } from "./ports.ts";
import { makeEngineWorld, mate } from "./testing/pump/engineWorld.ts";

const codex = ProviderInstanceId.make("codex");
const report = (credentialFingerprint: string, checkedAt: number): InstanceUsage => ({
  instanceId: codex,
  usage: { checkedAt, credentialFingerprint, windows: [] },
});

// witness: apps/server/src/engine/usageWatch.ts | if (!owed.has(report.instanceId)) → if (owed.size >= 0)
it.effect(
  "BOOT-USAGEDRAIN: A conversation paused by a usage limit hears of the account's new sign-in once a cancelled update ends, also when the sign-in came while the update waited; breaks: the person signs in to an account with room and the work still waits for the old account's reset",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.reportUsage([report("A", 1)]);
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, {
        instanceId: codex,
        driver: "codex",
        model: "test-model",
        profile: { kind: "mate" },
      });
      yield* world.tell({ _tag: "Send", text: "Go." });
      yield* world.agent((provider, thread) => provider.limit(thread, null));
      assert.deepStrictEqual(
        (yield* world.runs).map((run) => run.state),
        ["ended"],
      );
      const fence = yield* world.within(
        Effect.map(Conversations, (conversations) => conversations.updateAdmission!),
      );
      yield* fence.begin;
      yield* world.advance(1_000);
      yield* world.reportUsage([report("B", 1_000_000)]);
      assert.strictEqual((yield* world.runs).length, 1);
      yield* fence.cancel;
      yield* world.settle;
      assert.strictEqual((yield* world.runs).length, 2);
    }),
);
