/**
 * Live sockets are the sessions. A socket's first frame presents a ticket, which the Mate redeems
 * at HQ (`ZeropsTicketDoor`): HQ's answer admits the person to operate or watch, and a connection
 * keeps its admission until a later ticket names another. HQ ends a person's connections when
 * their standing changes, by closing their sessions (`close-session`), and HQ closing the link
 * for a refused Mate key ends everyone's. Either, told while a redeem waits on HQ, holds for its answer too:
 * the connection that answer would open is never opened.
 *
 * While HQ answers, a connection lives only as long as its grant: until `grantSeconds` after the
 * Mate asked HQ about the ticket that opened or last extended it, then it ends (4401) unless a fresh
 * ticket came first, so HQ re-reads the person's role at Zerops at least once per grant. One whose
 * fresh ticket is out at HQ when its grant runs out waits for that one answer (bounded by the redeem).
 *
 * While HQ is silent, a connection stays past its grant, at most to the end of its person's HQ
 * session. A browser that brings no ticket proves no silence, so the Mate asks HQ itself when a
 * grant runs out (`ZeropsTicketDoor.hqSilent`) and every {@link SILENCE_ASKED_EVERY_MS} after.
 * Once HQ answers again, the browser has {@link RETURN_MS} to bring a fresh ticket.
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
  /** What the last ticket gave it: what authorization reads. */
  admission: TicketAdmission;
  /** Completed, and replaced, each time a ticket replaces `admission`. */
  admissionMoved: Deferred.Deferred<void>;
  /** This connection's own `ConnectionIdentity.admissionLost`, the same on every read of it. */
  readonly admissionLost: ConnectionIdentity["admissionLost"];
  /**
   * When it ends unless HQ is silent: when the Mate asked HQ about its opening or last extending
   * ticket, plus that grant. HQ's silence moves it.
   */
  deadlineMs: number;
  /** When its person's HQ session ends, past which no silence keeps it; an older HQ does not say. */
  sessionEndMs: number | undefined;
  /** Whether HQ's silence keeps it past its grant now. */
  kept: boolean;
  readonly close: Effect.Effect<void>;
}
/** How often the Mate asks HQ again while its silence keeps a connection. */
const SILENCE_ASKED_EVERY_MS = 30_000;
/**
 * How long a kept connection has to bring a fresh ticket once HQ answers again. A browser's ask that
 * began before may hang for 70 s, its next comes 60 s later, and HQ's answer to it may take 10 s.
 */
const RETURN_MS = 180_000;

const sessionEndMsOf = (
  answer: Extract<RedeemedTicket, { readonly kind: "admitted" }>,
): number | undefined =>
  answer.sessionSeconds === undefined ? undefined : answer.askedAtMs + answer.sessionSeconds * 1000;
/** When its grant runs out, never past the end of its HQ session. */
const deadlineMsOf = (answer: Extract<RedeemedTicket, { readonly kind: "admitted" }>): number =>
  Math.min(answer.askedAtMs + answer.grantSeconds * 1000, sessionEndMsOf(answer) ?? Infinity);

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
 * session closed or a key refused meanwhile), or nothing HQ answered.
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
     * ticket would outlive it. The answer's admission becomes the connection's. A ticket HQ refuses
     * or leaves unanswered changes nothing: the connection keeps the grant it has.
     */
    readonly extend: (connectionId: string, ticket: string) => Effect.Effect<Extended>;
    /** Open roles and refusals, read under the registry's lock, and when either changes. */
    readonly counts: Effect.Effect<ConnectionCounts>;
    readonly changes: Stream.Stream<void>;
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
        const deadlineMs = answer.kind === "admitted" ? deadlineMsOf(answer) : undefined;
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
        connection.sessionEndMs = sessionEndMsOf(answer);
        connection.kept = false;
        const moved = connection.admissionMoved;
        connection.admission = answer.admission;
        connection.admissionMoved = Deferred.makeUnsafe<void>();
        yield* Deferred.succeed(moved, undefined);
        yield* PubSub.publish(changed, undefined);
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
  /** Wakes the deadline fiber to re-read the deadlines; one wake covers many. */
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
  const scope = yield* Effect.scope;
  let askingWhetherSilent = false;
  /** Asks HQ, beside the caller, and decides by its answer on the connections `due` at `now`. */
  const decideOn = (due: ReadonlyMap<string, ConnectionInput>, now: number) => {
    askingWhetherSilent = true;
    return Effect.gen(function* () {
      const silent = yield* tickets.hqSilent;
      yield* Effect.gen(function* () {
        const answeredMs = yield* Clock.currentTimeMillis;
        for (const [id, connection] of due) {
          // It ended, or a fresh ticket extended it, while HQ was asked.
          if (connections.get(id) !== connection || connection.deadlineMs > now) continue;
          const { connectionId, kept, sessionEndMs = 0 } = connection;
          if (!silent && !kept) {
            yield* Effect.logInfo("connection grant ended", { connectionId });
            yield* remove(id);
            continue;
          }
          if (silent !== kept)
            yield* Effect.logInfo(
              silent
                ? "connection kept while HQ is silent"
                : "connection awaits a ticket: HQ is back",
              { connectionId, sessionSecondsLeft: Math.floor((sessionEndMs - answeredMs) / 1000) },
            );
          connection.kept = silent;
          connection.deadlineMs = Math.min(
            answeredMs + (silent ? SILENCE_ASKED_EVERY_MS : RETURN_MS),
            sessionEndMs,
          );
        }
      }).pipe(lock.withPermits(1));
    }).pipe(
      Effect.ensuring(
        Effect.suspend(() => {
          askingWhetherSilent = false;
          return rearm;
        }),
      ),
      Effect.forkIn(scope),
    );
  };
  /**
   * Under the lock: decides on every connection whose deadline is due and has no fresh ticket out at
   * HQ, and gives when the next one is due, none where nothing is left. Only HQ's silence may keep
   * a due one, so HQ is asked about it first, unless its person's session is over or unknown.
   */
  const endDue = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    let earliest: number | undefined;
    const due = new Map<string, ConnectionInput>();
    for (const [id, connection] of connections) {
      // Its fresh ticket went to HQ in time: that answer decides, and its end wakes this fiber
      // again. One presented after the deadline holds nothing, so no flood of them keeps a socket.
      const extensionAskedMs = extending.get(connection.connectionId) ?? Infinity;
      const { sessionEndMs } = connection;
      if (
        connection.deadlineMs <= now &&
        extensionAskedMs < connection.deadlineMs &&
        (sessionEndMs ?? Infinity) > now
      ) {
        if (sessionEndMs !== undefined) earliest = Math.min(earliest ?? sessionEndMs, sessionEndMs);
        continue;
      }
      if (connection.deadlineMs <= now && sessionEndMs !== undefined && sessionEndMs > now) {
        due.set(id, connection);
        earliest = Math.min(earliest ?? sessionEndMs, sessionEndMs);
      } else if (connection.deadlineMs <= now) {
        yield* Effect.logInfo("connection grant ended", {
          connectionId: connection.connectionId,
        });
        yield* remove(id);
      } else if (earliest === undefined || connection.deadlineMs < earliest)
        earliest = connection.deadlineMs;
    }
    if (due.size > 0 && !askingWhetherSilent) yield* decideOn(due, now);
    return earliest;
  });
  // One fiber for the layer's life sleeps until the earliest deadline, or until a deadline is set,
  // then ends what is due; an extension that took the lock first keeps its own.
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
              // A session closed or a key refused while HQ was asked ended this admission before
              // it opened anything.
              if (ended(sessionId) || connections.has(id)) return yield* refuseAdmission;
              const connectionId = yield* crypto.uuidV4().pipe(Effect.orDie);
              const connection: ConnectionInput = {
                connectionId,
                id,
                userId,
                sessionId,
                admission,
                admissionMoved: Deferred.makeUnsafe<void>(),
                admissionLost: (admits) => admissionLost(connection, admits),
                deadlineMs: deadlineMsOf(answer),
                sessionEndMs: sessionEndMsOf(answer),
                kept: false,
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
    end: (subject) =>
      ("session" in subject ? endSession(subject.session) : endEveryone).pipe(lock.withPermits(1)),
  });
});
export const layer = Layer.effect(ZeropsConnections, make);
