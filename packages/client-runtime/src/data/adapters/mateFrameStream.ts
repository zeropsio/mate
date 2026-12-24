/**
 * One demanded frame stream of a Mate surface (its browser relay, its Mac view): the session, the
 * scope's baseline and pushes, the refusal and the link. The surface supplies its rows.
 */
import { EnvironmentAuthorizationError, type EnvironmentId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import type { RpcSession } from "../../rpc/session.ts";
import type { FactKey, LinkKey, Revision, ScopeKey } from "../model.ts";
import { streamOf, type Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import { superviseLink } from "../supervisor.ts";
import { failureWords } from "@t3tools/shared/failureWords";

/** What one surface adds to its frame stream. */
export interface MateFrameSurface<E> {
  readonly scope: ScopeKey;
  /** The fact of the row that carries the link's sequence; a retained one resumes the count. */
  readonly linkFact: FactKey;
  /** A new session starts without what the previous one observed. */
  readonly begin: () => void;
  /** The rows one accepted event writes, the link row stamped with `revision` among them. */
  readonly rowsOf: (event: E, revision: Revision) => Row[];
  /** A definitive refusal withholds the surface's retained facts. */
  readonly deny: () => void;
}

export interface MateFrameSink<E> {
  readonly session: (now?: number) => void;
  readonly event: (event: E, now?: number) => void;
  readonly lost: (fault: StreamFault, now?: number) => void;
}

export function makeMateFrameSink<E>(
  store: AccountStore,
  surface: MateFrameSurface<E>,
): MateFrameSink<E> {
  const { scope } = surface;
  let based = false;
  const prior = store.state().facts.get(surface.linkFact)?.revision;
  let sequence = prior?.kind === "mate-link" ? prior.sequence : 0;
  const signal = (event: StreamEvent, now: number) =>
    store.dispatch({ kind: "stream", key: scope, now, event });
  let generation: number | null = null;
  return {
    session(now = 0) {
      based = false;
      surface.begin();
      signal({ kind: "demand", demanded: true }, now);
      signal({ kind: "attempt" }, now);
      signal({ kind: "handshake" }, now);
      generation = streamOf(store.state(), scope).generation;
    },
    event(event, now = 0) {
      const source = streamOf(store.state(), scope);
      if (
        generation === null ||
        source.generation !== generation ||
        source.phase === "refused" ||
        source.phase === "paused"
      )
        return;
      const rows = surface.rowsOf(event, { kind: "mate-link", sequence: ++sequence });
      const ids = rows.map((row) => row.id);
      if (!based) {
        store.dispatch({ kind: "baseline-begin", scope, generation });
        store.dispatch({
          kind: "baseline-commit",
          scope,
          generation,
          via: "mate-direct",
          members: ids,
          rows,
        });
        signal({ kind: "baseline-committed" }, now);
        based = true;
      } else {
        store.dispatch({
          kind: "rows",
          scope,
          generation,
          method: "push",
          via: "mate-direct",
          rows,
        });
        store.dispatch({ kind: "membership", scope, generation, delta: { add: ids, remove: [] } });
      }
    },
    lost(fault, now = 0) {
      if (generation !== null && streamOf(store.state(), scope).generation !== generation) return;
      if (fault.outcome === "definitive-refusal") surface.deny();
      signal({ kind: "fault", fault, jitter: 0 }, now);
    },
  };
}

type MateFrameEvent<E> =
  | { readonly kind: "session" }
  | { readonly kind: "session-lost" }
  | { readonly kind: "event"; readonly event: E };
class MateFrameStreamLost extends Data.TaggedError("MateFrameStreamLost")<{
  readonly message: string;
  /** The Mate refused the surface's own input (a path it will not read): never asked again by itself. */
  readonly refused?: true;
}> {}
export interface MateFrameWire<E> {
  readonly open: Stream.Stream<
    MateFrameEvent<E>,
    EnvironmentAuthorizationError | MateFrameStreamLost
  >;
}
const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);
const textOf = (value: unknown): string => failureWords(value, String(value));
function classifyMateFrameFailure(cause: Cause.Cause<unknown>): StreamFault {
  for (const reason of cause.reasons) {
    if (Cause.isFailReason(reason) && isAuthorizationError(reason.error))
      return { outcome: "definitive-refusal", message: reason.error.message };
    if (
      Cause.isFailReason(reason) &&
      reason.error instanceof MateFrameStreamLost &&
      reason.error.refused === true
    )
      return { outcome: "definitive-refusal", message: reason.error.message };
  }
  // A frame its reader could not decode (a Mate of another version speaks another shape): it
  // recurs on every attempt, so it backs off as a defect, and comes right once the Mate does.
  if (
    cause.reasons.length > 0 &&
    cause.reasons.every((reason) => reason._tag === "Die" && Schema.isSchemaError(reason.defect))
  )
    return { outcome: "transient", message: textOf(Cause.squash(cause)), defect: true };
  return { outcome: "transient", message: textOf(Cause.squash(cause)) };
}

/** The Mate's socket in the app's connection registry: each session subscribes anew. */
export function makeMateFrameWire<E>(options: {
  readonly registry: EnvironmentRegistry["Service"];
  readonly environmentId: EnvironmentId;
  readonly subscribe: (
    client: RpcSession["client"],
  ) => Stream.Stream<
    E,
    EnvironmentAuthorizationError | { readonly message: string; readonly refused?: true }
  >;
}): MateFrameWire<E> {
  const sessions = Stream.unwrap(
    Effect.map(EnvironmentSupervisor, (supervisor) =>
      SubscriptionRef.changes(supervisor.session).pipe(
        Stream.switchMap(
          Option.match({
            onNone: () => Stream.make({ kind: "session-lost" } as const),
            onSome: (session) =>
              Stream.concat(
                Stream.make({ kind: "session" } as const),
                options.subscribe(session.client).pipe(
                  Stream.map((event): MateFrameEvent<E> => ({ kind: "event", event })),
                  Stream.mapError((error) =>
                    isAuthorizationError(error)
                      ? error
                      : new MateFrameStreamLost({
                          message: error.message,
                          ...("refused" in error && error.refused === true
                            ? { refused: true as const }
                            : {}),
                        }),
                  ),
                ),
              ),
          }),
        ),
      ),
    ),
  );
  return { open: options.registry.followStream(options.environmentId, sessions) };
}

/** Supervises the surface's link until stopped; `ended` says why a stream that ends is retried. */
export function startMateFrameStream<E>(options: {
  readonly key: LinkKey;
  readonly scope: ScopeKey;
  readonly store: AccountStore;
  readonly sink: MateFrameSink<E>;
  readonly wire: MateFrameWire<E>;
  readonly ended: string;
}) {
  const { key, scope, store, sink, wire, ended } = options;
  const attempt = () =>
    Effect.gen(function* () {
      yield* Stream.runForEach(wire.open, (event) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          if (event.kind === "session-lost")
            return yield* Effect.fail({
              outcome: "transient",
              message: "The Mate's socket is not connected.",
            } as const);
          if (event.kind === "session") {
            sink.session(now);
            store.dispatch({ kind: "stream", key, now, event: { kind: "handshake" } });
          } else {
            sink.event(event.event, now);
            store.dispatch({ kind: "stream", key, now, event: { kind: "baseline-committed" } });
          }
        }),
      ).pipe(
        Effect.catchCause((cause) =>
          Effect.gen(function* () {
            const fault = classifyMateFrameFailure(cause);
            sink.lost(fault, yield* Clock.currentTimeMillis);
            return yield* Effect.fail(fault);
          }),
        ),
      );
      return yield* Effect.fail({ outcome: "transient", message: ended } as const);
    });
  const supervisor = Effect.runSync(
    superviseLink({ key, scopes: [scope], store, attempt, repairSession: Effect.void }),
  );
  const fiber = Effect.runFork(supervisor.run);
  return {
    stop: () => {
      Effect.runSync(supervisor.release);
      void Effect.runFork(Fiber.interrupt(fiber));
    },
  };
}
