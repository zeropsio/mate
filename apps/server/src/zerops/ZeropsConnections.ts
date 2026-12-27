/**
 * Live sockets are the sessions. A socket's first frame presents a ticket, which the Mate redeems
 * at HQ (`ZeropsTicketDoor`): HQ's answer admits the person to operate or watch, and a connection
 * keeps its admission until a later ticket names another. HQ ends a person's connections when
 * their standing changes, by closing their sessions (`close-session`), and HQ closing the link
 * for a refused Mate key ends everyone's. Either, told while a redeem waits on HQ, holds for its answer too:
 * the connection that answer would open is never opened.
 *
 * A connection lives only as long as its grant: until `grantSeconds` after the Mate asked HQ
 * about the ticket that opened or last extended it, then it ends (4401) unless a fresh ticket came
 * first, so HQ re-reads the person's role at Zerops at least once per grant. One whose fresh ticket
 * is out at HQ when its grant runs out waits for that one answer (bounded by the redeem). While the Mate's link
 * to HQ is down nothing ends for its grant; when the link returns, a grant that ran out meanwhile
 * or runs out within a minute gets that minute to be extended.
 */
import type { ZeropsUserId } from "@t3tools/contracts";
import type { MateTicketRole } from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import {
  presentedTicket,
  REDEEM_WAIT,
  type RedeemedTicket,
  type TicketAdmission,
  ZeropsTicketDoor,
} from "./ZeropsTicketDoor.ts";

export interface ConnectionIdentity {
  readonly ticket: string;
  readonly connectionId: string;
  readonly userId: ZeropsUserId;
  readonly sessionId: string;
  readonly admission: TicketAdmission;
  /**
   * Completes once a later ticket gives the connection an admission that `admits` refuses, at
   * once if its admission already does: what ends a stream its new admission no longer opens.
   */
  readonly admissionLost: (admits: (admission: TicketAdmission) => boolean) => Effect.Effect<void>;
}

interface ConnectionInput {
  readonly connectionId: string;
  readonly id: string;
  readonly userId: ZeropsUserId;
  readonly sessionId: string;
  /** What the last ticket that named an admission gave it: what authorization reads. */
  admission: TicketAdmission;
  /** Completed, and replaced, each time a ticket replaces `admission`. */
  admissionMoved: Deferred.Deferred<void>;
  /** This connection's own `ConnectionIdentity.admissionLost`, the same on every read of it. */
  readonly admissionLost: ConnectionIdentity["admissionLost"];
  /** When its grant runs out: when the Mate asked HQ about its opening or last extending ticket, plus that grant. */
  deadlineMs: number;
  readonly close: Effect.Effect<void>;
}
/**
 * Waits until the connection's admission is one `admits` refuses. The admission and the signal of
 * its next move are read in one step, so a move between them cannot be missed.
 */
const admissionLost = (
  connection: ConnectionInput,
  admits: (admission: TicketAdmission) => boolean,
): Effect.Effect<void> =>
  Effect.suspend(() =>
    admits(connection.admission)
      ? Effect.andThen(Deferred.await(connection.admissionMoved), admissionLost(connection, admits))
      : Effect.void,
  );
/** Whose connections end: one HQ session's, or everyone's where the key was refused. */
export type ConnectionSubject = { readonly session: string } | { readonly everyone: true };
/**
 * What a socket's first frame got: a connection, a refusal (no ticket's form, HQ's refusal, a
 * ticket that only extends, a session closed or a key refused meanwhile), or nothing HQ answered.
 */
export type Admitted =
  | { readonly kind: "admitted"; readonly connection: ConnectionIdentity }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered" };
/**
 * What a fresh ticket presented on an open connection got: the whole seconds its grant now has
 * left, a refusal, or nothing HQ answered.
 */
export type Extended =
  | { readonly kind: "extended"; readonly grantSeconds: number }
  | { readonly kind: "refused" }
  | { readonly kind: "unanswered" };
export interface ConnectionCounts {
  readonly roles: ReadonlyArray<MateTicketRole>;
  readonly refused: ReadonlyArray<{
    readonly code: "ticket_refused" | "extension_refused";
    readonly count: number;
    readonly lastAtMs: number;
  }>;
}
/** How long a grant that ran out, or runs out soon, still holds once the link to HQ returns. */
const RELINK_GRACE_MS = 60_000;

export class ZeropsConnections extends Context.Service<
  ZeropsConnections,
  {
    /**
     * Opens a connection for the socket whose first frame presents a ticket HQ answers with an
     * admission, for the life of the caller's scope and at most until the grant counted from
     * when the Mate asked HQ. A frame that is not a ticket asks HQ nothing.
     */
    readonly admit: (
      firstFrame: unknown,
      close: Effect.Effect<void>,
    ) => Effect.Effect<Admitted, never, Scope.Scope>;
    /** The open connection `id` and the admission it holds now. */
    readonly current: (id: string) => Effect.Effect<Option.Option<ConnectionIdentity>>;
    /**
     * Presents a fresh ticket on the open connection `connectionId`: the whole seconds it may now
     * stay open, or none. Granted only when HQ answers the ticket for the connection's own person
     * and HQ session and at least a second of its grant is left: the connection's deadline becomes
     * `grantSeconds` after the Mate asked HQ, and the answer counts from now to it. The same
     * session, not only the same person: a session's end closes its connections, and another's
     * ticket would outlive it. An answer that names an admission sets the connection's admission;
     * one without leaves it as it is. A ticket HQ refuses or leaves unanswered changes nothing:
     * the connection keeps the grant it has.
     */
    readonly extend: (connectionId: string, ticket: string) => Effect.Effect<Extended>;
    /** Open roles and refusals, read under the registry's lock, and when either changes. */
    readonly counts: Effect.Effect<ConnectionCounts>;
    readonly changes: Stream.Stream<void>;
    /**
     * Whether the Mate's link to HQ is up (`ZeropsHqLink`'s state), down until first told. A
     * connection ends at its deadline only while it is up and no fresh ticket of it is out at HQ; when it comes back up, every deadline
     * that passed or passes within a minute moves to a minute from then, never earlier.
     */
    readonly linked: (up: boolean) => Effect.Effect<void>;
    /**
     * The only way a connection ends for a reason of authority: one session's, or everyone's
     * where the key was refused. It holds for every redeem HQ has not answered yet too.
     *
     * GAP-RIGHTS-4: a connection never sees its person's token revoked; it ends at sign-out, HQ
     * closing its session or a refusal of the Mate's key; see
     * docs/architecture/identity-and-access.md#gap-rights (mate-hq).
     */
    readonly end: (subject: ConnectionSubject) => Effect.Effect<void>;
  }
>()("t3/zerops/ZeropsConnections") {}

export const make = Effect.gen(function* () {
  const crypto = yield* SecureRandom.SecureRandom;
  const tickets = yield* ZeropsTicketDoor;
  const lock = yield* Semaphore.make(1);
  const connections = new Map<string, ConnectionInput>();
  const refusals = new Map<
    ConnectionCounts["refused"][number]["code"],
    { count: number; lastAtMs: number }
  >();
  const changed = yield* PubSub.unbounded<void>();
  const countRefusal = Effect.fnUntraced(function* (
    code: ConnectionCounts["refused"][number]["code"],
    lastAtMs: number,
  ) {
    refusals.set(code, { count: (refusals.get(code)?.count ?? 0) + 1, lastAtMs });
    yield* PubSub.publish(changed, undefined);
  });
  const refuseAdmission = Effect.gen(function* () {
    yield* countRefusal("ticket_refused", yield* Clock.currentTimeMillis);
    return { kind: "refused" } as const;
  });
  /** Each redeem HQ has not answered yet, with the ends told since it was asked. */
  const redeeming = new Set<{ everyone: boolean; readonly sessions: Set<string> }>();
  /**
   * Asks HQ about a ticket (`ask`) and decides on its answer under the lock, with whether the answer's
   * session ended since the ask. Only the wait on HQ can be interrupted: what the answer opens is
   * registered whole or not at all.
   */
  const redeemed = <A, R>(
    ask: Effect.Effect<RedeemedTicket>,
    decide: (
      answer: RedeemedTicket,
      ended: (sessionId: string) => boolean,
    ) => Effect.Effect<A, never, R>,
  ) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.suspend(() => {
        const waiting = { everyone: false, sessions: new Set<string>() };
        redeeming.add(waiting);
        return restore(ask).pipe(
          Effect.flatMap((answer) =>
            decide(answer, (sessionId) => waiting.everyone || waiting.sessions.has(sessionId)).pipe(
              lock.withPermits(1),
            ),
          ),
          Effect.ensuring(Effect.sync(() => redeeming.delete(waiting))),
        );
      }),
    );
  /** Asks HQ about a registered connection's fresh ticket, and extends it on HQ's answer. */
  const extendAsked = (connectionId: string, ticket: string) => {
    // One bound over the whole ask: a ticket under a key the Mate lacks reads HQ's keys first.
    const ask = tickets.redeem(ticket).pipe(
      Effect.timeoutOrElse({
        duration: REDEEM_WAIT,
        orElse: () => Effect.succeed<RedeemedTicket>({ kind: "unanswered" }),
      }),
    );
    return redeemed(ask, (answer) =>
      Effect.gen(function* () {
        // A session closed or a key refused while HQ was asked removed the connection itself.
        const connection = Array.from(connections.values()).find(
          (input) => input.connectionId === connectionId,
        );
        const now = yield* Clock.currentTimeMillis;
        const deadlineMs =
          answer.kind === "admitted" ? answer.askedAtMs + answer.grantSeconds * 1000 : undefined;
        // Whole seconds from now to the new deadline: what the browser schedules its next by.
        const secondsLeft = deadlineMs === undefined ? 0 : Math.floor((deadlineMs - now) / 1000);
        const refused =
          connection === undefined
            ? "connection not registered"
            : answer.kind === "unanswered"
              ? "HQ did not answer"
              : answer.kind === "refused"
                ? "ticket refused by HQ"
                : answer.userId !== connection.userId
                  ? "ticket of another person"
                  : answer.sessionId !== connection.sessionId
                    ? "ticket of another HQ session"
                    : undefined;
        // A yes that arrives after its own grant refuses nobody: a fresh ticket is asked again.
        const late = refused === undefined && answer.kind === "admitted" && secondsLeft < 1;
        if (
          refused !== undefined ||
          late ||
          connection === undefined ||
          answer.kind !== "admitted" ||
          deadlineMs === undefined
        ) {
          // HQ's silence decides nothing and is no refusal: a fresh ticket may still extend.
          if (connection !== undefined && (answer.kind === "unanswered" || late)) {
            yield* Effect.logInfo("connection extension unanswered", { connectionId });
            return { kind: "unanswered" } as const;
          }
          yield* countRefusal("extension_refused", now);
          yield* Effect.logInfo("connection extension refused", { connectionId, refused });
          return { kind: "refused" } as const;
        }
        connection.deadlineMs = deadlineMs;
        if (answer.admission !== undefined) {
          const moved = connection.admissionMoved;
          connection.admission = answer.admission;
          connection.admissionMoved = Deferred.makeUnsafe<void>();
          yield* Deferred.succeed(moved, undefined);
          yield* PubSub.publish(changed, undefined);
        }
        yield* rearm;
        yield* Effect.logInfo("connection extended", {
          connectionId,
          grantSeconds: answer.grantSeconds,
          ...connection.admission,
        });
        return { kind: "extended", grantSeconds: secondsLeft } as const;
      }),
    );
  };
  /** The connections whose extension waits on HQ, one at a time each, with when it was asked. */
  const extending = new Map<string, number>();
  /** The HQ link's state as last told; down until the link first says otherwise. */
  let linkUp = false;
  /** Wakes the deadline fiber to re-read the deadlines and the link; one wake covers many. */
  const wake = yield* Queue.dropping<void>(1);
  const rearm = Queue.offer(wake, undefined);
  const identityOf = (connection: ConnectionInput): ConnectionIdentity => ({
    ticket: connection.id,
    connectionId: connection.connectionId,
    userId: connection.userId,
    sessionId: connection.sessionId,
    admission: connection.admission,
    admissionLost: connection.admissionLost,
  });
  const current = (id: string) =>
    Effect.sync(() => {
      const connection = connections.get(id);
      return connection === undefined
        ? Option.none<ConnectionIdentity>()
        : Option.some(identityOf(connection));
    });
  const remove = Effect.fn("ZeropsConnections.remove")(function* (id: string) {
    const connection = connections.get(id);
    if (connections.delete(id)) yield* PubSub.publish(changed, undefined);
    if (connection !== undefined) yield* connection.close;
  });
  const removeWhere = Effect.fn("ZeropsConnections.removeWhere")(function* (
    matches: (connection: ConnectionInput) => boolean,
  ) {
    for (const [id, connection] of connections) if (matches(connection)) yield* remove(id);
  });
  const endSession = Effect.fn("ZeropsConnections.endSession")(function* (session: string) {
    for (const waiting of redeeming) waiting.sessions.add(session);
    yield* removeWhere((connection) => connection.sessionId === session);
  });
  const endEveryone = Effect.gen(function* () {
    for (const waiting of redeeming) waiting.everyone = true;
    yield* removeWhere(() => true);
  });
  /**
   * Under the lock: ends every connection whose deadline is due while the link is up, and gives
   * the earliest deadline left then, none while the link is down or nothing is left.
   */
  const endDue = Effect.gen(function* () {
    if (!linkUp) return undefined;
    const now = yield* Clock.currentTimeMillis;
    let earliest: number | undefined;
    for (const [id, connection] of connections) {
      // Its fresh ticket went to HQ in time: that answer decides, and its end wakes this fiber
      // again. One presented after the deadline holds nothing, so no flood of them keeps a socket.
      const extensionAskedMs = extending.get(connection.connectionId) ?? Infinity;
      if (connection.deadlineMs <= now && extensionAskedMs < connection.deadlineMs) continue;
      if (connection.deadlineMs <= now) {
        yield* Effect.logInfo("connection grant ended", {
          connectionId: connection.connectionId,
        });
        yield* remove(id);
      } else if (earliest === undefined || connection.deadlineMs < earliest)
        earliest = connection.deadlineMs;
    }
    return earliest;
  });
  // One fiber for the layer's life sleeps until the earliest deadline, or until a deadline is set or
  // the link changes, then ends what is due; an extension that took the lock first keeps its own.
  yield* Effect.forkScoped(
    Effect.forever(
      Effect.gen(function* () {
        const earliest = yield* lock.withPermits(1)(endDue);
        const now = yield* Clock.currentTimeMillis;
        yield* Effect.raceFirst(
          earliest === undefined ? Effect.never : Effect.sleep(Duration.millis(earliest - now)),
          Queue.take(wake),
        );
      }),
    ),
  );
  return ZeropsConnections.of({
    admit: (firstFrame, close) =>
      Option.match(presentedTicket(firstFrame), {
        onNone: () => lock.withPermits(1)(refuseAdmission),
        onSome: (id) =>
          redeemed(tickets.redeem(id), (answer, ended) =>
            Effect.gen(function* () {
              if (answer.kind === "unanswered") return { kind: "unanswered" } as const;
              if (answer.kind === "refused") return yield* refuseAdmission;
              const { admission, userId, sessionId } = answer;
              // A ticket without an admission only extends; a session closed or a key refused
              // while HQ was asked ended this admission before it opened anything.
              if (admission === undefined || ended(sessionId) || connections.has(id))
                return yield* refuseAdmission;
              const connectionId = yield* crypto.uuidV4().pipe(Effect.orDie);
              const connection: ConnectionInput = {
                connectionId,
                id,
                userId,
                sessionId,
                admission,
                admissionMoved: Deferred.makeUnsafe<void>(),
                admissionLost: (admits) => admissionLost(connection, admits),
                deadlineMs: answer.askedAtMs + answer.grantSeconds * 1000,
                close,
              };
              connections.set(id, connection);
              // The socket's own end: it leaves the registry with the scope that opened it.
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  if (connections.get(id) === connection && connections.delete(id))
                    PubSub.publishUnsafe(changed, undefined);
                }),
              );
              yield* PubSub.publish(changed, undefined);
              yield* rearm;
              yield* Effect.logInfo("connection admitted", { connectionId, ...admission });
              return { kind: "admitted", connection: identityOf(connection) } as const;
            }),
          ),
      }),
    current,
    extend: (connectionId, ticket) =>
      Effect.flatMap(Clock.currentTimeMillis, (askedMs): Effect.Effect<Extended> => {
        // Only a registered connection's ticket is asked about, and only one at a time: a
        // stranger's frames, or one socket's flood of them, cost HQ nothing (Jan's re-audit L-2).
        if (!Array.from(connections.values()).some((input) => input.connectionId === connectionId))
          return Effect.gen(function* () {
            yield* countRefusal("extension_refused", yield* Clock.currentTimeMillis);
            yield* Effect.logInfo("connection extension refused", {
              connectionId,
              refused: "connection not registered",
            });
            return { kind: "refused" } as const;
          });
        if (extending.has(connectionId)) {
          return Effect.as(
            Effect.logInfo("connection extension unanswered: another waits on HQ", {
              connectionId,
            }),
            { kind: "unanswered" } as const,
          );
        }
        extending.set(connectionId, askedMs);
        return extendAsked(connectionId, ticket).pipe(
          Effect.ensuring(
            Effect.suspend(() => {
              extending.delete(connectionId);
              return rearm;
            }),
          ),
        );
      }),
    counts: lock.withPermits(1)(
      Effect.sync(() => ({
        roles: Array.from(connections.values()).flatMap(({ admission }) =>
          admission.entry === "operates" ? [admission.role] : [],
        ),
        refused: Array.from(refusals, ([code, value]) => ({ code, ...value })),
      })),
    ),
    changes: Stream.fromPubSub(changed),
    linked: (up) =>
      Effect.gen(function* () {
        // Each welcome may bring HQ's new ticket keys: read beside the link, never waiting on HQ.
        if (up) yield* tickets.refreshKeys;
        if (up === linkUp) return;
        if (up) {
          const graceEndMs = (yield* Clock.currentTimeMillis) + RELINK_GRACE_MS;
          for (const connection of connections.values())
            if (connection.deadlineMs < graceEndMs) connection.deadlineMs = graceEndMs;
        }
        linkUp = up;
        yield* rearm;
      }).pipe(lock.withPermits(1)),
    end: (subject) =>
      ("session" in subject ? endSession(subject.session) : endEveryone).pipe(lock.withPermits(1)),
  });
});
export const layer = Layer.effect(ZeropsConnections, make);
