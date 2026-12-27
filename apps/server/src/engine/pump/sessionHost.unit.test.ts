import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import {
  CodexSettings,
  EventId,
  ProviderDriverKind,
  type ProviderEvent,
  SessionId,
  type TurnHandle,
  TurnId,
} from "@t3tools/contracts";

import { ServerConfig } from "../../config.ts";
import { makeCodexAdapter } from "../../provider/Layers/CodexAdapter.ts";
import type { CodexSessionRuntimeShape } from "../../provider/Layers/CodexSessionRuntime.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { hostEvent, hostThread, makeHostHarness } from "../testing/pump/hostHarness.ts";
import { T, fired, play, prepared, r, send, sent, settled } from "../testing/scene.ts";
import type { CallPictures } from "./callPictures.ts";
import { ITEM_TEXT_LIMIT, type SendEvidence } from "./toCore.ts";

const S1 = SessionId.make("mate/s/1.1");
const H1 = "mate/r/1" as TurnHandle;
/** A 1×1 PNG, as a Zerops tool returns a screenshot. */
const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PICTURE_ASSET = {
  id: "asset-1",
  threadId: "mate/s/1",
  ownerId: "call-1",
  name: "tool-image",
  provenance: "capture",
  original: { status: "ready", digest: "a".repeat(64), mimeType: "image/png", sizeBytes: 68 },
} as never;
const PAGE_ASSET = {
  id: "asset-3",
  threadId: "mate/s/1",
  ownerId: "call-1",
  name: "page-0123456789abcdef.html",
  provenance: "capture",
  original: { status: "ready", digest: "b".repeat(64), mimeType: "text/html", sizeBytes: 13 },
} as never;

/** A host with session S1 open and the send of H1 taken by the driver as native turn T1. */
const sending = (options: Parameters<typeof makeHostHarness>[0] = {}) =>
  Effect.gen(function* () {
    const harness = yield* makeHostHarness(options);
    const { host } = harness;
    yield* host.begin(S1);
    yield* host.record({ kind: "start", session: S1, from: "fresh" });
    yield* host.record({ kind: "started" });
    yield* host.openGate(S1);
    const evidence = yield* host.beginSend(H1, "new");
    return { ...harness, evidence };
  });

/** A Codex turn whose one call closes with `item`; the call's closing signal and what was stored. */
const turnWith = (item: Record<string, unknown>) =>
  Effect.gen(function* () {
    const stored: Array<string> = [];
    const pictures: CallPictures = {
      answer: (conversation, text) =>
        Effect.sync(() => {
          stored.push(`answer of ${conversation}: ${text}`);
          return { pictures: [], films: [] };
        }),
      results: (_thread, key, images) =>
        Effect.sync(() => {
          stored.push(`${key}: ${images.length} picture`);
          return {
            images: images.map((image) => ({
              mimeType: image.mimeType,
              asset: PICTURE_ASSET,
              width: 1,
              height: 1,
            })),
            dropped: false,
          };
        }),
      looked: (_thread, key, path) =>
        Effect.sync(() => {
          stored.push(`${key}: ${path}`);
          return { imagePath: "mate-asset:asset-2", imageName: "home.png" };
        }),
      page: (_thread, key, file) =>
        Effect.sync(() => {
          stored.push(`${key}: page ${file}`);
          return { asset: PAGE_ASSET, bytes: 13 };
        }),
    };
    const { host, told } = yield* sending({ pictures });
    yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
    yield* host.offer(hostEvent("turn.started", { turnId: "T1" }));
    yield* host.offer(
      hostEvent("item.completed", {
        turnId: "T1",
        itemId: "call-1",
        payload: { status: "completed", ...item },
      }),
    );
    yield* host.settled;
    const call = told
      .flat()
      .find((signal) => signal.kind === "item-closed" && signal.body.kind === "call");
    const body = call?.kind === "item-closed" && call.body.kind === "call" ? call.body : undefined;
    return { body, stored };
  });

// witness: apps/server/src/engine/pump/SessionHost.ts | if (sessionCalls > 0) blockers.push("live provider call"); → if (sessionCalls > 1) blockers.push("live provider call");
it.effect(
  "PU1: A provider call the host is making (a deferred interrupt) holds a Mate update back until the call settles, then lets it go; breaks: an update kills the server in the middle of a provider call",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>();
        const finish = yield* Deferred.make<void>();
        const changes = yield* PubSub.unbounded<void>();
        const { host } = yield* sending({
          interruptTurn: Deferred.succeed(started, void 0).pipe(
            Effect.andThen(Deferred.await(finish)),
          ),
          changed: Effect.asVoid(PubSub.publish(changes, void 0)),
        });
        // A Stop before the driver named the turn: sent the moment the send's answer names it.
        yield* host.interruptOrDefer(H1);
        yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
        yield* host.settled;
        yield* Deferred.await(started);
        const blockers = host.updateBlockers;
        assert.ok(blockers);
        const held = (yield* blockers).length;
        assert.isFalse(yield* host.idle);
        // Nothing else changes while the call is held: the next change is the call settling.
        const subscription = yield* PubSub.subscribe(changes);
        yield* Deferred.succeed(finish, void 0);
        yield* Stream.fromSubscription(subscription).pipe(Stream.take(1), Stream.runDrain);
        assert.strictEqual((yield* blockers).length, held - 1);
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | return Effect.interruptible(Deferred.await(done)); → return Effect.interruptible(Effect.suspend(() => (waiting.has(turn) ? Deferred.await(done) : Effect.never)));
it.effect(
  "PU2: A send's evidence reaches it even when the driver answered before the send waited; breaks: the send waits for an answer that already came",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { host, evidence } = yield* sending();
        yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
        // The driver took it, and the host folded that, before the send waits.
        yield* host.settled;
        const waited = yield* Effect.forkChild(Effect.timeoutOption(evidence, "1 second"));
        yield* TestClock.adjust("1 second");
        assert.deepStrictEqual(
          yield* Fiber.join(waited),
          Option.some<SendEvidence>({ _tag: "Accepted", as: "opened", into: null }),
        );
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | for (let attempt = 1; ; attempt++) { → for (let attempt = 1; attempt <= 3; attempt++) {
it.effect(
  "PU3: A batch the actor fails to take is told again until it takes it, so a turn's end is never lost; breaks: the run shows running for good",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { host, told } = yield* sending({ failFirst: 8 });
        yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
        yield* host.offer(
          hostEvent("turn.completed", { turnId: "T1", payload: { state: "completed" } }),
        );
        const settled = yield* Effect.forkChild(host.settled);
        // Eight refusals back off 0.1 s, 0.2 s, … 12.8 s: each step reaches the next attempt.
        for (let step = 0; step < 20; step++) yield* TestClock.adjust("30 seconds");
        yield* Fiber.join(settled);
        assert.deepStrictEqual(
          told.flat().map((signal) => signal.kind),
          ["turn-started", "turn-ended"],
        );
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | ...(stored.images.length === 0 ? {} : { images: stored.images }), → ...(stored.images.length === 0 ? {} : { images }),
it.effect(
  "PU4: A Zerops result's pictures reach the record as references to the Mate's assets, never as bytes; breaks: picture bytes swell the record and every client's frame",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { body, stored } = yield* turnWith({
          itemType: "mcp_tool_call",
          title: "zerops_browser",
          data: {
            item: {
              type: "mcpToolCall",
              id: "call-1",
              server: "zerops",
              tool: "zerops_browser",
              status: "completed",
              arguments: { url: "https://api.example" },
              result: {
                content: [
                  { type: "text", text: '{"status":"ok"}' },
                  { type: "image", data: PIXEL, mimeType: "image/png" },
                ],
              },
            },
          },
        });
        assert.deepStrictEqual(stored, ["mate/r/1.i1: 1 picture"]);
        assert.deepStrictEqual(body?.result, {
          toolName: "zerops_browser",
          resultText: '{"status":"ok"}',
          images: [{ mimeType: "image/png", asset: PICTURE_ASSET, width: 1, height: 1 }],
        });
        assert.notProperty(body?.result?.images?.[0], "data");
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | if (kept !== null && body.result !== undefined) { → if (kept === null && body.result !== undefined) {
it.effect(
  "PU5: A page the Mate publishes is recorded on its call by reference, with its title, size and time; breaks: the call card cannot open the page",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const file = "/var/www/.zcp/state/pages/page-0123456789abcdef.html";
        const { body, stored } = yield* turnWith({
          itemType: "mcp_tool_call",
          title: "zerops_publish_page",
          data: {
            item: {
              type: "mcpToolCall",
              id: "call-1",
              server: "zerops",
              tool: "zerops_publish_page",
              status: "completed",
              arguments: { title: "Plan", path: "plan.html" },
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      page: { id: "page-0123456789abcdef", title: "Plan", file, bytes: 13 },
                      message: "Published",
                    }),
                  },
                ],
              },
            },
          },
        });
        assert.deepStrictEqual(stored, [`mate/r/1.i1: page ${file}`]);
        assert.deepStrictEqual(body?.result?.page, {
          asset: PAGE_ASSET,
          title: "Plan",
          bytes: 13,
          publishedAt: body?.endedAt ?? -1,
        });
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | if (picture !== null) body = { ...body, shows: { ...body.shows, ...picture } }; → if (picture !== null) body = { ...body, shows: { ...picture, ...body.shows } };
it.effect(
  "PU6: A workspace picture a call looked at is named by its asset; breaks: the call card shows a path the browser cannot read",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { body, stored } = yield* turnWith({
          itemType: "image_view",
          title: "Image view",
          data: { item: { type: "imageView", id: "call-1", path: "shots/home.png" } },
        });
        assert.deepStrictEqual(stored, ["mate/r/1.i1: shots/home.png"]);
        assert.strictEqual(body?.shows?.imagePath, "mate-asset:asset-2");
        assert.strictEqual(body?.shows?.imageName, "home.png");
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | signal.detail ?? signal.body.text, → signal.body.text,
it.effect(
  "PU-LONG-ANSWER: An answer longer than its record's text is kept whole for its pictures, and its record carries their sizes; breaks: a picture past the record's first 16 KiB vanishes when zcp prunes its store",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const kept: Array<string> = [];
        const keep = (): never => {
          throw new Error("no call here");
        };
        const pictures: CallPictures = {
          answer: (_conversation, text) =>
            Effect.sync(() => {
              kept.push(text);
              return {
                pictures: [
                  { target: "shot-3", asset: "mate-asset:shot", width: 1280, height: 720 },
                ],
                films: [{ target: "walk.mp4", asset: "mate-asset:walk" }],
              };
            }),
          results: keep,
          looked: keep,
          page: keep,
        };
        const { host, told } = yield* sending({ pictures });
        yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
        yield* host.offer(hostEvent("turn.started", { turnId: "T1" }));
        const answer = `${"a".repeat(ITEM_TEXT_LIMIT)} ![home](shot-3)`;
        const at = { turnId: "T1", itemId: "reply" };
        yield* host.offer(
          hostEvent("item.started", {
            ...at,
            payload: { itemType: "assistant_message", status: "inProgress" },
          }),
        );
        yield* host.offer(
          hostEvent("content.delta", {
            ...at,
            payload: { streamKind: "assistant_text", delta: answer },
          }),
        );
        yield* host.offer(
          hostEvent("item.completed", {
            ...at,
            payload: { itemType: "assistant_message", status: "completed" },
          }),
        );
        yield* host.settled;
        assert.deepStrictEqual(kept, [answer]);
        const closed = told.flat().find((signal) => signal.kind === "item-closed");
        assert.deepInclude(closed?.kind === "item-closed" ? closed.body : {}, {
          kind: "note",
          pictures: [{ target: "shot-3", asset: "mate-asset:shot", width: 1280, height: 720 }],
          films: [{ target: "walk.mp4", asset: "mate-asset:walk" }],
        });
      }),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | if (!asked) exited = { session, words }; → if (asked) exited = { session, words };
it.effect(
  "PU7: A session that ended without the engine asking keeps the words it ended in for a send that then finds it gone, while a live session and a close the engine asked for give none; breaks: a send into a Claude session that failed before its first turn says only that the session was not live (live check, 2026-11-20)",
  () =>
    Effect.gen(function* () {
      // Claude Code's words for a resume it refused, as the bridge reports its exit.
      const WORDS = "No conversation found with session ID: 88888888-0000-0000-0000-000000000001";
      const exit = () =>
        hostEvent("session.exited", {
          provider: "claudeAgent",
          payload: { exitKind: "error", reason: WORDS },
        });
      const opened = Effect.gen(function* () {
        const { host } = yield* makeHostHarness({ driver: "claudeAgent" });
        yield* host.begin(S1);
        yield* host.record({ kind: "start", session: S1, from: "fresh" });
        yield* host.record({ kind: "started" });
        yield* host.openGate(S1);
        return host;
      });

      yield* Effect.scoped(
        Effect.gen(function* () {
          const host = yield* opened;
          assert.strictEqual(yield* host.exitWords(S1), undefined);
          yield* host.offer(exit());
          assert.strictEqual(yield* host.exitWords(S1), WORDS);
        }),
      );

      yield* Effect.scoped(
        Effect.gen(function* () {
          const host = yield* opened;
          yield* host.record({ kind: "stop", cause: "asked" });
          yield* host.offer(exit());
          assert.strictEqual(yield* host.exitWords(S1), undefined);
        }),
      );
    }),
);

// witness: apps/server/src/engine/bridge/translate.ts | if (owner.phase === "opening" && !owner.announced) { → if (owner.phase === "opening") {
it.effect(
  "PU-LATEEXIT: The exit of the thread's old process, told while the next session opens, does not end that session, and the session's own exit does, with its words, also before it is recorded as started; breaks: a message after a Grok died is refused, or a Claude that dies as it starts leaves its reason untold",
  () =>
    Effect.gen(function* () {
      const { host } = yield* makeHostHarness({ driver: "grok" });
      const exit = (reason: string) =>
        hostEvent("session.exited", { provider: "grok", payload: { exitKind: "error", reason } });
      yield* host.begin(S1);
      yield* host.record({ kind: "start", session: S1, from: "resume" });
      yield* host.offer(exit("The old one."));
      assert.strictEqual(yield* host.exitWords(S1), undefined);
      yield* host.offer(hostEvent("session.started", { provider: "grok", payload: {} }));
      yield* host.offer(exit("Its own."));
      assert.strictEqual(yield* host.exitWords(S1), "Its own.");
    }),
);

// witness: apps/server/src/engine/pump/toCore.ts | liveWork: () => countWork(true), → liveWork: () => openWork.size,
it.effect(
  "PU-RESTING: A helper resting after its turn (Codex's idle) holds no Mate update while one still running does, and its session's close ends it completed, never lost; breaks: a Mate whose helpers all reported waits for ever on an update, and the restart tells it they were stopped",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { host, told } = yield* sending();
        yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
        yield* host.offer(hostEvent("turn.started", { turnId: "T1" }));
        const helper = (type: string, taskId: string, status?: string) =>
          host.offer(
            hostEvent(type, {
              turnId: "T1",
              payload: { taskId, description: taskId, ...(status === undefined ? {} : { status }) },
            }),
          );
        yield* helper("task.started", "reviewer");
        yield* helper("task.started", "tester");
        yield* helper("task.updated", "reviewer", "idle");
        yield* host.offer(
          hostEvent("turn.completed", { turnId: "T1", payload: { state: "completed" } }),
        );
        yield* host.settled;
        const blockers = host.updateBlockers;
        assert.ok(blockers);
        assert.include(yield* blockers, "live background work");
        yield* helper("task.updated", "tester", "idle");
        yield* host.settled;
        assert.notInclude(yield* blockers, "live background work");
        yield* host.offer(
          hostEvent("session.exited", { payload: { exitKind: "error", reason: "exited" } }),
        );
        yield* host.settled;
        const ended = new Map<string, string>();
        for (const signal of told.flat()) {
          if (signal.kind === "work-upserted" && signal.title !== undefined)
            ended.set(signal.title, signal.status);
        }
        assert.deepStrictEqual(Object.fromEntries(ended), {
          reviewer: "completed",
          tester: "completed",
        });
      }),
    ),
);

// witness: apps/server/src/engine/bridge/translate.ts | ...limitOf(turn.blocked), → ...limitOf(turn.blocked ?? turn.session.ended.at(-1)?.blocked),
it.live(
  "PU-TURN-RESET: If Codex refuses a retry without a new reset, the Mate waits 15 minutes before trying again",
  () =>
    Effect.gen(function* () {
      const { host, told, evidence: firstSend } = yield* sending();
      const events = yield* Queue.unbounded<ProviderEvent>();
      const session = {
        provider: ProviderDriverKind.make("codex"),
        threadId: hostThread,
        status: "ready",
        runtimeMode: "full-access",
        createdAt: "2026-10-08T09:29:00Z",
        updatedAt: "2026-10-08T09:29:00Z",
      } as const;
      const runtime = {
        start: () => Effect.succeed(session),
        getSession: Effect.succeed(session),
        events: Stream.fromQueue(events),
        close: Effect.void,
      } as unknown as CodexSessionRuntimeShape;
      const adapter = yield* makeCodexAdapter(yield* Schema.decodeEffect(CodexSettings)({}), {
        environment: {},
        makeRuntime: () => Effect.succeed(runtime),
      });
      yield* adapter.startSession({ threadId: hostThread, runtimeMode: "full-access" });
      const refused = Effect.fn(function* (n: number, createdAt: string, reset?: number) {
        const turnId = TurnId.make(`T${n}`);
        const tell = (method: string, payload: object) =>
          Queue.offer(events, {
            id: EventId.make(`${turnId}:${method}`),
            kind: "notification",
            provider: session.provider,
            threadId: hostThread,
            createdAt,
            method,
            ...(method === "account/rateLimits/updated" ? {} : { turnId }),
            payload,
          });
        const ack = host.record({ kind: "sent", turn: T(n), nativeTurn: turnId });
        const evidence = n === 1 ? firstSend : yield* host.beginSend(T(n), "new");
        if (n > 1) yield* ack;
        const turn = { id: turnId, items: [] };
        yield* tell("turn/started", {
          threadId: "native",
          turn: { ...turn, status: "inProgress" },
        });
        if (reset !== undefined)
          yield* tell("account/rateLimits/updated", {
            rateLimits: { primary: { usedPercent: 100, resetsAt: reset / 1000 } },
          });
        const error = {
          codexErrorInfo: n === 3 ? "rateLimitExceeded" : "usageLimitExceeded",
          message: "Usage limit reached.",
        };
        yield* tell("turn/completed", {
          threadId: "native",
          turn: { ...turn, status: "failed", error },
        });
        yield* adapter.streamEvents.pipe(
          Stream.takeUntil((event) => event.type === "turn.completed"),
          Stream.runForEach((event) => host.offer(event)),
        );
        if (n === 1) yield* ack;
        yield* evidence;
        yield* host.settled;
        return {
          at: Date.parse(createdAt),
          command: {
            _tag: "ProviderSignals" as const,
            sessionId: S1,
            signals: told.splice(0).flat(),
          },
        };
      });
      const reset = Date.parse("2026-10-08T09:30:00Z");
      const opened = settled(r(1), "session.open", {
        kind: "ok",
        value: {
          sessionId: S1,
          driver: session.provider,
          model: null,
          nativeRef: hostThread,
          capabilities: { steer: true, steerTaken: true },
        },
      });
      const initial = yield* refused(1, session.createdAt, reset);
      const first = [{ command: send(), at: initial.at }, prepared(1), opened, sent(1), initial];
      assert.strictEqual(play(first).state.pausedUntil, reset);
      const second = yield* refused(2, "2026-10-08T09:31:00Z");
      const retry = [...first, fired("usage-resume", r(1), reset), prepared(2), sent(2), second];
      const { state } = play(retry);
      assert.strictEqual(state.pausedUntil, "unknown");
      assert.notProperty(state.runs[r(2)]?.end, "window");
      const probe = second.at + 15 * 60_000;
      assert.deepInclude(
        Object.values(state.wakes).find((wake) => wake.kind === "usage-probe"),
        {
          dueAt: probe,
          joins: r(2),
        },
      );
      const stale = play([...retry, fired("usage-resume", r(2), second.at)]);
      assert.deepStrictEqual(stale.decision, {
        _tag: "Reject",
        rejection: { reason: "wake-not-armed" },
      });
      const next = Date.parse("2026-10-08T10:00:00Z");
      const third = yield* refused(3, "2026-10-08T09:46:00Z", next);
      const again = [...retry, fired("usage-probe", r(2), probe), prepared(3), sent(3), third];
      assert.strictEqual(play(again).state.pausedUntil, next);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          ServerConfig.layerTest(NodeOS.tmpdir(), { prefix: "turn-reset-" }),
          ServerSettingsService.layerTest(),
        ).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
      ),
    ),
);

// witness: apps/server/src/engine/pump/SessionHost.ts | && !loginKept) { → ) {
it.effect(
  "PU-LOGIN-KEPT: A usage limit a Codex session meets after another account signed in is told under the account the session started with, and a Claude one's under the account its message was sent with; breaks: the limit of the old account is held against the new one, and messages wait though it works",
  () =>
    Effect.gen(function* () {
      for (const [driver, met] of [
        ["codex", "first"],
        ["claudeAgent", "second"],
      ] as const) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            let signedIn = "first";
            const { host, told } = yield* makeHostHarness({ driver });
            yield* host.begin(
              S1,
              Effect.sync(() => signedIn),
            );
            yield* host.record({ kind: "start", session: S1, from: "fresh" });
            yield* host.record({ kind: "started" });
            yield* host.openGate(S1);
            signedIn = "second";
            const evidence = yield* host.beginSend(H1, "new");
            yield* host.record({ kind: "sent", turn: H1, nativeTurn: "T1" });
            yield* Effect.forkScoped(evidence);
            yield* host.offer(hostEvent("turn.started", { provider: driver, turnId: "T1" }));
            yield* host.offer(
              hostEvent("turn.completed", {
                provider: driver,
                turnId: "T1",
                payload: { state: "failed", terminalReason: "usage_limit" },
              }),
            );
            yield* host.settled;
            const end = told.flat().find((signal) => signal.kind === "turn-ended");
            assert.deepInclude(end?.kind === "turn-ended" ? end.outcome : undefined, {
              kind: "usage-limited",
              credentialFingerprint: met,
            });
          }),
        );
      }
    }),
);
