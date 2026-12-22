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

// witness: apps/server/src/engine/effects/providerSend.ts | if (told._tag !== "Accepted" && (yield* foundNoSession(call))) return yield* gone; → if (told._tag === "Accepted" && (yield* foundNoSession(call))) return yield* gone;
it.effect(
  "PSE-DIEDSENDING: A message whose agent dies between the live check and the send goes once into one new session, and its run completes; breaks: the message fails with the dead session and the person sends it again",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      const before = world.provider.calls.length;
      world.provider.options.diesBeforeNextSend = true;
      yield* world.tell({ _tag: "Send", text: "Second." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      const { calls, sessions } = world.provider;
      assert.deepStrictEqual(
        {
          calls: calls.slice(before).filter((call) => /^(start|send) /.test(call)),
          reached: sessions.get(world.thread)?.turns,
          sessions: (yield* world.sessionsOpen).map(({ state }) => state),
          runs: (yield* world.runs).map(({ state }) => state),
        },
        {
          calls: [
            `send ${world.thread}: Second.`,
            `start ${world.thread}`,
            `send ${world.thread}: Second.`,
          ],
          reached: 2,
          sessions: ["closed", "open"],
          runs: ["ended", "ended"],
        },
      );
    }),
);
