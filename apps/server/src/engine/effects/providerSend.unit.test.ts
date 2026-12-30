import { assert, it } from "@effect/vitest";
import {
  ProviderSendTurnInput,
  ItemId,
  ProviderInstanceId,
  runId,
  type ConversationAgent,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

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

const lastInput = (sends: readonly unknown[]) => {
  const last = sends.at(-1);
  assert.isTrue(Schema.is(ProviderSendTurnInput)(last), "ProviderSendTurnInput rejected the send");
  return Schema.decodeUnknownSync(ProviderSendTurnInput)(last).input ?? "";
};

// witness: apps/server/src/engine/read/brief.ts | if (history.length <= room) → if (total <= room)
it.effect(
  "PSE-LIMIT: A long stopped quotation gives the newest message room and counts omitted characters; breaks: the provider refuses every follow-up",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      yield* (yield* world.engine).assignAgent(mate, agent);
      const original = 'key = "value"\n'.repeat(7500);
      yield* world.tell({ _tag: "Send", text: original });
      assert.equal(lastInput(world.provider.sends).length, original.trim().length);
      yield* world.tell({ _tag: "Stop" });
      yield* world.tell({ _tag: "Send", text: "Hi" });
      const input = lastInput(world.provider.sends);
      assert.isTrue(input.endsWith("\n\nHi"));
      const quote = input.match(/^Person: (".*")$/m)?.[1];
      assert.isDefined(quote);
      const kept = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.String))(quote);
      assert.isTrue(kept.length > 0 && original.startsWith(kept));
      assert.include(input, `${original.length - kept.length} characters left out`);
    }),
);

// witness: apps/server/src/engine/read/brief.ts | type = 'SessionRotated' → type = 'SessionOpened'
it.effect(
  "PSE-TASK: Recovery after a fresh task rotation keeps only the current task; breaks: the next agent acts on an earlier task",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      yield* (yield* world.engine).assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "Earlier task" });
      yield* world.agent((provider, thread) => provider.finish(thread));
      yield* world.tell({ _tag: "RotateSession", reason: "task", fresh: true, seed: null });
      yield* world.tell({ _tag: "Send", text: "Current task" });
      yield* world.tell({ _tag: "Stop" });
      yield* world.crash;
      yield* world.boot;
      yield* world.tell({ _tag: "Send", text: "Follow up" });
      const input = lastInput(world.provider.sends);
      const sql = yield* world.within(SqlClient.SqlClient);
      const [opened] = yield* world.within(
        sql<{
          brief: string;
        }>`SELECT json_extract(payload_json,'$.brief') AS brief FROM engine_event WHERE type='SessionOpened' ORDER BY seq DESC LIMIT 1`,
      );
      assert.notInclude(opened?.brief ?? "", "Earlier task");
      assert.notInclude(input, "Earlier task");
      assert.lengthOf(input.split("Current task"), 2);
      assert.isTrue(input.endsWith("Follow up"));
    }),
);

// witness: apps/server/src/engine/read/brief.ts | stop_asked_json IS NOT NULL → stop_asked_json IS NULL
it.effect(
  "PSE-TWICE: Two silent Stops retain both prompts without a steer whose pickup is unknown; breaks: the next agent repeats an uncertain request",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "opencode" });
      yield* world.boot;
      yield* (yield* world.engine).assignAgent(mate, {
        ...agent,
        driver: "opencode",
        instanceId: ProviderInstanceId.make("opencode"),
      });
      yield* world.tell({ _tag: "Send", text: "First prompt" });
      yield* world.tell({ _tag: "Steer", runId: runId(mate, 1), text: "Uncertain steer" });
      assert.include(lastInput(world.provider.sends), "Uncertain steer");
      yield* world.tell({ _tag: "Stop" });
      yield* world.tell({ _tag: "Send", text: "Second prompt" });
      assert.notInclude(lastInput(world.provider.sends), "Uncertain steer");
      yield* world.tell({ _tag: "Stop" });
      yield* world.tell({ _tag: "Send", text: "Next" });
      const input = lastInput(world.provider.sends);
      assert.lengthOf(input.split("First prompt"), 2);
      assert.lengthOf(input.split("Second prompt"), 2);
      assert.notInclude(input, "Uncertain steer");
    }),
);

// witness: apps/server/src/engine/effects/providerSend.ts | input.mode === "steer" && → input.mode === "new" &&
it.effect(
  "PSE-WAITING: A steer admitted after a healthy turn ends starts its own turn; breaks: the person gets the message back undelivered",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      yield* (yield* world.engine).assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "First" });
      const gate = yield* Deferred.make<void>();
      world.admission.gate = gate;
      yield* world.tell({ _tag: "Steer", runId: runId(mate, 1), text: "More" });
      yield* world.agent((provider, thread) => provider.finish(thread));
      yield* Deferred.succeed(gate, undefined);
      yield* world.settle;
      assert.include(lastInput(world.provider.sends), "More");
      assert.equal((yield* world.run(runId(mate, 2)))?.state, "running");
    }),
);
