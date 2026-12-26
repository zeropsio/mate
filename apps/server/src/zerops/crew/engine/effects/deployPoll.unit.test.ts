import { assert, it } from "@effect/vitest";
import { crewOwnerId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { EffectRow } from "../../../../engine/outbox/EffectOutbox.ts";
import { makeEngineWorld, mate } from "../../../../engine/testing/pump/engineWorld.ts";
import { CrewPlatformProcesses } from "../../crewDeployState.ts";
import { initialCrewState, mateConversations } from "../state.ts";
import { makeDeployPoll, type DeployPollValue } from "./deployPoll.ts";

const agent = {
  instanceId: "claudeAgent",
  driver: "claudeAgent",
  model: "test-model",
  profile: { kind: "mate" },
} as const;

const crew = { ...initialCrewState(crewOwnerId("main")), cursors: { [mate]: 1 } };

/** A Mate at work, and the poll of a frozen host against the processes Zerops lists. */
const frozenHost = Effect.gen(function* () {
  const world = yield* makeEngineWorld({ driver: "claudeAgent" });
  yield* world.boot;
  const engine = yield* world.engine;
  yield* engine.assignAgent(mate, agent as never);
  yield* world.tell({ _tag: "Send", text: "Deploy it." });
  let listed: ReadonlyArray<unknown> = [];
  const poll = (host = "appdev") =>
    world.within(
      Effect.gen(function* () {
        const handler = yield* makeDeployPoll;
        const result = yield* handler.run({
          payload: { host, conversations: mateConversations(crew) },
        } as unknown as EffectRow);
        return result._tag === "Done" && result.outcome.kind === "ok"
          ? (result.outcome.value as DeployPollValue).state
          : result;
      }).pipe(
        Effect.provideService(CrewPlatformProcesses, {
          read: Effect.sync(() => listed),
          moved: Effect.succeed(Stream.empty),
        }),
      ),
    );
  return { world, poll, lists: (rows: ReadonlyArray<unknown>) => void (listed = rows) };
});

const build = (status: string) => ({
  id: "p1",
  actionName: "stack.build",
  status,
  serviceStacks: [{ id: "s1", name: "appdev" }],
});
const handedBack = JSON.stringify({ handedBack: true, processes: [{ processId: "p1" }] });

// witness: apps/server/src/zerops/crew/engine/effects/deployPoll.ts | if (call === "open") return done({ state: "running" } satisfies DeployPollValue); → if (call === "open" && payload.host === "") return done({ state: "running" } satisfies DeployPollValue);
it.effect(
  "CE-DEPLOYCALL: A host's deploy runs while a deploy call onto it is open, before Zerops lists its process, and once the call returned, while that process runs; breaks: the copies thaw as the deploy starts, and what a crewmate then writes is replaced with the service",
  () =>
    Effect.gen(function* () {
      const { world, poll, lists } = yield* frozenHost;
      const states = [yield* poll()];
      const returns = yield* world.agent((provider, thread) =>
        provider.zeropsOpens(
          thread,
          "zerops_deploy",
          { targetService: "appdev", follow: false },
          '{"targetService":"appdev","follow":false}',
        ),
      );
      states.push(yield* poll(), yield* poll("apidev"));
      lists([build("RUNNING")]);
      yield* world.agent(() => returns(handedBack));
      states.push(yield* poll());
      lists([build("FINISHED")]);
      states.push(yield* poll());
      const batch = yield* world.agent((provider, thread) =>
        provider.zeropsOpens(
          thread,
          "zerops_deploy_batch",
          { targets: [{ targetService: "apidev" }, { targetService: "appdev" }] },
          "two targets",
        ),
      );
      states.push(yield* poll());
      yield* world.agent(() => batch("{}"));
      states.push(yield* poll());
      assert.deepStrictEqual(states, [
        "settled",
        "running",
        "settled",
        "running",
        "settled",
        "running",
        "settled",
      ]);
    }),
);

// witness: apps/server/src/engine/domain/decide.runs.ts | if (item.runId !== run.id || item.body.kind === "work") continue; → if (item.runId !== run.id || item.body.kind === "work" || (item.body.kind === "call" && end.kind === "cut-by-restart")) continue;
it.effect(
  "CE-DEPLOYCALLCUT: A restart ends the deploy call it cut, and Zerops' processes alone say whether that deploy runs; breaks: a call that no longer exists holds the crew's copies frozen for good",
  () =>
    Effect.gen(function* () {
      const { world, poll, lists } = yield* frozenHost;
      yield* world.agent((provider, thread) =>
        provider.zeropsOpens(
          thread,
          "zerops_deploy",
          { targetService: "appdev" },
          '{"targetService":"appdev"}',
        ),
      );
      const before = yield* poll();
      yield* world.kill;
      yield* world.boot;
      const idle = yield* poll();
      lists([build("RUNNING")]);
      assert.deepStrictEqual([before, idle, yield* poll()], ["running", "settled", "running"]);
    }),
);
