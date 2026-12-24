import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { OpenCodeClient, OpenCodeEvent } from "@opencode/client";
import {
  CodexSettings,
  EventId,
  OpenCodeSettings,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  TurnId,
  type ProviderEvent,
  type ProviderRuntimeEvent,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../config.ts";
import { unreadFileOf } from "../../mateServing.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { makeCodexAdapter } from "../Layers/CodexAdapter.ts";
import type { CodexSessionRuntimeShape } from "../Layers/CodexSessionRuntime.ts";
import { makeOpenCodeAdapter } from "../Layers/OpenCodeAdapter.ts";
import { OpenCodeRuntime, type OpenCodeRuntimeShape } from "../opencodeRuntime.ts";

const layer = Layer.mergeAll(
  ServerConfig.layerTest(NodeOS.tmpdir(), { prefix: "unread-" }),
  ServerSettingsService.layerTest(),
).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)));

/** The thread's unread file, with what an earlier server left in it; empty once none waits. */
const unreadLeft = (threadId: ThreadId) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const { stateDir } = yield* ServerConfig;
    const target = unreadFileOf(stateDir, threadId);
    yield* fs.makeDirectory(`${stateDir}/mate-serving`, { recursive: true });
    yield* fs.writeFileString(target, "an-earlier-servers");
    return fs.readFileString(target).pipe(Effect.orElseSucceed(() => null));
  });

/** Answers once the adapter told an event that the case waits on. */
const toldBy = Effect.fn(function* (
  events: Stream.Stream<ProviderRuntimeEvent>,
  waited: (event: ProviderRuntimeEvent) => boolean,
) {
  const told = yield* Queue.unbounded<void>();
  yield* Stream.runForEach(events, (event) =>
    waited(event) ? Queue.offer(told, undefined) : Effect.void,
  ).pipe(Effect.forkScoped);
  return Queue.take(told);
});

// witness: apps/server/src/provider/Layers/CodexAdapter.ts | if (item?.type === "userMessage" && item.clientId) yield* unread.gone(item.clientId); → void item;
it.live(
  "PA-CODEXUNREAD: A message sent into Codex's running turn stands in the thread's unread file from Codex's answer to the send until Codex tells the message as an item of its own, or until the turn's end, and what an earlier server left there goes as the session starts; breaks: a person's message waits up to 15 minutes behind a build the Mate only watches",
  () =>
    Effect.gen(function* () {
      const threadId = ThreadId.make("codex-unread");
      const unread = yield* unreadLeft(threadId);
      const events = yield* Queue.unbounded<ProviderEvent>();
      const turnId = TurnId.make("turn-1");
      const session = {
        provider: ProviderDriverKind.make("codex"),
        status: "ready" as const,
        runtimeMode: "full-access" as const,
        threadId,
        createdAt: "2026-12-24T00:00:00.000Z",
        updatedAt: "2026-12-24T00:00:00.000Z",
      };
      const runtime = {
        start: () => Effect.succeed(session),
        getSession: Effect.succeed(session),
        sendTurn: () => Effect.succeed({ threadId, turnId }),
        events: Stream.fromQueue(events),
        close: Effect.void,
      } as unknown as CodexSessionRuntimeShape;
      const adapter = yield* makeCodexAdapter(yield* Schema.decodeEffect(CodexSettings)({}), {
        environment: {},
        makeRuntime: () => Effect.succeed(runtime),
      });
      const handled = yield* toldBy(
        adapter.streamEvents,
        (event) =>
          event.type === "turn.completed" ||
          (event.type === "item.completed" && event.payload.itemType === "assistant_message"),
      );
      const tell = (method: string, payload: Record<string, unknown>) =>
        Queue.offer(events, {
          id: EventId.make(method),
          kind: "notification",
          provider: session.provider,
          threadId,
          createdAt: session.createdAt,
          method,
          turnId,
          payload: { threadId: "codex-thread", turnId, ...payload },
        });
      const reply = tell("item/completed", {
        completedAtMs: 1,
        item: { type: "agentMessage", id: "reply", text: "On it." },
      });
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      expect(yield* unread).toBe("");

      yield* adapter.sendTurn({ threadId, input: "Deploy the app", attachments: [] });
      expect(yield* unread).toBe("");
      const steer = (messageId: string) =>
        adapter.sendTurn({ threadId, input: "And now?", attachments: [], messageId });
      yield* steer("item-1");
      expect(yield* unread).toBe("item-1");
      yield* tell("item/started", {
        startedAtMs: 1,
        item: { type: "userMessage", id: "native", clientId: "item-1", content: [] },
      });
      yield* reply;
      yield* handled;
      expect(yield* unread).toBe("");

      yield* steer("item-2");
      expect(yield* unread).toBe("item-2");
      yield* tell("turn/completed", { turn: { id: turnId, items: [], status: "completed" } });
      yield* handled;
      expect(yield* unread).toBe("");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

/** One subscription to OpenCode's events: those the case pushes, until the adapter drops it. */
const subscription = () => {
  const queued = [{ type: "server.connected" } as OpenCodeEvent];
  let wake = () => {};
  return {
    push: (event: object) => {
      queued.push(event as OpenCodeEvent);
      wake();
    },
    events: (signal: AbortSignal): AsyncIterable<OpenCodeEvent> => ({
      [Symbol.asyncIterator]: () => ({
        next: async () => {
          while (queued.length === 0 && !signal.aborted) {
            await new Promise<void>((resolve) => {
              wake = resolve;
              signal.addEventListener("abort", () => resolve(), { once: true });
            });
          }
          return signal.aborted
            ? { done: true, value: undefined }
            : { done: false, value: queued.shift()! };
        },
      }),
    }),
  };
};

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | yield* context.unread.held(event.data.inboxID); → void event;
it.live(
  "PA-OCUNREAD: A message sent into OpenCode's running turn stands in the thread's unread file from OpenCode's word that its inbox has it until its word that the message was delivered, or until the turn's end, and what an earlier server left there goes as the session starts; breaks: a person's message waits up to 15 minutes behind a build the Mate only watches",
  () =>
    Effect.gen(function* () {
      const threadId = ThreadId.make("opencode-unread");
      const unread = yield* unreadLeft(threadId);
      const session = subscription();
      const prompts: string[] = [];
      const answered = async () => ({ data: {} });
      const client = {
        event: {
          subscribe: (input: { types?: ReadonlyArray<string>; signal: AbortSignal }) =>
            (input.types === undefined ? session : subscription()).events(input.signal),
        },
        model: {
          list: async () => ({
            data: [
              {
                id: "model",
                providerID: "acme",
                variants: [],
                capabilities: { input: ["text"] },
                limit: { context: 200_000 },
              },
            ],
          }),
        },
        session: {
          create: async () => ({ id: "ses_1", cost: 0 }),
          switchModel: answered,
          switchAgent: answered,
          update: answered,
          interrupt: answered,
          instructions: { entry: { put: answered } },
          prompt: async (input: { id: string }) => {
            prompts.push(input.id);
          },
        },
      } as unknown as OpenCodeClient;
      const runtime = {
        connectToOpenCodeServer: () =>
          Effect.succeed({ url: "http://127.0.0.1:1", external: true, exitCode: null }),
        createOpenCodeClient: () => client,
      } as unknown as OpenCodeRuntimeShape;
      const adapter = yield* makeOpenCodeAdapter(
        yield* Schema.decodeEffect(OpenCodeSettings)({}),
      ).pipe(Effect.provideService(OpenCodeRuntime, runtime));
      const handled = yield* toldBy(
        adapter.streamEvents,
        (event) => event.type === "turn.completed" || event.type === "thread.state.changed",
      );
      const push = (type: string, data: object = {}) =>
        session.push({ type, created: 1, data: { sessionID: "ses_1", ...data } });
      const tell = Effect.fn(function* (type: string, data?: object) {
        push(type, data);
        push("session.compaction.ended");
        yield* handled;
      });
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      expect(yield* unread).toBe("");

      const modelSelection = {
        instanceId: ProviderInstanceId.make("opencode"),
        model: "acme/model",
      };
      const send = Effect.fn(function* (messageId?: string) {
        yield* adapter.sendTurn({
          threadId,
          input: "Deploy the app",
          attachments: [],
          modelSelection,
          ...(messageId === undefined ? {} : { messageId }),
        });
        return { inboxID: prompts.at(-1)!, item: { type: "user" } };
      });
      const first = yield* send();
      yield* tell("session.inbox.enqueued", first);
      yield* tell("session.execution.started");
      yield* tell("session.inbox.delivered", first);
      expect(yield* unread).toBe("");

      const second = yield* send("item-1");
      expect(yield* unread).toBe("");
      yield* tell("session.inbox.enqueued", second);
      expect(yield* unread).toBe("item-1");
      yield* tell("session.inbox.delivered", second);
      expect(yield* unread).toBe("");

      yield* tell("session.inbox.enqueued", yield* send("item-2"));
      expect(yield* unread).toBe("item-2");
      yield* adapter.interruptTurn(threadId);
      push("session.execution.interrupted", { reason: "user" });
      yield* tell("session.compaction.ended");
      expect(yield* unread).toBe("");
    }).pipe(Effect.scoped, Effect.provide(layer)),
);
