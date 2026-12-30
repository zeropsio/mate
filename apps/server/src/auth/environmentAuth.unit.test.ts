import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";

import * as ServerConfig from "../config.ts";
import * as Connections from "../zerops/ZeropsConnections.ts";
import { resolveZeropsEnvironment } from "../zerops/ZeropsEnvironment.ts";
import * as Tickets from "../zerops/ZeropsTicketDoor.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";

const configLayer = (zerops: ServerConfig.ServerConfig["Service"]["zerops"]) =>
  Layer.effect(
    ServerConfig.ServerConfig,
    Effect.map(ServerConfig.ServerConfig, (config) => ({
      ...config,
      zerops,
    })),
  ).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-auth-unit-" })));

const platform = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer);

const request = (headers: Record<string, string> = {}, query = "") =>
  HttpServerRequest.fromWeb(new Request(`https://mate.example/api/shell${query}`, { headers }));

// witness: apps/server/src/auth/EnvironmentAuth.ts | if (Option.isNone(current)) return yield* new ServerAuthInvalidCredentialError({}); → if (Option.isNone(current)) return { sessionId: AuthSessionId.make(handle), subject: handle, method: "bearer-access-token" as const, scopes: [] };
it.effect(
  "AU16: Inside Zerops an HTTP request is admitted on a ticket's connection only while that connection lives and loses access at the same sign-out or refusal that ends the socket; a cookie or upgrade credential is refused even when it names a live connection",
  () =>
    Effect.gen(function* () {
      const opened = Effect.gen(function* () {
        // HQ answers the one ticket's redeem with its person and role.
        const connections = yield* Connections.make.pipe(
          Effect.provideService(
            Tickets.ZeropsTicketDoor,
            Tickets.ZeropsTicketDoor.of({
              refreshKeys: Effect.forkDetach(Effect.void),
              proofHolds: () => Effect.succeed(false),
              listen: Effect.succeed("answers"),
              silent: Effect.succeed(false),
              answered: Effect.void,
              redeem: (ticket) =>
                Effect.succeed(
                  ticket === "opaque-ticket"
                    ? {
                        kind: "admitted",
                        userId: ZeropsUserId.make("jan"),
                        sessionId: "hq-session",
                        admission: { entry: "operates", role: "BASIC_USER" },
                        grantSeconds: 900,
                        sessionSeconds: undefined,
                        askedAtMs: 0,
                      }
                    : { kind: "refused" },
                ),
            }),
          ),
        );
        const auth = yield* EnvironmentAuth.EnvironmentAuth.pipe(
          Effect.provide(
            EnvironmentAuth.zeropsLayer.pipe(
              Layer.provide(
                configLayer(resolveZeropsEnvironment({ projectId: "project", apiHost: undefined })),
              ),
              Layer.provide(Layer.succeed(Connections.ZeropsConnections, connections)),
            ),
          ),
        );
        const admits = (input: HttpServerRequest.HttpServerRequest) =>
          auth.authenticateHttpRequest(input).pipe(Effect.exit, Effect.map(Exit.isSuccess));
        const bearer = admits(request({ authorization: "Bearer opaque-ticket" }));
        return { auth, connections, bearer, admits };
      });

      // Before its socket is admitted, while it lives, and after it closes.
      const lifetime = yield* Effect.gen(function* () {
        const { connections, bearer } = yield* opened;
        const before = yield* bearer;
        // The connection lives for its socket's scope.
        const live = yield* connections
          .admit({ ticket: "opaque-ticket" }, Effect.void)
          .pipe(Effect.andThen(bearer), Effect.scoped);
        return [before, live, yield* bearer];
      }).pipe(Effect.scoped);
      expect(lifetime).toEqual([false, true, false]);

      // The person's sign-out in HQ and HQ's refusal of the Mate's key.
      for (const end of [{ session: "hq-session" }, { everyone: true as const }]) {
        const after = yield* Effect.gen(function* () {
          const { connections, bearer } = yield* opened;
          yield* connections.admit({ ticket: "opaque-ticket" }, Effect.void);
          yield* connections.end(end);
          return yield* bearer;
        }).pipe(Effect.scoped);
        expect(after).toBe(false);
      }

      const others = yield* Effect.gen(function* () {
        const { auth, connections, admits } = yield* opened;
        yield* connections.admit({ ticket: "opaque-ticket" }, Effect.void);
        const { sessionCookieName } = yield* auth.getDescriptor();
        return [
          yield* admits(request({ cookie: `${sessionCookieName}=opaque-ticket` })),
          yield* admits(request({}, "?wsTicket=opaque-ticket")),
          yield* admits(request({ authorization: "DPoP opaque-ticket" })),
          yield* auth
            .authenticateWebSocketUpgrade(request({ authorization: "Bearer opaque-ticket" }))
            .pipe(Effect.exit, Effect.map(Exit.isSuccess)),
        ];
      }).pipe(Effect.scoped);
      expect(others).toEqual([false, false, false, false]);
    }).pipe(Effect.provide(platform)),
);
