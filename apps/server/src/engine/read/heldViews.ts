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
import * as PubSub from "effect/PubSub";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

/** The most commits taken in one batch: a full batch may have lost some, so all are read again. */
export const HELD_VIEWS_BATCH_MAX = 256;

export interface HeldViewsReads<V, E> {
  /** Every conversation, the oldest first. */
  readonly ids: Effect.Effect<ReadonlyArray<ConversationId>, E>;
  /** One conversation's view as it stands; none once it has none. */
  readonly view: (id: ConversationId) => Effect.Effect<V | undefined, E>;
  /** Each conversation that committed, after its commit. */
  readonly commits: PubSub.PubSub<ConversationId>;
}

/** A view a commit changed. */
export interface HeldChange<V> {
  readonly id: ConversationId;
  readonly view: V;
}

export interface HeldOpening<V> {
  /** The held views, the oldest conversation first. */
  readonly views: ReadonlyArray<V>;
  /** Each view read after `views`, in the order read; ends with the opener's scope. */
  readonly changes: PubSub.Subscription<HeldChange<V>>;
}

export interface HeldViews<V, E> {
  /** The views as held now and every change from then on; the first opening reads them whole. */
  readonly open: Effect.Effect<HeldOpening<V>, E, Scope.Scope>;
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

    // Subscribed before the baseline is read, so no commit between the two is lost; one the
    // baseline already holds only reads its view again.
    const start = Effect.gen(function* () {
      const commits = yield* PubSub.subscribe(reads.commits);
      yield* lock.withPermits(1)(whole);
      yield* Effect.forkScoped(
        Effect.forever(
          Effect.gen(function* () {
            const batch = yield* PubSub.takeAll(commits);
            yield* lock.withPermits(1)(
              batch.length >= HELD_VIEWS_BATCH_MAX
                ? whole
                : Effect.forEach(new Set(batch), refresh, { discard: true }),
            );
          }),
        ),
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

    const open = Effect.gen(function* () {
      yield* started;
      return yield* lock.withPermits(1)(
        Effect.gen(function* () {
          for (const id of [...unread]) yield* refresh(id);
          const changes = yield* PubSub.subscribe(changed);
          return { views: [...held.values()], changes } satisfies HeldOpening<V>;
        }),
      );
    });

    return { open } satisfies HeldViews<V, E>;
  });
