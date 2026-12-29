import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { makeCodexSessionRuntime } from "../Layers/CodexSessionRuntime.ts";

/** A Codex app-server that answers what a session asks it and keeps each `turn/start`'s mode. */
const codexAnswering = (modes: Array<string | undefined>) =>
  Effect.gen(function* () {
    const stdout = yield* Queue.unbounded<Uint8Array, Cause.Done>();
    const send = (message: object) =>
      Queue.offer(stdout, new TextEncoder().encode(`${JSON.stringify(message)}\n`));
    const answers: Record<string, () => object> = {
      initialize: () => ({
        codexHome: "/codex",
        platformFamily: "unix",
        platformOs: "linux",
        userAgent: "codex/0.171.0",
      }),
      "thread/start": () => ({ cwd: "/workspace", model: "gpt-6", thread: { id: "codex-1" } }),
      "turn/start": () => ({
        turn: { id: `turn-${String(modes.length)}`, items: [], status: "inProgress" },
      }),
    };
    const stdin = Sink.forEach((chunk: Uint8Array) =>
      Effect.gen(function* () {
        const { method, id, params } = JSON.parse(new TextDecoder().decode(chunk)) as {
          method?: string;
          id?: number | string;
          params?: { collaborationMode?: { mode: string }; threadId?: string };
        };
        if (method === undefined || id === undefined) return;
        if (method === "turn/start") modes.push(params?.collaborationMode?.mode);
        yield* send({ jsonrpc: "2.0", id, result: answers[method]?.() ?? {} });
      }),
    );
    const spawner = ChildProcessSpawner.make(() =>
      Effect.succeed(
        ChildProcessSpawner.makeHandle({
          pid: ChildProcessSpawner.ProcessId(1),
          exitCode: Effect.never,
          exitStatus: Effect.never,
          isRunning: Effect.succeed(true),
          kill: () => Queue.end(stdout).pipe(Effect.asVoid),
          unref: Effect.succeed(Effect.void),
          stdin,
          stdout: Stream.fromQueue(stdout),
          stderr: Stream.empty,
          all: Stream.empty,
          getInputFd: () => Sink.drain,
          getOutputFd: () => Stream.empty,
        }),
      ),
    );
    return { spawner, send };
  });

// witness: apps/server/src/provider/Layers/CodexSessionRuntime.ts | (yield* Ref.get(sessionRef)).activeTurnId === undefined → false
it.effect(
  "PA-CODEXPLAN: The turn after one that planned names Codex's default mode, since Codex keeps a mode until a turn names another, while a message into the planning turn names none; breaks: 'do it' is answered with another plan, because Codex may still only plan",
  () =>
    Effect.gen(function* () {
      const modes: Array<string | undefined> = [];
      const { spawner, send } = yield* codexAnswering(modes);
      const runtime = yield* makeCodexSessionRuntime({
        threadId: ThreadId.make("plan"),
        binaryPath: "codex",
        cwd: "/workspace",
        runtimeMode: "full-access",
        environment: {},
      }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner));
      yield* runtime.start();
      const planned = yield* runtime.sendTurn({ input: "Plan it", interactionMode: "plan" });
      yield* runtime.sendTurn({ input: "Keep it short" });
      expect(modes).toEqual(["plan", undefined]);
      yield* send({
        jsonrpc: "2.0",
        method: "turn/completed",
        params: {
          threadId: "codex-1",
          turn: { id: planned.turnId, items: [], status: "completed" },
        },
      });
      yield* runtime.events.pipe(
        Stream.takeUntil((event) => event.method === "turn/completed"),
        Stream.runDrain,
      );
      yield* runtime.sendTurn({ input: "Do it" });
      yield* runtime.sendTurn({ input: "And the footer" });
      expect(modes.slice(2)).toEqual(["default", undefined]);
    }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
