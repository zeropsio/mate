import { assert, it } from "@effect/vitest";
import { ProviderInstanceId, type ConversationAgent } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { ana, makeEngineWorld, mate } from "../engine/testing/pump/engineWorld.ts";

const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("claude"),
  driver: "claudeAgent",
  model: "test-model",
  profile: { kind: "mate" },
};

const answer = (number: number) =>
  JSON.stringify({
    pullRequest: number,
    pullRequestUrl: `https://hq.test/changes/app/${String(number)}`,
  });

// witness: apps/server/src/engine/live.ts | const body = yield* decodeFinishedCall(row.body_json); → const body = yield* decodeFinishedCall(row.body_json).pipe(Effect.orDie);
it.effect(
  "RH-MERGEDCALLS: The engine lists the finished calls whose record names a change, newest first, each with its conversation, its run's principal, its tool, its input and its answer, and a record it cannot read is a failure the merge's delivery outlives; breaks: a Draft's handover is never found, or one unreadable record kills the link's reader",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "claudeAgent" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "Hand the menu over." });
      yield* world.agent((provider, thread) =>
        Effect.gen(function* () {
          yield* provider.zerops(
            thread,
            "zerops_workflow",
            { action: "open-change" },
            "open-change",
            answer(12),
          );
          yield* provider.zerops(
            thread,
            "zerops_workflow",
            { action: "describe-change", handover: true },
            "describe-change",
            answer(12),
          );
          yield* provider.zerops(thread, "zerops_workflow", { action: "x" }, "x", answer(13));
          yield* provider.finish(thread);
        }),
      );
      const found = yield* engine.finishedCalls("/changes/app/12");
      yield* world.within(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql`UPDATE engine_item SET body_json = '{' || body_json WHERE kind = 'call'`,
        ),
      );
      const unreadable = yield* Effect.exit(engine.finishedCalls("/changes/app/12"));
      assert.deepStrictEqual(
        {
          found: found.map(({ conversationId, principal, toolName, shows, resultText }) => ({
            conversationId,
            principal,
            toolName,
            action: (shows as { readonly input?: { readonly action?: unknown } }).input?.action,
            resultText,
          })),
          unreadable: Exit.isFailure(unreadable)
            ? Option.map(Cause.findErrorOption(unreadable.cause), (error) => error._tag)
            : Option.none(),
        },
        {
          found: ["describe-change", "open-change"].map((action) => ({
            conversationId: mate,
            principal: ana,
            toolName: "zerops_workflow",
            action,
            resultText: answer(12),
          })),
          unreadable: Option.some("EngineStoreError"),
        },
      );
    }),
);
