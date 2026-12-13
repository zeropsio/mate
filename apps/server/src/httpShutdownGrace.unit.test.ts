// A real listener and a real keep-alive client: the connection's lifetime is what is under test.
// @effect-diagnostics nodeBuiltinImport:off
// @effect-diagnostics globalFetchInEffect:off
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import * as NodeHttp from "node:http";

import { closeIdleOnShutdown, HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS } from "./httpShutdownGrace.ts";

// witness: apps/server/src/httpShutdownGrace.ts | export const HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS = 2_000; → export const HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS = 0;
// witness: apps/server/src/httpShutdownGrace.ts | const sweep = setInterval(() => server.closeIdleConnections(), 25); → const sweep = setInterval(() => undefined, 25);
it.live(
  "AW-SHUTDOWNGRACE: A plain request already being answered when the server closes for an update exit still gets its answer within the shutdown grace, and the close then waits on no idle keep-alive connection; breaks: the update hand-off drops a request in flight inside the old server (env-3: one 000 among 3914 answers), or every exit stalls for the whole grace",
  () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const routes = HttpRouter.add(
        "GET",
        "/slow",
        Effect.as(Effect.sleep("300 millis"), HttpServerResponse.text("answered")),
      );
      const server = HttpRouter.serve(routes).pipe(
        Layer.provideMerge(
          NodeHttpServer.layer(() => closeIdleOnShutdown(NodeHttp.createServer()), {
            port: 0,
            host: "127.0.0.1",
            gracefulShutdownTimeout: HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS,
          }),
        ),
      );
      const context = yield* Layer.buildWithScope(server, scope);
      const address = (yield* Effect.provide(
        Effect.flatMap(Effect.service(HttpServer.HttpServer), (s) => Effect.succeed(s.address)),
        context,
      )) as { readonly _tag: string; readonly port: number };
      const answer = Effect.promise(() =>
        fetch(`http://127.0.0.1:${address.port}/slow`).then(
          async (response) => ({ status: response.status, body: await response.text() }),
          () => ({ status: 0, body: "" }),
        ),
      );
      const pending = yield* Effect.forkChild(answer);
      yield* Effect.sleep("100 millis");
      const closing = yield* Clock.currentTimeMillis;
      yield* Scope.close(scope, Exit.void);
      // The keep-alive connection is ended once its answer is out, not held to the grace.
      expect((yield* Clock.currentTimeMillis) - closing).toBeLessThan(1_000);
      expect(yield* Fiber.join(pending)).toEqual({ status: 200, body: "answered" });
    }),
);
