import { assert, it } from "@effect/vitest";
import { ItemId, ProviderInstanceId, runId, type ConversationAgent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { DesignCopies } from "../../spi/designCopies.ts";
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

// witness: apps/server/src/engine/effects/providerSend.ts | yield* Fiber.interrupt(call); → yield* Effect.void;
it.effect(
  "PSE-LATECALL: A message whose agent dies while its files are still copied never enters the session the next message opened; breaks: the new session gets the old message too, after its run already ended",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      world.provider.options.slowSendMs = 20_000;
      yield* world.tell({ _tag: "Send", text: "Second, with a file." });
      yield* world.agent((provider, thread) => provider.crash(thread));
      world.provider.options.slowSendMs = undefined;
      yield* world.advance(6_000);
      yield* world.tell({ _tag: "Send", text: "Third." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      yield* world.advance(20_000);
      assert.deepStrictEqual(
        {
          reached: world.provider.sessions.get(world.thread)?.turns,
          open: world.provider.sessions.get(world.thread)?.open,
          runs: (yield* world.runs).map(({ state }) => state),
        },
        { reached: 2, open: null, runs: ["ended", "ended", "ended"] },
      );
    }),
);

// witness: apps/server/src/engine/bridge/translate.ts | work.native = String(payload.taskId); → work.native = payload.toolUseId ?? String(payload.taskId);
it.effect(
  "PSE-STOPWORK: A Stop of one helper reaches the driver under that helper's own task, which ends stopped while its sibling, the turn and the session go on; breaks: the press on one subagent stops nothing, or everything",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "Draw it two ways." });
      for (const [taskId, toolUseId] of [
        ["farms", "call-1"],
        ["shops", "call-2"],
      ])
        yield* world.agent((provider, thread) =>
          provider.emit("task.started", thread, {
            payload: { taskId, toolUseId, agentKind: "agent", description: taskId },
          }),
        );
      const helpers = Effect.map(world.items(runId(mate, 1)), (items) =>
        items.filter(({ kind }) => kind === "work"),
      );
      const farms = (yield* helpers).find(({ body }) => body.title === "farms");
      yield* world.tell({ _tag: "StopWork", itemId: ItemId.make(farms?.item_id ?? "") });
      assert.deepStrictEqual(
        {
          asked: world.provider.calls.filter((call) => /^(stop|interrupt)/.test(call)),
          helpers: (yield* helpers).map(({ body }) => [body.title, body.status]),
          runs: (yield* world.runs).map(({ state }) => state),
          sessions: (yield* world.sessionsOpen).map(({ state }) => state),
        },
        {
          asked: [`stop-task ${world.thread} farms`],
          helpers: [
            ["farms", "stopped"],
            ["shops", "running"],
          ],
          runs: ["running"],
          sessions: ["open"],
        },
      );
    }),
);

// witness: apps/server/src/engine/effects/providerSend.ts | if (told._tag === "Accepted") yield* said; → yield* said;
it.effect(
  "PSE-SAIDONCE: What the designs keep to tell an agent with its words is marked said only by a send its driver took: a message whose agent died before it went carries it again into the new session, and it is said once; breaks: the agent is never told that its page is called by a new name, because the send that died took the line with it",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      // The designs' side of the seam: a line kept for the agent until a send says it.
      const said: Array<string> = [];
      let kept: string | undefined =
        "In the design shop, your page p0.html is called p0-2.html now.";
      yield* world.within(
        Effect.gen(function* () {
          const copies = yield* DesignCopies;
          yield* copies.answering({
            beforeWords: (_conversation, words) =>
              Effect.succeed({
                text: kept === undefined ? words : `${words}\n\n${kept}`,
                said: Effect.sync(() => {
                  said.push(words);
                  kept = undefined;
                }),
              }),
          });
        }),
      );
      const before = world.provider.calls.length;
      world.provider.options.diesBeforeNextSend = true;
      yield* world.tell({ _tag: "Send", text: "Second." });
      yield* world.agent((provider, thread) => provider.finish(thread));
      assert.deepStrictEqual(
        {
          calls: world.provider.calls.slice(before).filter((call) => /^(start|send) /.test(call)),
          said,
        },
        {
          calls: [
            `send ${world.thread}: Second.\n\nIn the design shop, your page p0.html is called p0-2.html now.`,
            `start ${world.thread}`,
            `send ${world.thread}: Second.\n\nIn the design shop, your page p0.html is called p0-2.html now.`,
          ],
          said: ["Second."],
        },
      );
    }),
);
