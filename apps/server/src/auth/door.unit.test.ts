import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as Connections from "../zerops/ZeropsConnections.ts";
import { resolveZeropsEnvironment } from "../zerops/ZeropsEnvironment.ts";
import {
  snapshotOnlyReader,
  ZeropsMateKey,
  type ZeropsMateKeyReader,
} from "../zerops/ZeropsMateKey.ts";
import * as Tickets from "../zerops/ZeropsTicketDoor.ts";
import { memorySignInStore } from "../zerops/zeropsSignIns.ts";

const HQ = "https://hq.example";
const MATE_KEY = "the-mates-own-key";

interface HqAnswer {
  readonly status: number;
  readonly body: unknown;
}
// HQ's answers to a ticket's redeem, as zeropsio/mate-hq:spec/mate-link.md (Ticket redeem) gives them.
const OPERATES: HqAnswer = {
  status: 200,
  body: {
    userId: "person",
    sessionId: "session",
    entry: "operates",
    role: "BASIC_USER",
    grantSeconds: 900,
  },
};
const WATCHES: HqAnswer = {
  status: 200,
  body: {
    userId: "person",
    sessionId: "session",
    entry: "watches",
    role: "READ_ONLY",
    grantSeconds: 880,
  },
};
const EXTENDS: HqAnswer = {
  status: 200,
  body: { userId: "person", sessionId: "session", grantSeconds: 900 },
};
const REFUSED: HqAnswer = { status: 409, body: { code: "conflict", reason: "ticket_refused" } };

const decodeAsked = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ ticket: Schema.String })),
);

/**
 * A Mate's door and connections against an HQ that answers each redeem as `answer` says, with
 * what HQ was asked, in order.
 */
const mate = (
  answer: (ticket: string, authorization: string | undefined) => Effect.Effect<HqAnswer>,
  holds: { readonly key: string | undefined } | { readonly reader: ZeropsMateKeyReader } = {
    key: MATE_KEY,
  },
) =>
  Effect.gen(function* () {
    const asked: Array<{ url: string; authorization: string | undefined; ticket: string }> = [];
    const hq = HttpClient.make((request) =>
      Effect.gen(function* () {
        const { ticket } = decodeAsked(
          request.body._tag === "Uint8Array"
            ? (request.body.text ?? new TextDecoder().decode(request.body.body))
            : "",
        );
        asked.push({ url: request.url, authorization: request.headers.authorization, ticket });
        const { status, body } = yield* answer(ticket, request.headers.authorization);
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
          }),
        );
      }),
    );
    const door = yield* Tickets.make.pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.effect(
            ServerConfig.ServerConfig,
            Effect.map(ServerConfig.ServerConfig, (config) => ({
              ...config,
              zerops: resolveZeropsEnvironment({
                projectId: "project",
                apiHost: undefined,
                hqOrigin: HQ,
              }),
            })),
          ).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-door-unit-" }))),
          Layer.succeed(
            ZeropsMateKey,
            "reader" in holds ? holds.reader : snapshotOnlyReader(holds.key),
          ),
          Layer.succeed(HttpClient.HttpClient, hq),
        ),
      ),
    );
    const connections = yield* Connections.make.pipe(
      Effect.provideService(Tickets.ZeropsTicketDoor, door),
    );
    return { asked, door, connections };
  });

const platform = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer);
const answers =
  (byTicket: Record<string, HqAnswer>) =>
  (ticket: string): Effect.Effect<HqAnswer> =>
    Effect.succeed(byTicket[ticket] ?? REFUSED);
/** What a first frame opened: who, and at what admission. */
const openedBy = (admitted: Connections.Admitted) =>
  admitted.kind === "admitted"
    ? {
        userId: admitted.connection.userId,
        sessionId: admitted.connection.sessionId,
        admission: admitted.connection.admission,
      }
    : admitted.kind;

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | onExcessProperty: "error", → onExcessProperty: "ignore",
it.effect(
  "AU10: A Zerops ticket opens one connection for the person and at the role HQ answers its redeem with under the Mate's own key, never at one its first frame claims, and a first frame that is not a ticket alone asks HQ nothing",
  () =>
    Effect.gen(function* () {
      const { asked, connections } = yield* mate(
        answers({ "hq-ticket": OPERATES, watch: WATCHES }),
      );
      for (const frame of [
        null,
        [],
        "hq-ticket",
        {},
        { ticket: "" },
        { ticket: "t".repeat(129) },
        { type: "ticket", ticket: "hq-ticket" },
        { ticket: "hq-ticket", role: "OWNER" },
      ]) {
        expect(yield* connections.admit(frame, Effect.void)).toEqual({ kind: "refused" });
      }
      expect(asked).toEqual([]);

      expect(openedBy(yield* connections.admit({ ticket: "hq-ticket" }, Effect.void))).toEqual({
        userId: ZeropsUserId.make("person"),
        sessionId: "session",
        admission: { entry: "operates", role: "BASIC_USER" },
      });
      expect(asked).toEqual([
        {
          url: `${HQ}/api/mate/ticket/redeem`,
          authorization: `Project ${MATE_KEY}`,
          ticket: "hq-ticket",
        },
      ]);
      // The ticket of a connection that is open opens no second one.
      expect(yield* connections.admit({ ticket: "hq-ticket" }, Effect.void)).toEqual({
        kind: "refused",
      });
      expect(openedBy(yield* connections.admit({ ticket: "watch" }, Effect.void))).toEqual({
        userId: ZeropsUserId.make("person"),
        sessionId: "session",
        admission: { entry: "watches", role: "READ_ONLY" },
      });
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | return Option.isSome(decodeRefusal(body)) → return Option.isSome(Option.some(body))
it.effect(
  "AU-REDEEM-UNANSWERED: Only HQ's 200 admits on a ticket and only its 409 conflict/ticket_refused refuses it: any other answer, one this Mate cannot read, none within ten seconds or a Mate without its key decides nothing; breaks: an HQ that is restarting or failing signs people out of their Mates",
  () =>
    Effect.gen(function* () {
      const undecided: ReadonlyArray<HqAnswer> = [
        { status: 400, body: { code: "invalid" } },
        { status: 401, body: { code: "unauthorized" } },
        { status: 404, body: { code: "not_found" } },
        { status: 409, body: { code: "conflict", reason: "mate_not_connected" } },
        { status: 409, body: {} },
        { status: 500, body: { code: "internal" } },
        { status: 503, body: { code: "unavailable", reason: "zerops_unanswered" } },
        // A role the entry does not hold, an entry without its role, a grant of no seconds.
        { status: 200, body: { ...(OPERATES.body as object), role: "READ_ONLY" } },
        { status: 200, body: { ...(EXTENDS.body as object), entry: "watches" } },
        { status: 200, body: { ...(OPERATES.body as object), grantSeconds: 0 } },
        { status: 200, body: {} },
      ];
      let answer: HqAnswer = REFUSED;
      const { door } = yield* mate(() => Effect.sync(() => answer));
      for (answer of undecided)
        expect([answer, yield* door.redeem("hq-ticket")]).toEqual([answer, { kind: "unanswered" }]);
      const decided = yield* mate(answers({ "hq-ticket": OPERATES }));
      expect(yield* decided.door.redeem("another")).toEqual({ kind: "refused" });
      expect((yield* decided.door.redeem("hq-ticket")).kind).toBe("admitted");

      const keyless = yield* mate(answers({ "hq-ticket": OPERATES }), { key: undefined });
      expect(yield* keyless.door.redeem("hq-ticket")).toEqual({ kind: "unanswered" });
      expect(keyless.asked).toEqual([]);

      const silent = yield* mate(() => Effect.never);
      const waiting = yield* silent.door
        .redeem("hq-ticket")
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("9 seconds");
      expect(waiting.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust("1 second");
      expect(yield* Fiber.join(waiting)).toEqual({ kind: "unanswered" });
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | if (unanswered >= REDEEMS_UNANSWERED_MAX) { → if (unanswered > Infinity) {
it.effect(
  "AU-REDEEM-BOUND: At most 64 redeems wait on HQ at once: a ticket presented beyond them is left unanswered without HQ being asked, and one presented after an answer is asked again; breaks: sockets opened with made-up tickets flood HQ through a Mate",
  () =>
    Effect.gen(function* () {
      const answered = yield* Deferred.make<void>();
      const { asked, door } = yield* mate((ticket) =>
        ticket === "beyond" || ticket === "after"
          ? Effect.succeed(OPERATES)
          : Effect.as(Deferred.await(answered), REFUSED),
      );
      const waiting = yield* Effect.forEach(
        Array.from({ length: 64 }, (_, index) => `waiting-${index}`),
        (ticket) => door.redeem(ticket).pipe(Effect.forkChild({ startImmediately: true })),
      );
      expect(yield* door.redeem("beyond")).toEqual({ kind: "unanswered" });
      expect(asked.map(({ ticket }) => ticket)).not.toContain("beyond");
      yield* Deferred.succeed(answered, undefined);
      for (const fiber of waiting) expect(yield* Fiber.join(fiber)).toEqual({ kind: "refused" });
      expect((yield* door.redeem("after")).kind).toBe("admitted");
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | for (const waiting of redeeming) waiting.sessions.add(session); →
it.effect(
  "AU-REDEEM-CLOSED: A session HQ closed, or a refusal of the Mate's key, told while HQ has not answered a ticket's redeem opens no connection on that answer, while another session's close leaves it to open; breaks: a person signed out a moment ago is let back in",
  () =>
    Effect.gen(function* () {
      const toldMeanwhile = (subject: Connections.ConnectionSubject) =>
        Effect.gen(function* () {
          const answered = yield* Deferred.make<void>();
          const { connections } = yield* mate(() => Effect.as(Deferred.await(answered), OPERATES));
          const opening = yield* connections
            .admit({ ticket: "hq-ticket" }, Effect.void)
            .pipe(Effect.forkChild({ startImmediately: true }));
          yield* connections.end(subject);
          yield* Deferred.succeed(answered, undefined);
          return [
            (yield* Fiber.join(opening)).kind,
            Option.isSome(yield* connections.current("hq-ticket")),
          ];
        });
      expect(yield* toldMeanwhile({ session: "session" })).toEqual(["refused", false]);
      expect(yield* toldMeanwhile({ everyone: true })).toEqual(["refused", false]);
      expect(yield* toldMeanwhile({ session: "another" })).toEqual(["admitted", true]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (admission === undefined || ended(sessionId) || connections.has(id)) → if (ended(sessionId) || connections.has(id))
it.effect(
  "AU-REDEEM-ENTRY: A ticket HQ answers with a person and a grant but no entry and role, since Zerops left it unanswered, only extends a connection already open: presented as a first frame it opens none; breaks: a person whose role nobody read gets into a Mate",
  () =>
    Effect.gen(function* () {
      const { connections } = yield* mate(
        answers({ unread: EXTENDS, extension: EXTENDS, opener: WATCHES }),
      );
      expect(yield* connections.admit({ ticket: "unread" }, Effect.void)).toEqual({
        kind: "refused",
      });
      expect(Option.isSome(yield* connections.current("unread"))).toBe(false);
      const opened = yield* connections.admit({ ticket: "opener" }, Effect.void);
      if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
      expect(yield* connections.extend(opened.connection.connectionId, "extension")).toEqual({
        kind: "extended",
        grantSeconds: 900,
      });
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (connection !== undefined && answer.kind === "unanswered") { → if (connection === undefined && answer.kind === "unanswered") {
it.effect(
  "AU-EXTEND-UNANSWERED: An extension ticket HQ leaves unanswered is told apart from one HQ refuses, and after either the connection keeps the grant it has, so a fresh ticket still extends it; breaks: a moment of HQ's silence at an extension ends an open connection at its grant's end",
  () =>
    Effect.gen(function* () {
      const { connections } = yield* mate(
        answers({
          opener: OPERATES,
          silent: { status: 503, body: { code: "unavailable" } },
          fresh: EXTENDS,
        }),
      );
      const opened = yield* connections.admit({ ticket: "opener" }, Effect.void);
      if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
      const { connectionId } = opened.connection;
      expect(yield* connections.extend(connectionId, "silent")).toEqual({ kind: "unanswered" });
      expect(yield* connections.extend(connectionId, "made-up")).toEqual({ kind: "refused" });
      expect(yield* connections.extend(connectionId, "fresh")).toEqual({
        kind: "extended",
        grantSeconds: 900,
      });
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | return yield* requestWithMateKey(mateKey, (key) => → return yield* requestWithMateKey({ ...mateKey, invalidate: Effect.void }, (key) =>
it.effect(
  "AU-REDEEM-KEY: A redeem HQ refuses the Mate's key is asked once more under the key the Mate holds by then, as every call a Mate makes under its key; breaks: nobody opens a Mate from its key's rotation until another call reads the new key",
  () =>
    Effect.gen(function* () {
      let held = "rotated-out";
      const { asked, connections } = yield* mate(
        (_, authorization) =>
          Effect.succeed(
            authorization === `Project ${MATE_KEY}`
              ? OPERATES
              : { status: 401, body: { code: "unauthorized" } },
          ),
        {
          reader: {
            ...snapshotOnlyReader(undefined),
            read: Effect.sync(() => held),
            invalidate: Effect.sync(() => {
              held = MATE_KEY;
            }),
          },
        },
      );
      expect((yield* connections.admit({ ticket: "opener" }, Effect.void)).kind).toBe("admitted");
      expect(asked.map(({ authorization }) => authorization)).toEqual([
        "Project rotated-out",
        `Project ${MATE_KEY}`,
      ]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | askedAtMs, → askedAtMs: askedAtMs + durationMs,
it.effect(
  "AU-GRANT-ASKED: A connection's grant counts from the moment the Mate asked HQ about the ticket that opened or last extended it, never from HQ's later answer; breaks: a connection outlives the grant HQ counted from its own read at Zerops",
  () =>
    Effect.gen(function* () {
      const { connections } = yield* mate(() => Effect.as(Effect.sleep("4 seconds"), OPERATES));
      yield* connections.linked(true);
      const live = Effect.map(connections.current("opener"), Option.isSome);
      // Asked at 0 s and answered at 4 s: the grant of 900 s ends at 900 s.
      const opening = yield* connections
        .admit({ ticket: "opener" }, Effect.void)
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("4 seconds");
      const opened = yield* Fiber.join(opening);
      if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
      // Asked again at 100 s and answered at 104 s: 896 s are left of a grant that ends at 1000 s.
      yield* TestClock.adjust("96 seconds");
      const extending = yield* connections
        .extend(opened.connection.connectionId, "more")
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("4 seconds");
      expect(yield* Fiber.join(extending)).toEqual({ kind: "extended", grantSeconds: 896 });
      yield* TestClock.adjust("895 seconds");
      const before = yield* live;
      yield* TestClock.adjust("1 second");
      expect([before, yield* live]).toEqual([true, false]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/zeropsSignIns.ts | filter(([, record]) => !record.credentialCleared) → filter(() => true)
it.effect(
  "AU13: A login whose credential was logged out keeps its last signer as history, which never authorizes a turn",
  () =>
    Effect.gen(function* () {
      const store = yield* memorySignInStore();
      yield* store.save("claude-code", { by: ZeropsUserId.make("u-eva") });
      yield* store.clear("claude-code");
      expect(yield* store.load).toEqual({});
      expect(yield* store.lastSigners).toEqual({ "claude-code": "u-eva" });
    }),
);
