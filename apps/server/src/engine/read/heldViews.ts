/**
 * The conversations' views held once for every reader of the conversation list, the oldest first.
 *
 * Read whole when the first reader asks; from then on each conversation a commit names is read
 * alone, once for however many commits it had since its last read and however many readers
 * listen, and every reader hears the view it read. A view that cannot be read is kept as it was
 * held and read again at its conversation's next commit or the next reader's opening.
 *
 * @module engine/read/heldViews
 */
import type { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

/** The most commits or views in one batch: a full batch may have lost some, so all are taken. */
const HELD_VIEWS_BATCH_MAX = 256;

export interface HeldViewsReads<V, E> {
  /** Every conversation, the oldest first. */
  readonly ids: Effect.Effect<ReadonlyArray<ConversationId>, E>;
  /** One conversation's view as it stands; none once it has none. */
  readonly view: (id: ConversationId) => Effect.Effect<V | undefined, E>;
  /** Each conversation that committed, after its commit. */
  readonly commits: PubSub.PubSub<ConversationId>;
}

/** A view a commit changed. */
interface HeldChange<V> {
  readonly id: ConversationId;
  readonly view: V;
}

interface HeldOpening<V> {
  /** The held views, the oldest conversation first. */
  readonly views: ReadonlyArray<V>;
  /**
   * Waits for the next views read after `views`, each conversation once, as last read. A reader too
   * slow to have heard every change gets every held view. Ends with the opener's scope.
   */
  readonly changes: Effect.Effect<ReadonlyArray<V>>;
}

/** The list as it stands after every commit made before it was asked. */
interface HeldList<V> {
  /** The views read, the oldest conversation first. */
  readonly views: ReadonlyArray<V>;
  /** Conversations whose view could not be read now. */
  readonly unread: ReadonlyArray<ConversationId>;
}

export interface HeldViews<V, E> {
  /** The views as held now and every change from then on; the first opening reads them whole. */
  readonly open: Effect.Effect<HeldOpening<V>, E, Scope.Scope>;
  /** The list after every commit made before it was asked, so a caller reads its own writes. */
  readonly current: Effect.Effect<HeldList<V>, E>;
  /**
   * One conversation's view after every commit made before it was asked: the held one, so a reader
   * that follows commits reads nothing the list has not read already. Read alone when the list does
   * not hold it, could not read it, or is busy reading.
   */
  readonly view: (id: ConversationId) => Effect.Effect<V | undefined, E>;
}

export const makeHeldViews = <V, E>(
  reads: HeldViewsReads<V, E>,
): Effect.Effect<HeldViews<V, E>, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Scope.Scope;
    const held = new Map<ConversationId, V>();
    const unread = new Set<ConversationId>();
    const changed = yield* PubSub.sliding<HeldChange<V>>(HELD_VIEWS_BATCH_MAX);
    // Held while views are read and published, and while an opening subscribes and takes its
    // copy: an opening never misses a change and never receives one its copy already holds.
    const lock = yield* Semaphore.make(1);

    const refresh = (id: ConversationId) =>
      reads.view(id).pipe(
        Effect.flatMap((view) => {
          unread.delete(id);
          if (view === undefined) {
            held.delete(id);
            return Effect.void;
          }
          held.set(id, view);
          return Effect.asVoid(PubSub.publish(changed, { id, view }));
        }),
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: a conversation's view could not be read", {
            conversationId: id,
            cause,
          }).pipe(Effect.andThen(Effect.sync(() => unread.add(id)))),
        ),
      );

    const whole = Effect.gen(function* () {
      const ids = yield* reads.ids;
      const listed = new Set(ids);
      for (const id of held.keys()) if (!listed.has(id)) held.delete(id);
      for (const id of ids) yield* refresh(id);
    });

    // The commits not yet read, taken only under the lock without waiting: a reader that takes the
    // lock reads every commit published before it, even one the loop was woken for and has not read.
    let pending: PubSub.Subscription<ConversationId> | undefined;
    const catchUp = Effect.gen(function* () {
      if (pending === undefined) return;
      const batch = yield* PubSub.takeUpTo(pending, HELD_VIEWS_BATCH_MAX);
      if (batch.length >= HELD_VIEWS_BATCH_MAX) return yield* whole;
      for (const id of new Set(batch)) yield* refresh(id);
    });

    // Subscribed before the baseline is read, so no commit between the two is lost; one the
    // baseline already holds only reads its view again.
    const start = Effect.gen(function* () {
      const wake = yield* PubSub.subscribe(reads.commits);
      pending = yield* PubSub.subscribe(reads.commits);
      yield* lock.withPermits(1)(whole);
      yield* Effect.forkScoped(
        Effect.forever(PubSub.takeAll(wake).pipe(Effect.andThen(lock.withPermits(1)(catchUp)))),
      );
    }).pipe(Scope.provide(scope));

    // Started by the first reader on a fiber of the service's own scope, so a reader that goes
    // away mid-start never cuts it; a start that failed is started again by the next reader.
    let starting: Fiber.Fiber<void, E> | undefined;
    const started = Effect.gen(function* () {
      const fiber = yield* lock.withPermits(1)(
        Effect.suspend(() =>
          starting === undefined
            ? Effect.forkIn(start, scope).pipe(
                Effect.tap((forked) =>
                  Effect.sync(() => {
                    starting = forked;
                  }),
                ),
              )
            : Effect.succeed(starting),
        ),
      );
      const exit = yield* Fiber.await(fiber);
      if (Exit.isSuccess(exit)) return;
      if (starting === fiber) starting = undefined;
      return yield* Effect.failCause(exit.cause);
    });

    const caughtUp = Effect.gen(function* () {
      yield* catchUp;
      for (const id of [...unread]) yield* refresh(id);
    });

    const open = Effect.gen(function* () {
      yield* started;
      return yield* lock.withPermits(1)(
        Effect.gen(function* () {
          yield* caughtUp;
          const heard = yield* PubSub.subscribe(changed);
          const changes = Effect.map(PubSub.takeAll(heard), (batch): ReadonlyArray<V> =>
            batch.length >= HELD_VIEWS_BATCH_MAX
              ? [...held.values()]
              : [...new Map(batch.map((change) => [change.id, change.view])).values()],
          );
          return { views: [...held.values()], changes } satisfies HeldOpening<V>;
        }),
      );
    });

    const current = Effect.gen(function* () {
      yield* started;
      return yield* lock.withPermits(1)(
        caughtUp.pipe(
          Effect.andThen(
            Effect.sync((): HeldList<V> => ({
              views: [...held].flatMap(([id, view]) => (unread.has(id) ? [] : [view])),
              unread: [...unread],
            })),
          ),
        ),
      );
    });

    // Never waits for the lock: a caller inside a write's transaction must not wait on a read that
    // needs the connection it holds.
    const view = (id: ConversationId) =>
      lock
        .withPermitsIfAvailable(1)(
          Effect.suspend(() =>
            pending === undefined
              ? Effect.succeed(Option.none<V>())
              : caughtUp.pipe(
                  Effect.map(() =>
                    held.has(id) && !unread.has(id)
                      ? Option.some(held.get(id) as V)
                      : Option.none<V>(),
                  ),
                ),
          ),
        )
        .pipe(
          Effect.flatMap((found) =>
            Option.isSome(found) && Option.isSome(found.value)
              ? Effect.succeed(found.value.value)
              : reads.view(id),
          ),
        );

    return { open, current, view } satisfies HeldViews<V, E>;
  });
