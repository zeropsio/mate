import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as AuthSessions from "../persistence/AuthSessions.ts";
import { SqlitePersistenceMemory } from "../persistence/Layers/Sqlite.ts";
import { runMigrations } from "../persistence/Migrations.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import * as ServerSecretStore from "./ServerSecretStore.ts";
import * as SessionStore from "./SessionStore.ts";

const sessionStoreLayer = SessionStore.layer.pipe(
  Layer.provide(AuthSessions.layer),
  Layer.provide(SqlitePersistenceMemory),
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-auth-unit-" })),
  Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

// witness: apps/server/src/auth/SessionStore.ts | return yield* new InvalidSessionTokenSignatureError({}); → yield* Effect.void;
it.effect(
  "AU17: A session token is accepted only with the server's signature and before its expiry on the injected clock, and a websocket token only while its parent session lives",
  () =>
    Effect.gen(function* () {
      const sessions = yield* SessionStore.SessionStore;
      const verdict = <A, E extends { readonly _tag: string }>(check: Effect.Effect<A, E>) =>
        check.pipe(Effect.match({ onFailure: (error) => error._tag, onSuccess: () => "accepted" }));

      const short = yield* sessions.issue({
        method: "bearer-access-token",
        subject: "short",
        ttl: Duration.seconds(10),
      });
      const long = yield* sessions.issue({
        method: "bearer-access-token",
        subject: "long",
        scopes: ["orchestration:read"],
        ttl: Duration.hours(1),
      });
      // The long session's claims under the short session's signature.
      const forged = `${long.token.split(".")[0]}.${short.token.split(".")[1]}`;
      const shortSocket = yield* sessions.issueWebSocketToken(short.sessionId, {
        ttl: Duration.minutes(5),
      });
      const longSocket = yield* sessions.issueWebSocketToken(long.sessionId, {
        ttl: Duration.minutes(5),
      });

      expect([
        yield* verdict(sessions.verify(short.token)),
        yield* verdict(sessions.verify(forged)),
        yield* verdict(sessions.verifyWebSocketToken(shortSocket.token)),
      ]).toEqual(["accepted", "InvalidSessionTokenSignatureError", "accepted"]);

      yield* TestClock.adjust(Duration.seconds(9));
      expect(yield* verdict(sessions.verify(short.token))).toBe("accepted");

      yield* TestClock.adjust(Duration.seconds(1));
      yield* sessions.revoke(long.sessionId);
      expect([
        yield* verdict(sessions.verify(short.token)),
        yield* verdict(sessions.verifyWebSocketToken(shortSocket.token)),
        yield* verdict(sessions.verifyWebSocketToken(longSocket.token)),
      ]).toEqual([
        "SessionTokenExpiredError",
        "WebSocketSessionExpiredError",
        "WebSocketSessionRevokedError",
      ]);
    }).pipe(Effect.provide(Layer.merge(sessionStoreLayer, TestClock.layer()))),
);

// witness: apps/server/src/persistence/Migrations/068_DropRelayAuth.ts | WHERE value NOT IN ('relay:read', 'relay:write') → WHERE value NOT IN ('relay:write')
it.effect(
  "AU-RELAY: A Mate's migration leaves no stored session or pairing link with a relay scope or a DPoP binding: the scopes leave each row and a DPoP-bound row is deleted; breaks: the server cannot read the sessions it lists and checks",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 67 });
      const issued = "2026-12-01T00:00:00.000Z";
      const expires = "2027-01-01T00:00:00.000Z";
      yield* sql`
        INSERT INTO auth_sessions (session_id, subject, scopes, method, issued_at, expires_at)
        VALUES
          ('web', 'web', '["orchestration:read","relay:read","orchestration:operate"]', 'bearer-access-token', ${issued}, ${expires}),
          ('phone', 'phone', '["orchestration:read","relay:write"]', 'dpop-access-token', ${issued}, ${expires})
      `;
      yield* sql`
        INSERT INTO auth_pairing_links (id, credential, method, scopes, subject, proof_key_thumbprint, created_at, expires_at)
        VALUES
          ('laptop', 'one', 'one-time-token', '["relay:read","review:write"]', 'laptop', NULL, ${issued}, ${expires}),
          ('phone', 'two', 'one-time-token', '["orchestration:read"]', 'phone', 'thumbprint', ${issued}, ${expires})
      `;
      yield* runMigrations();

      expect(yield* sql`SELECT session_id AS "id", scopes, method FROM auth_sessions`).toEqual([
        {
          id: "web",
          scopes: '["orchestration:read","orchestration:operate"]',
          method: "bearer-access-token",
        },
      ]);
      expect(yield* sql`SELECT * FROM auth_pairing_links`).toEqual([
        expect.objectContaining({ id: "laptop", scopes: '["review:write"]' }),
      ]);
      expect(
        (yield* sql<{ readonly name: string }>`PRAGMA table_info(auth_pairing_links)`).map(
          (column) => column.name,
        ),
      ).not.toContain("proof_key_thumbprint");
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
