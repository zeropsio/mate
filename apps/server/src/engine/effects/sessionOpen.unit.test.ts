import { assert, it } from "@effect/vitest";
import { ProviderInstanceId, RunId, type ConversationAgent } from "@t3tools/contracts";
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

const SOMEONE_ELSE = "This agent was signed in by another project member — only they can run it.";

/** A message admitted on its person's login, which becomes somebody else's at `when`. */
const lostLogin = (when: (starts: number) => boolean) =>
  Effect.gen(function* () {
    let theirs = false;
    let starts = () => 0;
    const lost = () => (theirs && when(starts()) ? SOMEONE_ELSE : undefined);
    const world = yield* makeEngineWorld({
      driver: "codex",
      refuse: () => {
        // The other person's sign-in lands once this message is admitted.
        theirs = true;
        return undefined;
      },
      loses: lost,
    });
    starts = () => world.provider.starts.length;
    yield* world.boot;
    const engine = yield* world.engine;
    yield* engine.assignAgent(mate, agent);
    yield* world.tell({ _tag: "Send", text: "First." });
    const [sent] = yield* world.runs;
    const run = yield* world.run(RunId.make(sent?.run_id ?? ""));
    return {
      starts: world.provider.starts.length,
      stops: world.provider.calls.filter((call) => call.startsWith("stop ")).length,
      sends: world.provider.sends.length,
      end: run?.end ?? null,
      world,
    };
  });

// witness: apps/server/src/engine/effects/sessionOpen.ts | const lost = yield* stillTheirs; → const lost = null;
it.effect(
  "PSE-LOST: A message admitted on its person's login starts no agent once another person signed that login in, and says so; breaks: one person's words run on another person's account",
  () =>
    Effect.gen(function* () {
      const { starts, sends, end } = yield* lostLogin(() => true);
      assert.deepStrictEqual([starts, sends], [0, 0]);
      assert.deepInclude(end, { kind: "failed", reason: SOMEONE_ELSE });
    }),
);

// witness: apps/server/src/engine/effects/sessionOpen.ts | const lostMeanwhile = yield* stillTheirs; → const lostMeanwhile = null;
it.effect(
  "PSE-LOST-STARTING: An agent whose login became another person's while it started is stopped before it hears a word; breaks: one person's words run on another person's account",
  () =>
    Effect.gen(function* () {
      const { starts, stops, sends, end, world } = yield* lostLogin((started) => started > 0);
      assert.deepStrictEqual([starts, stops, sends], [1, 1, 0]);
      assert.deepInclude(end, { kind: "failed", reason: SOMEONE_ELSE });
      assert.deepStrictEqual(yield* world.sessionsOpen, []);
    }),
);
