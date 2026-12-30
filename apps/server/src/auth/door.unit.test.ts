// @effect-diagnostics nodeBuiltinImport:off
import { expect, it } from "@effect/vitest";
import * as PlatformNodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { WS_METHODS, ZeropsUserId } from "@t3tools/contracts";
import * as NodeCrypto from "node:crypto";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import { makeHqKeyAnswer } from "../zerops/hqKeyHttp.ts";
import { registerZeropsRpc, type RegisterZeropsRpcDeps } from "../zerops/registerZeropsRpc.ts";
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
const WITHOUT_ADMISSION = { userId: "person", sessionId: "session", grantSeconds: 900 };
type StateAnswer = HqAnswer | "unreachable" | "late";
/** HQ's answer to a Mate's read of its own record, as spec/mate-link.md gives it. */
const STATE: HqAnswer = { status: 200, body: { mate: {} } };
const DOWN: HqAnswer = { status: 502, body: "<html>Bad gateway</html>" };
/** An operator whose HQ session ends `sessionSeconds` after HQ is asked. */
const signedInFor = (sessionSeconds: number): HqAnswer => ({
  status: 200,
  body: { ...(OPERATES.body as object), sessionSeconds },
});
const SIGNED_IN = signedInFor(3600);
const REFUSED: HqAnswer = { status: 409, body: { code: "conflict", reason: "ticket_refused" } };
const NOT_FOUND: HqAnswer = { status: 404, body: { code: "not_found" } };

/** An HQ's ticket key pair, signing as mate-hq's `internal/matelink/ticketsign.go` does. */
const hqSigner = () => {
  const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x ?? "", "base64url");
  const kid = NodeCrypto.createHash("sha256").update(raw).digest()[0] ?? 0;
  return {
    kid,
    keys: (refuseUnsigned = false): HqAnswer => ({
      status: 200,
      body: { keys: [{ kid, publicKey: raw.toString("base64url") }], refuseUnsigned },
    }),
    /** The ticket HQ issues for `projectId`'s Mate, expiring at `expiresSeconds`. */
    sign: (projectId: string, expiresSeconds: number, random = NodeCrypto.randomBytes(16)) => {
      const payload = Buffer.alloc(21);
      payload[0] = kid;
      payload.writeUInt32BE(expiresSeconds, 1);
      random.copy(payload, 5);
      const signature = NodeCrypto.sign(
        null,
        Buffer.concat([Buffer.from(`mate-ticket-v1|${projectId}|`), payload]),
        privateKey,
      );
      return `m1.${payload.toString("base64url")}.${signature.toString("base64url")}`;
    },
    /** The proof HQ hands `key` over with, as mate-hq's `internal/matelink/keygive.go` makes it. */
    proof: (key: string, projectId: string, expiresSeconds: number) => {
      const payload = Buffer.alloc(21, 7);
      payload[0] = kid;
      payload.writeUInt32BE(expiresSeconds, 1);
      const signature = NodeCrypto.sign(
        null,
        Buffer.concat([
          Buffer.from(`mate-key-v1|${projectId}|`),
          payload,
          NodeCrypto.createHash("sha256").update(key).digest(),
        ]),
        privateKey,
      );
      return `k1.${payload.toString("base64url")}.${signature.toString("base64url")}`;
    },
  };
};
/** A ticket in the signed form whose signature no HQ made. */
const forged = (index: number) =>
  `m1.${Buffer.alloc(21, index).toString("base64url")}.${Buffer.alloc(64, index).toString("base64url")}`;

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
  /** HQ's answer to `GET /api/mate/ticket-keys` (404 where HQ has none), and the Mate's state directory. */
  keys: { readonly answer?: () => Effect.Effect<HqAnswer>; readonly stateDir?: string } = {},
  /** HQ's answer to `GET /api/mate/state`; none where nothing answers. */
  state: () => StateAnswer = () => NOT_FOUND,
) =>
  Effect.gen(function* () {
    const stateAsked: Array<string | undefined> = [];
    const asked: Array<{ url: string; authorization: string | undefined; ticket: string }> = [];
    const keysAsked: Array<string | undefined> = [];
    const hq = HttpClient.make((request) =>
      Effect.gen(function* () {
        if (request.url === `${HQ}/api/mate/state?parts=`) {
          stateAsked.push(request.headers.authorization);
          const answered = state();
          if (answered === "unreachable")
            return yield* new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({ request }),
            });
          if (answered === "late") return yield* Effect.never;
          return HttpClientResponse.fromWeb(
            request,
            typeof answered.body === "string"
              ? new Response(answered.body, { status: answered.status })
              : Response.json(answered.body, { status: answered.status }),
          );
        }
        if (request.url === `${HQ}/api/mate/ticket-keys`) {
          keysAsked.push(request.headers.authorization);
          const { status, body } = yield* (keys.answer ?? (() => Effect.succeed(NOT_FOUND)))();
          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              status,
              headers: { "content-type": "application/json" },
            }),
          );
        }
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
          ).pipe(
            Layer.provide(
              ServerConfig.layerTest(
                process.cwd(),
                keys.stateDir ??
                  (yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped({
                    prefix: "t3-door-unit-",
                  })),
              ),
            ),
          ),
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
    return { asked, keysAsked, stateAsked, door, connections };
  });

const platform = Layer.mergeAll(NodeServices.layer, PlatformNodeCrypto.layer);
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
        // A role the entry does not hold, neither entry nor role, an entry alone, a grant of no seconds.
        { status: 200, body: { ...(OPERATES.body as object), role: "READ_ONLY" } },
        { status: 200, body: WITHOUT_ADMISSION },
        { status: 200, body: { ...WITHOUT_ADMISSION, entry: "watches" } },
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

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (connection !== undefined && (answer.kind === "unanswered" || late)) { → if (connection !== undefined && late) {
it.effect(
  "AU-EXTEND-UNANSWERED: An extension ticket HQ leaves unanswered is told apart from one HQ refuses, and after either the connection keeps the grant it has, so a fresh ticket still extends it; breaks: a moment of HQ's silence at an extension ends an open connection at its grant's end",
  () =>
    Effect.gen(function* () {
      const { connections } = yield* mate(
        answers({
          opener: OPERATES,
          silent: { status: 503, body: { code: "unavailable" } },
          fresh: OPERATES,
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

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (!connection.stayed && extensionAskedMs < deadlineMs) continue; →
it.effect(
  "AU-EXTEND-DEADLINE: A connection whose fresh ticket went to HQ before its grant ran out waits for that answer: a yes keeps it, a refusal or no answer within the redeem's bound ends it, and one asked after the grant ran out keeps nothing; breaks: a slow HQ closes an open terminal whose extension was on its way",
  () =>
    Effect.gen(function* () {
      /** Whether the connection is open 5 s past its grant's end, 15 s past, and what its extension was told. */
      const past = (late: HqAnswer | undefined, askedAt: number) =>
        Effect.gen(function* () {
          const { connections } = yield* mate((ticket) =>
            ticket === "opener"
              ? Effect.succeed(OPERATES)
              : late === undefined
                ? Effect.never
                : Effect.as(Effect.sleep("8 seconds"), late),
          );
          const live = Effect.map(connections.current("opener"), Option.isSome);
          const opened = yield* connections.admit({ ticket: "opener" }, Effect.void);
          if (opened.kind !== "admitted")
            throw new Error("the opener's ticket opened no connection");
          yield* TestClock.adjust(Duration.seconds(askedAt));
          const extending = yield* connections
            .extend(opened.connection.connectionId, "more")
            .pipe(Effect.forkChild({ startImmediately: true }));
          yield* TestClock.adjust(Duration.seconds(905 - askedAt));
          const at905 = yield* live;
          yield* TestClock.adjust("10 seconds");
          const { kind } = yield* Fiber.join(extending);
          yield* TestClock.adjust(Duration.zero);
          return [at905, yield* live, kind];
        });
      expect(yield* past(OPERATES, 899)).toEqual([true, true, "extended"]);
      expect(yield* past(REFUSED, 899)).toEqual([true, false, "refused"]);
      expect(yield* past(undefined, 899)).toEqual([true, false, "unanswered"]);
      expect(yield* past(OPERATES, 901)).toEqual([false, false, "refused"]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

/** `seconds` pass, and what HQ answers meanwhile is read: a body is read outside the test's clock. */
const pass = (seconds: number) =>
  Effect.gen(function* () {
    for (let left = seconds; left > 0; left -= 5) {
      yield* TestClock.adjust(Duration.seconds(Math.min(5, left)));
      yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
    }
  });

/** A Mate one person entered with the ticket `opener`, whose HQ says `hq.state` and answers tickets as `tickets`. */
const entered = (
  hq: { state: StateAnswer },
  tickets: Record<string, HqAnswer> = { opener: SIGNED_IN },
  holds?: { readonly reader: ZeropsMateKeyReader },
) =>
  Effect.gen(function* () {
    const { connections, door, stateAsked } = yield* mate(
      answers(tickets),
      holds,
      {},
      () => hq.state,
    );
    const closed = { times: 0 };
    const opened = yield* connections.admit(
      { ticket: "opener" },
      Effect.sync(() => {
        closed.times += 1;
      }),
    );
    if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
    return { connections, door, stateAsked, closed, connectionId: opened.connection.connectionId };
  });

// witness: apps/server/src/zerops/registerZeropsRpc.ts | while this connection remains open → while the grant lasts
it.effect(
  "AU-EXTEND-RETRY: An unanswered extension tells callers to present a fresh ticket while the connection remains open, even after grant expiry",
  () =>
    Effect.gen(function* () {
      const { connections, connectionId } = yield* entered(
        { state: DOWN },
        { opener: SIGNED_IN, before: DOWN, after: DOWN },
      );
      const extend = registerZeropsRpc({
        zeropsConnections: connections,
        connectionId,
      } as RegisterZeropsRpcDeps)[WS_METHODS.zeropsExtendGrant];
      for (const ticket of ["before", "after"]) {
        if (ticket === "after") yield* pass(901);
        const answer = yield* Effect.result(
          extend({ ticket }, undefined as never) as Effect.Effect<unknown, Error>,
        );
        expect(answer).toMatchObject({
          failure: {
            _tag: "ZeropsGrantExtensionUnansweredError",
            message: expect.stringContaining("fresh ticket while this connection remains open"),
          },
        });
      }
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (silent && canStay(connection)) { → if (false) {
it.effect(
  "AU-SILENCE-STAY: While the Mate's own asks find HQ silent, a connection stays past its grant to the end of its person's HQ session and no longer, six hours at most whatever HQ said; breaks: an outage of HQ throws out everyone who works in a Mate",
  () =>
    Effect.gen(function* () {
      const { closed, stateAsked } = yield* entered({ state: DOWN });
      yield* pass(779);
      expect(stateAsked).toEqual([]);
      yield* pass(2820);
      expect(closed.times).toBe(0);
      yield* pass(1);
      expect(closed.times).toBe(1);
      expect(new Set(stateAsked)).toEqual(new Set([`Project ${MATE_KEY}`]));

      const endless = yield* entered({ state: DOWN }, { opener: signedInFor(86_400) });
      yield* pass(21_599);
      expect(endless.closed.times).toBe(0);
      yield* pass(1);
      expect(endless.closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | ? Effect.succeed(null) → ? Effect.succeed("unreachable")
it.effect(
  "AU-SILENCE-TABLE: Only no answer of HQ's own keeps a connection past its grant: a browser that brings no ticket, any refusal or failure HQ names itself and HQ saying Zerops is silent do not, nor does a Mate with no key to ask with or an HQ that never said when the session ends; breaks: a removed person stays by bringing no ticket",
  () =>
    Effect.gen(function* () {
      /** Whether the connection is open 15 s past its grant. */
      const stays = (state: StateAnswer, opener: HqAnswer = SIGNED_IN) =>
        Effect.gen(function* () {
          const { closed } = yield* entered({ state }, { opener });
          yield* pass(915);
          return closed.times === 0;
        });
      const silent: ReadonlyArray<StateAnswer> = [
        "unreachable",
        "late",
        DOWN,
        { status: 200, body: "<html>We will be back</html>" },
        { status: 403, body: "<html>Forbidden</html>" },
      ];
      for (const state of silent) expect([state, yield* stays(state)]).toEqual([state, true]);
      const answered: ReadonlyArray<StateAnswer> = [
        STATE,
        { status: 401, body: { code: "unauthorized" } },
        { status: 404, body: { code: "not_found" } },
        { status: 429, body: { code: "rate_limited" } },
        { status: 500, body: { code: "internal" } },
        { status: 503, body: { code: "unavailable" } },
        { status: 503, body: { code: "zerops_unanswered" } },
        { status: 502, body: { code: "zerops_unexpected_answer" } },
      ];
      for (const state of answered) expect([state, yield* stays(state)]).toEqual([state, false]);
      expect(yield* stays(DOWN, OPERATES)).toBe(false);

      let key: string | undefined = MATE_KEY;
      const reader = { ...snapshotOnlyReader(undefined), read: Effect.sync(() => key) };
      const keyless = yield* entered({ state: DOWN }, { opener: SIGNED_IN }, { reader });
      key = undefined;
      yield* pass(915);
      expect(keyless.stateAsked).toEqual([]);
      expect(keyless.closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | const UNHEARD_IS_SILENCE = 2; → const UNHEARD_IS_SILENCE = 1;
it.effect(
  "AU-SILENCE-HEARD: One unanswered ask is no silence, and neither are many once HQ answered another person's ticket, also to an ask that began before that answer; breaks: an HQ that answers keeps a removed person in because one of its processes was going away",
  () =>
    Effect.gen(function* () {
      const hq: { state: StateAnswer } = { state: STATE };
      const once = yield* entered(hq);
      yield* pass(899);
      yield* TestClock.adjust("999 millis");
      hq.state = "unreachable";
      expect(yield* once.door.listen).toBe("unsure");
      yield* TestClock.adjust("1 millis");
      expect(once.closed.times).toBe(1);

      const other = {
        status: 200,
        body: { ...(SIGNED_IN.body as object), userId: "other", sessionId: "other-session" },
      };
      const hanging = yield* entered({ state: "late" }, { opener: SIGNED_IN, other });
      yield* pass(890);
      expect(yield* hanging.door.silent).toBe(true);
      const admitted = yield* hanging.connections.admit({ ticket: "other" }, Effect.void);
      expect(openedBy(admitted)).toMatchObject({ userId: "other" });
      expect(yield* hanging.door.silent).toBe(false);
      yield* pass(11);
      expect(hanging.closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (!listening && needsListening(now)) yield* listen; → if (!listening && needsListening(now)) yield* Effect.all([listen, listen]);
it.effect(
  "AU-SILENCE-SHARED: Connections nearing expiry share one outstanding probe during an outage",
  () =>
    Effect.gen(function* () {
      const { connections, stateAsked } = yield* entered(
        { state: "late" },
        { opener: SIGNED_IN, second: SIGNED_IN, third: SIGNED_IN },
      );
      for (const ticket of ["second", "third"]) {
        yield* pass(5);
        expect((yield* connections.admit({ ticket }, Effect.void)).kind).toBe("admitted");
      }
      yield* pass(770);
      expect(stateAsked).toHaveLength(1);
      yield* pass(15);
      expect(stateAsked).toEqual([`Project ${MATE_KEY}`]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | connection.returnEndMs === undefined; → true;
it.effect(
  "AU-SILENCE-RETURN: Once HQ answers again, a connection that stayed has two minutes, once, to bring a fresh ticket: one HQ admits goes on at the role HQ says now, one HQ refuses ends at once and one with none at the two minutes' end, a new silence or not; breaks: a person removed during an outage stays in the Mate after it",
  () =>
    Effect.gen(function* () {
      const hq: { state: StateAnswer } = { state: DOWN };
      const watching: HqAnswer = {
        status: 200,
        body: { ...(WATCHES.body as object), sessionSeconds: 2000 },
      };
      const quiet = yield* entered(hq);
      const removed = yield* entered(hq);
      const lowered = yield* entered(hq, { opener: SIGNED_IN, fresh: watching });
      yield* pass(1000);
      hq.state = STATE;
      yield* pass(45);
      hq.state = DOWN;
      expect(yield* removed.connections.extend(removed.connectionId, "fresh")).toEqual({
        kind: "refused",
      });
      expect(yield* lowered.connections.extend(lowered.connectionId, "fresh")).toMatchObject({
        kind: "extended",
      });
      const now = yield* lowered.connections.current("opener");
      expect(Option.map(now, ({ admission }) => admission.entry)).toEqual(Option.some("watches"));
      yield* pass(5);
      expect([quiet.closed.times, removed.closed.times]).toEqual([0, 1]);
      yield* pass(70);
      expect(quiet.closed.times).toBe(0);
      yield* pass(45);
      expect([quiet.closed.times, lowered.closed.times]).toEqual([1, 0]);
      // The next grant is an ordinary one: with HQ answering and no ticket, it ends.
      hq.state = STATE;
      yield* pass(900);
      expect(lowered.closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (connection !== undefined) connection.mayStay = false; →
it.effect(
  "AU-SILENCE-REFUSED: A connection whose fresh ticket HQ refused keeps the grant it has and no silence lengthens it; breaks: a person HQ refused stays for hours because HQ went away a moment later",
  () =>
    Effect.gen(function* () {
      const { connections, connectionId, closed } = yield* entered({ state: DOWN });
      yield* pass(400);
      expect(yield* connections.extend(connectionId, "used")).toEqual({ kind: "refused" });
      yield* pass(499);
      expect(closed.times).toBe(0);
      yield* pass(1);
      expect(closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | for (const connection of connections.values()) connection.mayStay = false; →
it.effect(
  "AU-SILENCE-HANDOVER: A link HQ welcomes under a new admission of the Mate's key ends every connection that stayed and lets none opened before outstay its grant, while one under the same admission is HQ's answer only; breaks: the people of a Mate's former owner keep the time an outage gave them",
  () =>
    Effect.gen(function* () {
      const relinked = yield* entered({ state: DOWN });
      const handed = yield* entered({ state: DOWN });
      for (const { connections } of [relinked, handed]) yield* connections.welcomed("first");
      yield* pass(1000);
      yield* relinked.connections.welcomed("first");
      yield* handed.connections.welcomed("second");
      yield* pass(5);
      expect([relinked.closed.times, handed.closed.times]).toEqual([0, 1]);
      yield* pass(115);
      expect(relinked.closed.times).toBe(1);

      const young = yield* entered({ state: DOWN });
      yield* young.connections.welcomed("first");
      yield* pass(300);
      yield* young.connections.welcomed("second");
      yield* pass(599);
      expect(young.closed.times).toBe(0);
      yield* pass(1);
      expect(young.closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | lookAt(sessionEndMs); →
it.effect(
  "AU-SESSION-END: The end of a person's HQ session ends their connection within its grant, past it and while a fresh ticket waits on HQ; breaks: a person whose sign-in ended works on in a Mate",
  () =>
    Effect.gen(function* () {
      const { connections } = yield* mate(
        (ticket) =>
          ticket === "hangs"
            ? Effect.never
            : Effect.succeed(signedInFor(ticket === "soon" ? 60 : ticket === "long" ? 3600 : 902)),
        undefined,
        {},
        () => "late",
      );
      const open = (ticket: string) => Effect.map(connections.current(ticket), Option.isSome);
      yield* connections.admit({ ticket: "long" }, Effect.void);
      yield* connections.admit({ ticket: "a" }, Effect.void);
      yield* connections.admit({ ticket: "soon" }, Effect.void);
      const b = yield* connections.admit({ ticket: "b" }, Effect.void);
      if (b.kind !== "admitted") throw new Error("the ticket opened no connection");
      yield* pass(60);
      expect(yield* open("soon")).toBe(false);
      yield* pass(839);
      yield* connections
        .extend(b.connection.connectionId, "hangs")
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* pass(2);
      expect([yield* open("a"), yield* open("b")]).toEqual([true, true]);
      yield* pass(1);
      expect([yield* open("a"), yield* open("b"), yield* open("long")]).toEqual([
        false,
        false,
        true,
      ]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | Effect.map(Clock.monotonicTimeNanos, (nanos) => → Effect.map(Clock.currentTimeNanos, (nanos) =>
it.effect(
  "AU-GRANT-CLOCK: A grant runs out after its seconds also where the container's clock is set back meanwhile; breaks: a corrected clock lengthens everyone's access to a Mate",
  () =>
    Effect.gen(function* () {
      const { closed, connections } = yield* entered({ state: STATE });
      yield* pass(890);
      yield* TestClock.setTime(0);
      yield* pass(15);
      yield* connections.welcomed("first");
      yield* pass(1);
      expect(closed.times).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | return redeemed(ask, (answer) => → return redeemed(tickets.redeem(ticket), (answer) =>
it.effect(
  "AU-EXTEND-BOUND: An extension waits ten seconds in all, reading HQ's new ticket key included, so a connection never stands longer past its grant; breaks: a slow HQ after a key change keeps a closed grant's terminal open for twice the bound",
  () =>
    Effect.gen(function* () {
      const old = hqSigner();
      let rotated = hqSigner();
      while (rotated.kid === old.kid) rotated = hqSigner();
      let current = old;
      const opener = old.sign("project", 900);
      const { door, connections } = yield* mate(
        (ticket) =>
          ticket === opener
            ? Effect.succeed(OPERATES)
            : Effect.as(Effect.sleep("9 seconds"), REFUSED),
        { key: MATE_KEY },
        {
          answer: () =>
            Effect.suspend(() =>
              current === old
                ? Effect.succeed(old.keys())
                : Effect.as(Effect.sleep("9 seconds"), rotated.keys()),
            ),
        },
      );
      yield* Fiber.join(yield* door.refreshKeys);
      yield* TestClock.adjust(Duration.zero);
      const opened = yield* connections.admit({ ticket: opener }, Effect.void);
      if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
      current = rotated;
      yield* TestClock.adjust("899 seconds");
      const extending = yield* connections
        .extend(opened.connection.connectionId, rotated.sign("project", 900))
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("11 seconds");
      yield* TestClock.adjust(Duration.zero);
      expect(Option.isSome(yield* connections.current(opener))).toBe(false);
      expect((yield* Fiber.join(extending)).kind).toBe("unanswered");
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts |       const first = ticketVerdict(ticket, { projectId, held }); →       const first = ticketVerdict(ticket, { projectId, held: NO_TICKET_KEYS });
it.effect(
  "AU-TICKET-SIGNED: A Mate holding HQ's ticket key refuses unasked every ticket HQ did not sign for it (made up, altered, another Mate's, another HQ's), so 64 strangers' first frames before a silent HQ hold no redeem slot and HQ's own ticket still opens; breaks: anonymous first frames with forged tickets lock everyone out of a Mate (Jan's re-audit L-2)",
  () =>
    Effect.gen(function* () {
      const hq = hqSigner();
      const honest = hq.sign("project", 900);
      const { asked, door, connections } = yield* mate(
        (ticket) => (ticket === honest ? Effect.succeed(OPERATES) : Effect.never),
        { key: MATE_KEY },
        { answer: () => Effect.succeed(hq.keys()) },
      );
      yield* Fiber.join(yield* door.refreshKeys);
      const strangers = [
        ...Array.from({ length: 64 }, (_, index) => forged(index)),
        // A changed signature byte: the last characters carry base64's padding bits, so changing
        // them can leave the bytes, and the signature, as they were.
        `${honest.slice(0, -10)}${honest.at(-10) === "A" ? "B" : "A"}${honest.slice(-9)}`,
        hq.sign("another-project", 900),
        hqSigner().sign("project", 900),
      ];
      const frames = yield* Effect.forEach(strangers, (ticket) =>
        door.redeem(ticket).pipe(Effect.forkChild({ startImmediately: true })),
      );
      const opened = yield* connections.admit({ ticket: honest }, Effect.void);
      expect(asked.map(({ ticket }) => ticket)).toEqual([honest]);
      for (const frame of frames) expect(yield* Fiber.join(frame)).toEqual({ kind: "refused" });
      expect(openedBy(opened)).toEqual({
        userId: "person",
        sessionId: "session",
        admission: { entry: "operates", role: "BASIC_USER" },
      });
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts |     if (unknownKeyRead !== undefined) return Fiber.join(unknownKeyRead); →     if (false) return Fiber.join(unknownKeyRead);
it.effect(
  "AU-TICKET-KID: A ticket signed with a key the Mate does not hold yet reads HQ's keys once and is asked about under the new key; every other unknown key until the next welcome reads nothing and is refused unasked, and the welcome allows one read again; breaks: a ticket signed right after HQ rotates its key is refused, or strangers' made-up key ids make the Mate read HQ's keys on every frame",
  () =>
    Effect.gen(function* () {
      const old = hqSigner();
      let rotated = hqSigner();
      while (rotated.kid === old.kid) rotated = hqSigner();
      let current = old;
      const { asked, keysAsked, door } = yield* mate(
        answers({}),
        { key: MATE_KEY },
        { answer: () => Effect.succeed(current.keys()) },
      );
      yield* Fiber.join(yield* door.refreshKeys);
      const read = keysAsked.length;
      current = rotated;
      const fresh = rotated.sign("project", 900);
      expect(yield* door.redeem(fresh)).toEqual({ kind: "refused" });
      expect(asked.map(({ ticket }) => ticket)).toEqual([fresh]);
      expect(keysAsked.length).toBe(read + 1);
      const strangers = Array.from({ length: 256 }, (_, index) => forged(index)).filter(
        (ticket) => Buffer.from(ticket.split(".")[1] ?? "", "base64url")[0] !== rotated.kid,
      );
      yield* Effect.forEach(strangers, (ticket) => door.redeem(ticket), { concurrency: 64 });
      expect(yield* door.redeem(old.sign("project", 900))).toEqual({ kind: "refused" });
      expect(asked.length).toBe(1);
      expect(keysAsked.length).toBe(read + 1);
      yield* Fiber.join(yield* door.refreshKeys);
      const welcomed = keysAsked.length;
      expect(yield* door.redeem(strangers[0]!)).toEqual({ kind: "refused" });
      expect(yield* door.redeem(strangers[1]!)).toEqual({ kind: "refused" });
      expect(keysAsked.length).toBe(welcomed + 1);
      expect(asked.length).toBe(1);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ticketSignature.ts |   if (!ticket.startsWith("m1.")) return input.held.refuseUnsigned ? "refuse" : "ask"; →   if (!ticket.startsWith("m1.")) return "refuse";
it.effect(
  "AU-TICKET-CLOCK: A ticket HQ signed is asked about whatever the Mate's clock says of its expiry (HQ judges it), and an unsigned one is asked about until HQ says it issues none; breaks: a Mate whose clock runs ahead refuses every person's sign-in",
  () =>
    Effect.gen(function* () {
      const hq = hqSigner();
      let refuseUnsigned = false;
      const { asked, door } = yield* mate(
        answers({}),
        { key: MATE_KEY },
        { answer: () => Effect.succeed(hq.keys(refuseUnsigned)) },
      );
      yield* Fiber.join(yield* door.refreshKeys);
      const expiring = hq.sign("project", 60);
      yield* TestClock.adjust("10 days");
      expect(yield* door.redeem(expiring)).toEqual({ kind: "refused" });
      expect(yield* door.redeem("an-unsigned-ticket-of-an-older-hq")).toEqual({ kind: "refused" });
      expect(asked.map(({ ticket }) => ticket)).toEqual([
        expiring,
        "an-unsigned-ticket-of-an-older-hq",
      ]);
      refuseUnsigned = true;
      yield* Fiber.join(yield* door.refreshKeys);
      expect(yield* door.redeem("an-unsigned-ticket-of-an-older-hq")).toEqual({ kind: "refused" });
      expect(asked.length).toBe(2);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | yield* fileSystem.writeFileString(written, text); → yield* fileSystem.writeFileString(written, "{}");
it.effect(
  "AU-TICKET-KEYS: HQ's ticket keys are read at the start and at each welcome of the link, kept on disk across a restart while HQ cannot answer, and an HQ that names none (404) leaves every ticket asked about as before; breaks: a restart during HQ's outage opens the Mate to forged first frames again, or an HQ with no keys locks everyone out",
  () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const stateDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-door-keys-" });
      const hq = hqSigner();
      const first = yield* mate(
        answers({}),
        { key: MATE_KEY },
        {
          answer: () => Effect.succeed(hq.keys()),
          stateDir,
        },
      );
      yield* Fiber.join(yield* first.door.refreshKeys);
      expect(first.keysAsked).toEqual([`Project ${MATE_KEY}`, `Project ${MATE_KEY}`]);
      yield* Fiber.join(yield* first.door.refreshKeys);
      yield* Fiber.join(yield* first.door.refreshKeys);
      expect(first.keysAsked.length).toBe(4);
      const restarted = yield* mate(
        answers({}),
        { key: MATE_KEY },
        {
          answer: () => Effect.succeed({ status: 503, body: { code: "unavailable" } }),
          stateDir,
        },
      );
      yield* Fiber.join(yield* restarted.door.refreshKeys);
      expect(yield* restarted.door.redeem(forged(1))).toEqual({ kind: "refused" });
      expect(restarted.asked).toEqual([]);
      const older = yield* mate(answers({}), { key: MATE_KEY }, { stateDir });
      yield* Fiber.join(yield* older.door.refreshKeys);
      expect(yield* older.door.redeem(forged(1))).toEqual({ kind: "refused" });
      expect(older.asked.map(({ ticket }) => ticket)).toEqual([forged(1)]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsConnections.ts | if (extending.has(connectionId)) { → if (false) {
it.effect(
  "AU-EXTEND-ONE: An open connection's extension waits on HQ one at a time, so 64 frames of one socket before a silent HQ ask it once, and an id no connection holds asks it never; breaks: one admitted socket, or a stranger, floods HQ through a Mate with extension tickets",
  () =>
    Effect.gen(function* () {
      const { asked, connections } = yield* mate((ticket) =>
        ticket === "opener" ? Effect.succeed(OPERATES) : Effect.never,
      );
      const opened = yield* connections.admit({ ticket: "opener" }, Effect.void);
      if (opened.kind !== "admitted") throw new Error("the opener's ticket opened no connection");
      const { connectionId } = opened.connection;
      const first = yield* connections
        .extend(connectionId, "extension-0")
        .pipe(Effect.forkChild({ startImmediately: true }));
      const more = yield* Effect.forEach(
        Array.from({ length: 63 }, (_, index) => `extension-${index + 1}`),
        (ticket) =>
          connections
            .extend(connectionId, ticket)
            .pipe(Effect.forkChild({ startImmediately: true })),
      );
      const stranger = yield* connections
        .extend("no-such-connection", "extension-x")
        .pipe(Effect.forkChild({ startImmediately: true }));
      expect(asked.map(({ ticket }) => ticket)).toEqual(["opener", "extension-0"]);
      for (const fiber of more) expect(yield* Fiber.join(fiber)).toEqual({ kind: "unanswered" });
      expect(yield* Fiber.join(stranger)).toEqual({ kind: "refused" });
      yield* Fiber.interrupt(first);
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

// witness: apps/server/src/zerops/hqKeyHttp.ts | if (!(yield* door.value.proofHolds(handOver.value))) { → if (false) {
it.effect(
  "AU-KEY-HANDED: A Mate without a key takes the one HQ hands it with a proof for that key, that Mate and now (204), refuses every other proof alike whether or not it holds a key (401), and answers 409 only to HQ's own; breaks: a stranger gives a Mate a key of theirs, or learns which Mates have none",
  () =>
    Effect.gen(function* () {
      const hq = hqSigner();
      const stranger = hqSigner();
      const reader = (initial: string | undefined) => {
        let key = initial;
        return {
          ...snapshotOnlyReader(undefined),
          read: Effect.sync(() => key),
          take: (handed: string) =>
            Effect.sync(() => {
              if (key !== undefined) return false;
              key = handed;
              return true;
            }),
        };
      };
      const mateWith = (key: string | undefined) =>
        Effect.gen(function* () {
          const mateKey = reader(key);
          const made = yield* mate(
            answers({}),
            { reader: mateKey },
            { answer: () => Effect.succeed(hq.keys()) },
          );
          const answer = makeHqKeyAnswer();
          const post = (body: string) =>
            answer.pipe(
              Effect.provideService(ZeropsMateKey, mateKey),
              Effect.provideService(Tickets.ZeropsTicketDoor, made.door),
              Effect.provideService(
                HttpServerRequest.HttpServerRequest,
                HttpServerRequest.fromWeb(
                  new Request("http://mate.example/hq-key", { method: "POST", body }),
                ),
              ),
              Effect.map(({ status }) => status),
            );
          const give = (handed: string, proof: string) =>
            post(JSON.stringify({ key: handed, proof }));
          return { ...made, mateKey, post, give };
        });
      yield* TestClock.setTime(1_000_000);
      const fresh = yield* mateWith(undefined);
      const holding = yield* mateWith("own-key");
      const refused = [
        ["k", stranger.proof("k", "project", 1_030)],
        ["k", hq.proof("k", "another-project", 1_030)],
        ["k", hq.proof("other-key", "project", 1_030)],
        ["k", hq.proof("k", "project", 1_000)],
        ["k", hq.sign("project", 1_030)],
        ["k", hq.sign("project", 1_030).replace("m1.", "k1.")],
        ["k", "made-up"],
      ] as const;
      for (const [key, proof] of refused) {
        expect(yield* fresh.give(key, proof)).toBe(401);
        expect(yield* holding.give(key, proof)).toBe(401);
      }
      for (const body of ["", "{}", "[]", JSON.stringify({ key: "", proof: "x" })])
        expect(yield* fresh.post(body)).toBe(400);
      expect(yield* fresh.post(JSON.stringify({ key: "k".repeat(5_000), proof: "x" }))).toBe(400);
      expect(yield* fresh.mateKey.read).toBeUndefined();

      const proof = hq.proof("birth-key", "project", 1_030);
      expect(yield* holding.give("birth-key", proof)).toBe(409);
      expect(yield* fresh.give("birth-key", proof)).toBe(204);
      expect(yield* fresh.mateKey.read).toBe("birth-key");
      expect(yield* fresh.give("birth-key", proof)).toBe(409);
      expect(yield* fresh.give("second", hq.proof("second", "project", 1_030))).toBe(409);
      expect(yield* fresh.mateKey.read).toBe("birth-key");
    }).pipe(Effect.scoped, Effect.provide(platform)),
);

// witness: apps/server/src/zerops/ZeropsTicketDoor.ts | lastRead !== undefined && now - lastRead.atMs < PROOF_KEYS_READ_EVERY_MS → lastRead === undefined
it.effect(
  "AU-KEY-KEYS: A Mate without a key asks HQ's public keys with none, and a proof naming a key it does not hold reads them again at most once in 5 s; breaks: a new Mate refuses HQ's hand-over because it could not ask for HQ's keys, or strangers' proofs make it flood HQ",
  () =>
    Effect.gen(function* () {
      const hq = hqSigner();
      let answer: HqAnswer = { status: 503, body: {} };
      const { door, keysAsked } = yield* mate(
        answers({}),
        { key: undefined },
        { answer: () => Effect.sync(() => answer) },
      );
      const handOver = { key: "k", proof: hq.proof("k", "project", 4_000_000) };
      expect(yield* door.proofHolds(handOver)).toBe(false);
      expect(yield* door.proofHolds(handOver)).toBe(false);
      expect(keysAsked).toEqual([undefined]);
      answer = hq.keys();
      yield* TestClock.adjust("5 seconds");
      expect(yield* door.proofHolds(handOver)).toBe(true);
      expect(keysAsked).toEqual([undefined, undefined]);
    }).pipe(Effect.scoped, Effect.provide(platform)),
);
