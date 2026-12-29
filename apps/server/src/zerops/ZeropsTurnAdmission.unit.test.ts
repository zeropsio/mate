import { expect, it } from "@effect/vitest";
import { ZeropsUserId } from "@t3tools/contracts";
import { CLASHES_WITH_MAIN } from "@t3tools/shared/hqChanges";
import { loginTurnRefusal } from "@t3tools/shared/zeropsAgentAuth";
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
const doorOver = (
  answer: () => Response,
  standing: ZeropsSignerStanding["Service"]["standing"] = () => Effect.succeed("may"),
) =>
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
    Effect.provideService(ZeropsSignerStanding, { standing } as never),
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

// witness: apps/server/src/zerops/ZeropsTurnAdmission.ts | principal.kind === "crew" || opens === true → principal.kind === "crew"
it.effect(
  "RH-MESSAGE-STANDING: A Mate's message asks HQ whether its owner may run turns here as its run opens, and is refused for now without a yes; its run carried on later, and a caller with its own answer, ask nothing; breaks: a message queued behind other work starts on the sign-in of somebody removed meanwhile",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO engine_work_message (message_id, message_json)
        VALUES (${clash.id}, ${JSON.stringify(clash)})
      `;
      const asked: Array<string> = [];
      const start = (says: "may" | "left" | undefined, input: object) =>
        Effect.gen(function* () {
          const door = yield* doorOver(
            () => Response.json({ change: clashing }),
            (userId) =>
              Effect.sync(() => {
                asked.push(userId);
                return says;
              }),
          );
          const outcome = yield* door
            .admitRun({
              instanceId: "work",
              principal: {
                kind: "mate",
                messageId: clash.id,
                ownerUserId: ZeropsUserId.make("u-ana"),
              },
              ...input,
            })
            .pipe(
              Effect.match({
                onFailure: (refusal) => (refusal.undetermined ? "undetermined" : refusal.forNow),
                onSuccess: () => "starts",
              }),
            );
          return [outcome, asked.splice(0)];
        });
      expect(yield* start("may", { opens: true })).toEqual(["starts", ["u-ana"]]);
      expect(yield* start("left", { opens: true })).toEqual([true, ["u-ana"]]);
      expect(yield* start(undefined, { opens: true })).toEqual(["undetermined", ["u-ana"]]);
      expect(yield* start("left", { opens: false })).toEqual(["starts", []]);
      const own = { standing: () => Effect.succeed("left") };
      expect(yield* start("may", own)).toEqual([true, []]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

/** The door over a login's record in `signer`, its credential in `held`. */
const doorOnLogin = (
  login: "work" | "default",
  now: { signer?: string; held: boolean; token?: boolean },
) =>
  Effect.gen(function* () {
    const signers = {
      loginRefusal: ({ state, token, person }: Parameters<typeof loginTurnRefusal>[0]) =>
        Effect.succeed(
          loginTurnRefusal({
            state,
            token,
            person,
            signer: now.signer === undefined ? undefined : ZeropsUserId.make(now.signer),
          }),
        ),
    };
    return yield* make.pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make(() => Effect.die("HQ was asked")),
      ),
      Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
      Effect.provideService(ServerConfig.ServerConfig, {
        cwd: "/",
        zerops: { hqOrigin: "https://hq.test" },
      } as never),
      Effect.provideService(ZeropsLogins, {
        resolve: () =>
          Effect.succeed(
            login === "work"
              ? { id: "work", agent: "claude-code", kind: "subscription", label: "work" }
              : undefined,
          ),
        latest: Effect.sync(() => [
          { id: "work", state: now.held ? "authorized" : "not-authorized" },
        ]),
      } as never),
      Effect.provideService(ZeropsAgentLogin, {
        latest: Effect.succeed({}),
        changes: Stream.never,
      } as never),
      Effect.provideService(ZeropsProjectSigners, signers as never),
      Effect.provideService(ZeropsAutomation, { automated: Effect.succeed(false) } as never),
      Effect.provideService(ZeropsAgentAuth, {
        rowOn: () => Effect.sync(() => ({ credPresent: now.held, flagToken: now.token === true })),
      } as never),
      Effect.provideService(ZeropsSignerStanding, {
        standing: () => Effect.die("HQ was asked"),
      } as never),
      Effect.provideService(ProviderInstances, {
        driverKindOf: () => Effect.succeed("claudeAgent"),
      } as never),
    );
  });

// witness: apps/server/src/zerops/ZeropsTurnAdmission.ts | if (found?.refused === undefined || !found.held) return found?.whose; → return found?.whose;
it.effect(
  "RH-LOGINKEEPS: As an admitted turn's agent starts, a login that holds another person's credential, or one nobody is recorded for, refuses it in admission's own sentence; its own person's, a token and a login that went pass, and it says whose the login is; breaks: one person's words run on another person's account, or an ordinary turn is refused",
  () =>
    Effect.gen(function* () {
      const asks = (login: "work" | "default", now: Parameters<typeof doorOnLogin>[1]) =>
        Effect.gen(function* () {
          const door = yield* doorOnLogin(login, now);
          return yield* door
            .keepsLogin({
              instanceId: login,
              principal: { kind: "standup", startedBy: ZeropsUserId.make("u-ana") },
            })
            .pipe(
              Effect.match({
                onFailure: ({ message, agentAdmission }) => [message, agentAdmission?.reason],
                onSuccess: (whose) => whose,
              }),
            );
        });
      expect(yield* asks("default", { signer: "u-ben", held: true })).toEqual([
        "This agent was signed in by another project member — only they can run it.",
        "not-permitted",
      ]);
      expect(yield* asks("work", { signer: "u-ben", held: true })).toEqual([
        "Claude Code · work was signed in by another project member — only they can run it.",
        "not-permitted",
      ]);
      expect(yield* asks("default", { held: true })).toEqual([
        expect.any(String),
        "missing-sign-in",
      ]);
      for (const login of ["work", "default"] as const) {
        expect(yield* asks(login, { signer: "u-ana", held: true })).toBe("u-ana");
        expect(yield* asks(login, { held: false })).toBe("none");
      }
      expect(yield* asks("default", { signer: "u-ben", held: true, token: true })).toBe("token");
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
