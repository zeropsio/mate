import { expect, it } from "@effect/vitest";
import { ZeropsUserId } from "@t3tools/contracts";
import { CLASHES_WITH_MAIN } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { sqliteWithEngineTables } from "../engine/testing/fixtures.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { clash, clashing } from "./admission/clashFixture.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { ZeropsAutomation } from "./ZeropsAutomation.ts";
import { ZeropsLogins } from "./ZeropsLogins.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { ZeropsProjectSigners } from "./ZeropsProjectSigners.ts";
import { ZeropsSignerStanding } from "./ZeropsSignerStanding.ts";
import { make } from "./ZeropsTurnAdmission.ts";

/** The door on a login its owner signed in, with HQ's answer about the notice's change. */
const doorOver = (answer: () => Response) =>
  make.pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.sync(() => HttpClientResponse.fromWeb(request, answer())),
      ),
    ),
    Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
    Effect.provideService(ServerConfig.ServerConfig, {
      cwd: "/",
      zerops: { hqOrigin: "https://hq.test" },
    } as never),
    Effect.provideService(ZeropsLogins, {
      resolve: () => Effect.succeed({ id: "work", agent: "claude-code", kind: "subscription" }),
      latest: Effect.succeed([{ id: "work", state: "signed-in" }]),
    } as never),
    Effect.provideService(ZeropsAgentLogin, {
      latest: Effect.succeed({}),
      changes: Stream.never,
    } as never),
    Effect.provideService(ZeropsProjectSigners, {
      loginRefusal: () => Effect.succeed(undefined),
    } as never),
    Effect.provideService(ZeropsAutomation, { automated: Effect.succeed(false) } as never),
    Effect.provideService(ZeropsAgentAuth, {} as never),
    Effect.provideService(ZeropsSignerStanding, {} as never),
    Effect.provideService(ProviderInstances, {} as never),
  );

// witness: apps/server/src/zerops/ZeropsTurnAdmission.ts | opens === true ? changeNoticeOf(mateMessage) : undefined → undefined
it.effect(
  "RH-NOTICE-TURN: A clash's notice that waited behind other work starts its turn only while HQ still asks the merge of main of this Mate; breaks: the Mate merges main into the branch in the middle of a newer Draft over the accepted version",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO engine_work_message (message_id, message_json)
        VALUES (${clash.id}, ${JSON.stringify(clash)})
      `;
      const start = (answer: () => Response, opens = true) =>
        Effect.gen(function* () {
          const door = yield* doorOver(answer);
          return yield* door
            .admitRun({
              instanceId: "work",
              principal: {
                kind: "mate",
                messageId: clash.id,
                ownerUserId: ZeropsUserId.make("u-ana"),
              },
              opens,
            })
            .pipe(
              Effect.match({
                onFailure: ({ forNow, undetermined }) => ({ forNow, undetermined }),
                onSuccess: () => "starts",
              }),
            );
        });
      const says = (change: unknown) => () => Response.json({ change });
      const held = { forNow: true, undetermined: undefined };
      const drafted = {
        ...clashing,
        standing: { ...clashing.standing, draft: { kind: "ready", note: CLASHES_WITH_MAIN } },
      };
      expect(yield* start(says(clashing))).toBe("starts");
      expect(yield* start(says(drafted))).toEqual(held);
      expect(yield* start(says({ ...clashing, next: { who: null, move: "wait-build" } }))).toEqual(
        held,
      );
      expect(yield* start(says(null))).toEqual(held);
      expect(yield* start(() => new Response(null, { status: 503 }))).toEqual(held);
      // Its own work carried on past a limit is not asked again.
      expect(yield* start(says(drafted), false)).toBe("starts");
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
