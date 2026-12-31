import { assert, it } from "@effect/vitest";
import { type CommandResult, crewOwnerId, type Principal } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { Conversations, type ConversationsShape } from "../../../../engine/Conversations.ts";
import type { EffectRow } from "../../../../engine/outbox/EffectOutbox.ts";
import { ana, makeEngineWorld, mate } from "../../../../engine/testing/pump/engineWorld.ts";
import { crewMateAsk } from "../../crewCards.ts";
import { makeDeliver } from "./deliver.ts";

const agent = {
  instanceId: "claudeAgent",
  driver: "claudeAgent",
  model: "test-model",
  profile: { kind: "mate" },
} as const;

const asked = crewMateAsk({
  taskId: "task-7",
  number: 7,
  title: "Count the evenings",
  handle: "mira",
  builder: "Mira",
  host: "apppool-2",
  question: "Copy the logs to my cache.",
});

/** A crew's question delivered to its Mate, for the crew's starter. */
const delivered = (startedBy: string) =>
  Effect.gen(function* () {
    const handler = yield* makeDeliver;
    const principal: Principal = { kind: "crew", startedBy };
    return yield* handler.run({
      effectId: `${crewOwnerId("main")}/e/crew.deliver/${startedBy}`,
      payload: {
        handle: "",
        conversationId: mate,
        principal,
        command: { _tag: "Send", text: asked.text, card: asked.card },
        into: asked.into,
      },
    } as unknown as EffectRow);
  });

const at = Effect.gen(function* () {
  const world = yield* makeEngineWorld({ driver: "claudeAgent" });
  yield* world.boot;
  const engine = yield* world.engine;
  yield* engine.assignAgent(mate, agent as never);
  yield* world.tell({ _tag: "Send", text: "Film the evening." });
  return world;
});

const subject = ana.kind === "person" ? ana.subject : "";

// witness: apps/server/src/zerops/crew/engine/askJoins.ts | if (person === undefined || person !== personBehind(asker)) return undefined; → if (person === undefined) return undefined;
it.effect(
  "CE-ASKJOINS: A crewmate's question to its Mate joins the turn the Mate is at, in the crew's words, when the crew's starter is whose turn it is, and starts a turn of its own after another person's; breaks: a builder stands still for a quarter of an hour until its Mate's turn ends, or a crew works on a colleague's turn",
  () =>
    Effect.gen(function* () {
      const states = [];
      for (const starter of [subject, "somebody-else"]) {
        const world = yield* at;
        const result = yield* world.within(delivered(starter));
        yield* world.settle;
        const runs = yield* world.runs;
        const first = yield* world.items(runs[0]!.run_id as never);
        states.push([
          result._tag === "Done" ? result.outcome.kind : result._tag,
          runs.map((run) => run.state),
          first.some((item) => JSON.stringify(item).includes("Mira asks you, at work on")),
        ]);
      }
      assert.deepStrictEqual(states, [
        ["ok", ["running"], true],
        ["ok", ["running", "queued"], false],
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/deliver.ts | joins !== undefined && first._tag === "Rejected" → joins === undefined && first._tag === "Rejected"
it.effect(
  "CE-ASKENDED: A question whose Mate's turn ends as it is sent starts a turn of its own, as a command of its own; breaks: a crewmate waits for good on a question nobody got",
  () =>
    Effect.gen(function* () {
      const told: Array<readonly [string, string]> = [];
      const conversations = {
        state: () =>
          Effect.succeed({
            activeRunId: "r1",
            runs: {
              r1: {
                id: "r1",
                state: "running",
                maintenance: false,
                stopAsked: null,
                principal: { kind: "person", subject: "ana" },
                sessionId: "s1",
              },
            },
            session: { id: "s1", capabilities: { steer: true } },
          }),
        tell: ({ commandId, command }: Parameters<ConversationsShape["tell"]>[0]) => {
          told.push([commandId, command._tag]);
          return Effect.succeed(
            (command._tag === "Steer"
              ? { _tag: "Rejected", rejection: { reason: "run-not-running" } }
              : { _tag: "Accepted" }) as CommandResult,
          );
        },
      } as unknown as ConversationsShape;
      const result = yield* delivered("ana").pipe(
        Effect.provideService(Conversations, conversations),
      );
      assert.strictEqual(result._tag === "Done" && result.outcome.kind, "ok");
      assert.deepStrictEqual(
        told.map(([, tag]) => tag),
        ["Steer", "Send"],
      );
      assert.strictEqual(new Set(told.map(([id]) => id)).size, 2);
    }),
);
