import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import type { PlatformWatchSocket } from "../../zerops/data/platformSocket.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import type { PlatformSignal } from "../../zerops/knowledge/signals.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { makeZeropsWire, type ZeropsWireClient } from "./zeropsWire.ts";

/** The read of a wire whose every request is refused with the given status and code. */
const refusing = (status: number, code: string) => {
  const client: ZeropsWireClient = {
    baseUrl: "https://v1.test",
    exchangeWebSocketToken: async () => ({ webSocketToken: "v2" }),
    requestData: async () => {
      throw new ZeropsApiError("v3", "not-found", status, code);
    },
    renewHeldSession: async () => undefined,
  };
  const { read } = makeZeropsWire({ client });
  if (read === undefined) throw new Error("the Zerops wire reads");
  return read;
};

// witness: packages/client-runtime/src/data/adapters/zeropsWire.ts | notFoundCodeOf(path) === cause.code) return 404; → cause.code.endsWith("NotFound")) return 404;
it.effect(
  "AD71: A Zerops read answers gone only when the not-found code is that entity's own, a project's projectNotFound at 400 included; any other 400 or 404 fails the read",
  () =>
    Effect.gen(function* () {
      expect(yield* refusing(400, "projectNotFound")("/project/v1")).toEqual({
        status: 404,
        body: null,
      });
      expect(yield* refusing(404, "serviceStackNotFound")("/service-stack/v1")).toEqual({
        status: 404,
        body: null,
      });

      for (const [status, code, path] of [
        [400, "serviceStackNotFound", "/project/v1"],
        [404, "projectNotFound", "/service-stack/v1"],
        [400, "v4", "/project/v1"],
        [404, "v4", "/project/v1"],
      ] as const) {
        const exit = yield* Effect.exit(refusing(status, code)(path));
        expect(Exit.isFailure(exit), `${status} ${code} ${path}`).toBe(true);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/zeropsWire.ts | waitForWake.pipe(Effect.as("wake" as const)), → waitForWake.pipe(Effect.as("pong" as const)),
it.effect(
  "AD131: A Zerops receiver pings immediately on a visible wake and fails as transient if that ping has no pong within eight seconds",
  () =>
    Effect.gen(function* () {
      const opened = yield* Deferred.make<void>();
      const sent: string[] = [];
      const socket: PlatformWatchSocket = {
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        send: (data) => sent.push(data),
        close: () => {},
      };
      let wake: (signal: PlatformSignal) => void = () => {};
      const wire = makeZeropsWire({
        client: {
          baseUrl: "https://zerops.invalid",
          exchangeWebSocketToken: async () => ({ webSocketToken: "test" }),
          requestData: async () => undefined,
          renewHeldSession: async () => undefined,
        },
        makeSocket: () => {
          queueMicrotask(() => socket.onmessage?.({ data: '{"type":"SocketSuccess"}' }));
          return socket;
        },
        wakes: (hear) => {
          wake = hear;
          return () => {
            wake = () => {};
          };
        },
      });
      const receiver = yield* Effect.forkChild(
        Effect.scoped(
          Effect.gen(function* () {
            const { frames } = yield* wire.open(() => {});
            yield* Deferred.succeed(opened, undefined);
            yield* Stream.runDrain(frames);
          }),
        ),
      );
      yield* Deferred.await(opened);

      yield* TestClock.adjust(15_000);
      expect(sent.splice(0)).toEqual(['{"type":"ping"}']);
      yield* TestClock.adjust(4_000);
      wake({ type: "wake", visible: true, cause: "sleep" });
      yield* settle;
      expect(sent).toEqual(['{"type":"ping"}']);
      yield* TestClock.adjust(7_999);
      expect(receiver.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust(1);
      yield* settle;
      expect(receiver.pollUnsafe()?._tag).toBe("Failure");
      expect(yield* Effect.flip(Fiber.join(receiver))).toMatchObject({ outcome: "transient" });
    }),
);
