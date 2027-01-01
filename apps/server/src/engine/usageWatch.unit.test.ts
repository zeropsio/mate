import { assert, it } from "@effect/vitest";
import { ConversationId, ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { Conversations } from "./Conversations.ts";
import type { InstanceUsage } from "./ports.ts";
import { providerThreadOf } from "./pump/TurnPump.ts";
import { ana, makeEngineWorld, mate } from "./testing/pump/engineWorld.ts";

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

// witness: apps/server/src/engine/usageWatch.ts | for (const row of paused) { → for (const row of paused.slice(0, 1)) {
it.effect(
  "BOOT-USAGECREW: A sign-in to another account lifts the pause of every conversation the former one's limit held, a crewmate's with the Mate's own; breaks: the Mate answers again while its crewmate waits for the former account's reset",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      const crewmate = ConversationId.make("crewmate-rhea");
      yield* world.reportUsage([report("A", 1)]);
      yield* world.boot;
      const engine = yield* world.engine;
      const agent = { instanceId: codex, driver: "codex", model: "test-model" };
      yield* engine.assignAgent(mate, { ...agent, profile: { kind: "mate" } });
      yield* engine.assignAgent(crewmate, {
        ...agent,
        profile: { kind: "crewmate", id: "rhea", name: "Rhea" },
      });
      for (const conversation of [mate, crewmate]) {
        yield* world.tell({ _tag: "Send", text: "Go." }, ana, conversation);
        yield* world.agent((provider) => provider.limit(providerThreadOf(conversation), null));
      }
      const pauses = Effect.map(world.wakes, (wakes) =>
        wakes.filter((wake) => wake.kind === "usage-probe").map((wake) => wake.state),
      );
      assert.deepStrictEqual(yield* pauses, ["armed", "armed"]);

      yield* world.advance(1_000);
      yield* world.reportUsage([report("B", 1_000_000)]);
      assert.deepStrictEqual(yield* pauses, ["fired", "fired"]);
    }),
);
