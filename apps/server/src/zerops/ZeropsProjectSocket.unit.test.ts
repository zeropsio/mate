import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { make } from "./ZeropsMateKey.ts";
import { processEvents } from "./ZeropsProjectSocket.ts";

// witness: apps/server/src/zerops/ZeropsProjectSocket.ts | login?.status === 401 || login?.status === 403 → login?.status === 403
it.effect(
  "RH-SOCKETLOGIN: After a refused login the project socket waits for a new key or ten minutes, while outages keep the reconnect delays",
  () =>
    Effect.gen(function* () {
      let key = "first";
      let changed = () => {};
      const mateKey = yield* make({
        fs: FileSystem.makeNoop({
          readFileString: () => Effect.sync(() => JSON.stringify({ ZCP_API_KEY: key })),
        }),
        snapshot: undefined,
        storePath: "env.json",
        watch: (_, onChange) => {
          changed = onChange;
          return { dispose: () => {} };
        },
      });
      const answers = [401, 403, 503, undefined, 503];
      const logins: Array<string | undefined> = [];
      const http = HttpClient.make((request) =>
        Effect.suspend(() => {
          const status = answers[logins.length];
          logins.push(request.headers["authorization"]);
          return status === undefined
            ? Effect.never
            : Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status })));
        }),
      );
      yield* processEvents({
        apiBaseUrl: "https://api.zerops.test",
        projectId: "project",
        organisation: Effect.succeed("client"),
        mateKey,
        connect: () => {
          throw new Error("The socket opened without a successful login.");
        },
      }).pipe(
        Stream.runDrain,
        Effect.provideService(HttpClient.HttpClient, http),
        Effect.forkScoped,
      );

      yield* TestClock.adjust("3 minutes");
      expect(logins).toEqual(["Bearer first"]);
      changed();
      yield* TestClock.adjust("1 minute");
      expect(logins).toHaveLength(1);
      key = "second";
      changed();
      yield* TestClock.adjust(0);
      expect(logins).toEqual(["Bearer first", "Bearer second"]);

      yield* TestClock.adjust("599 seconds");
      expect(logins).toHaveLength(2);
      yield* TestClock.adjust("1 second");
      expect(logins).toHaveLength(3);
      yield* TestClock.adjust("1 second");
      expect(logins).toHaveLength(4);
      yield* TestClock.adjust("14 seconds");
      expect(logins).toHaveLength(4);
      yield* TestClock.adjust("1 second");
      expect(logins).toHaveLength(5);
    }),
);
