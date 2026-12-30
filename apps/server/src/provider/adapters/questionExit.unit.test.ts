import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  AntigravitySettings,
  GrokSettings,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PlatformError from "effect/PlatformError";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";

import { layerTest, ServerConfig } from "../../config.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { makeAntigravityAcpRuntime } from "../acp/AntigravityAcpSupport.ts";
import { makeAntigravityAdapter } from "../Layers/AntigravityAdapter.ts";
import { makeGrokAdapter } from "../Layers/GrokAdapter.ts";
import askWire from "../testFixtures/antigravityAskQuestionWire.json" with { type: "json" };

const cwd = "/workspace";
const layer = Layer.mergeAll(
  layerTest(cwd, { prefix: "question-exit-" }),
  ServerSettingsService.layerTest(),
).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)));

const questionAtExit = (kind: "ask_question" | "permission" | "grok") =>
  Effect.gen(function* () {
    const sessionId = "session-1";
    const stdout = yield* Queue.unbounded<Uint8Array, Cause.Done>();
    const exited = yield* Deferred.make<void>();
    const exitCode = Deferred.await(exited).pipe(Effect.as(ChildProcessSpawner.ExitCode(1)));
    const send = (message: object) =>
      Queue.offer(stdout, new TextEncoder().encode(`${JSON.stringify(message)}\n`));
    const stdin = Sink.forEach((chunk: Uint8Array) =>
      Effect.gen(function* () {
        const { method, id } = JSON.parse(new TextDecoder().decode(chunk)) as {
          method?: string;
          id?: number | string;
        };
        if (!method || id === undefined) return;
        const reply = (result: object) => send({ jsonrpc: "2.0", id, result });
        if (method === "initialize") return yield* reply({ protocolVersion: 1 });
        if (method === "session/new") {
          return yield* reply({
            sessionId,
            modes: {
              currentModeId: "default",
              availableModes: [{ id: "default", name: "Default" }],
            },
          });
        }
        if (method !== "session/prompt") return yield* reply({});
        if (kind === "ask_question") {
          for (const { from, message } of askWire.recordings.answered.messages) {
            if (from !== "agent") continue;
            if ("result" in message && message.result) return yield* reply(message.result);
            if ("params" in message) {
              yield* send({ ...message, params: { ...message.params, sessionId } });
            }
          }
        } else if (kind === "permission") {
          yield* send({
            jsonrpc: "2.0",
            id: "permission",
            method: "session/request_permission",
            params: {
              sessionId,
              toolCall: { toolCallId: "interaction_9960062f", title: "Which label?" },
              options: [
                { optionId: "1", name: "Verified", kind: "allow_once" },
                { optionId: "2", name: "Needs review", kind: "allow_once" },
              ],
            },
          });
        } else {
          yield* send({
            jsonrpc: "2.0",
            id: "question",
            method: "_x.ai/ask_user_question",
            params: {
              sessionId,
              toolCallId: "question-1",
              mode: "default",
              questions: [{ question: "Which branch?", options: [{ label: "main" }] }],
            },
          });
          // The ACP reader waits for the person's answer, so the broken input pipe reports the exit.
          yield* Deferred.await(exited);
          return yield* PlatformError.systemError({
            _tag: "Unknown",
            module: "ChildProcess",
            method: "fromWritable(stdin)",
            description: "EPIPE",
          });
        }
      }),
    );
    let serving: unknown;
    const spawner = ChildProcessSpawner.make((command) => {
      if (command._tag === "StandardCommand") serving = command.options.env?.ZCP_SERVING_FILE;
      return Effect.succeed(
        ChildProcessSpawner.makeHandle({
          pid: ChildProcessSpawner.ProcessId(1),
          exitCode,
          exitStatus: Effect.map(exitCode, (code) => ({ _tag: "Exited" as const, code })),
          isRunning: Effect.map(Deferred.isDone(exited), (done) => !done),
          kill: () => Queue.end(stdout).pipe(Effect.asVoid),
          unref: Effect.succeed(Effect.void),
          stdin,
          stdout: Stream.fromQueue(stdout),
          stderr: Stream.empty,
          all: Stream.empty,
          getInputFd: () => Sink.drain,
          getOutputFd: () => Stream.empty,
        }),
      );
    });
    const crypto = yield* SecureRandom.SecureRandom;
    const adapter =
      kind === "grok"
        ? yield* makeGrokAdapter(yield* Schema.decodeEffect(GrokSettings)({})).pipe(
            Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          )
        : yield* makeAntigravityAdapter(yield* Schema.decodeEffect(AntigravitySettings)({}), {
            instanceId: ProviderInstanceId.make("antigravity"),
            makeRuntime: (input) =>
              makeAntigravityAcpRuntime({
                ...input,
                childProcessSpawner: spawner,
                spawn: { command: "agy", args: ["acp"], env: input.environment },
              }).pipe(Effect.provideService(SecureRandom.SecureRandom, crypto)),
          });
    const threadId = ThreadId.make("question");
    yield* adapter.startSession({ threadId, cwd, runtimeMode: "approval-required" });
    expect(serving).toBe(`${(yield* ServerConfig).stateDir}/mate-serving/question`);
    const asked = yield* Deferred.make<void>();
    const events = yield* adapter.streamEvents.pipe(
      Stream.tap((event) =>
        event.type === "user-input.requested"
          ? Deferred.succeed(asked, undefined).pipe(Effect.asVoid)
          : Effect.void,
      ),
      Stream.takeUntil((event) => event.type === "session.exited"),
      Stream.runCollect,
      Effect.forkScoped({ startImmediately: true }),
    );
    const turn = yield* adapter
      .sendTurn({ threadId, input: "Ask me to choose." })
      .pipe(Effect.forkScoped);
    yield* Deferred.await(asked);
    yield* Deferred.succeed(exited, undefined);
    yield* Queue.end(stdout);
    yield* Fiber.await(turn);
    const told = yield* Fiber.join(events);
    expect(
      told.filter(
        (event) => event.type.startsWith("user-input.") || event.type === "session.exited",
      ),
      kind,
    ).toMatchObject([
      { type: "user-input.requested" },
      { type: "session.exited", payload: { exitKind: "error" } },
    ]);
  }).pipe(Effect.scoped, Effect.provide(layer));

// witness: apps/server/src/provider/Layers/AntigravityAdapter.ts | context.disconnected ? undefined : userInputResolution("cancelled") → userInputResolution("cancelled")
it.effect(
  "PA-AGYCRASH: Antigravity receives its thread's serving file and either question stays open for an answer by message on exit",
  () => Effect.andThen(questionAtExit("ask_question"), questionAtExit("permission")),
);

// witness: apps/server/src/provider/Layers/GrokAdapter.ts | ctx.pendingUserInputs, ctx.terminated → ctx.pendingUserInputs
it.effect(
  "PA-GROKCRASH: Grok receives its thread's serving file and a question stays open for an answer by message if Grok exits",
  () => questionAtExit("grok"),
);
