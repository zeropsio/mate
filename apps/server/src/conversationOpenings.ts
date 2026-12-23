/**
 * The conversations a socket is opening, so what the socket sends besides can wait for them: a
 * conversation's opening is the page's first paint, and a frame that does not draw it (the
 * providers' catalogs) goes behind it rather than beside it.
 *
 * A conversation subscription counts as opening from its start until its frame that carries
 * `synchronized`, or until it ends without one (a refusal, a closed socket).
 *
 * @module conversationOpenings
 */
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

export interface ConversationOpenings {
  /** `subscription`, counted as opening until `synchronizes` holds for a value of it, or it ends. */
  readonly track: <A, E, R>(
    subscription: Stream.Stream<A, E, R>,
    synchronizes: (value: A) => boolean,
  ) => Stream.Stream<A, E, R>;
  /** Ends once no conversation is opening: at once on a socket that asked for none. */
  readonly settled: Effect.Effect<void>;
}

export const makeConversationOpenings: Effect.Effect<ConversationOpenings> = Effect.map(
  /** The subscriptions started and not yet synchronized or ended. */
  SubscriptionRef.make(0),
  (opening) => ({
    track: (subscription, synchronizes) =>
      Stream.unwrap(
        Effect.gen(function* () {
          let open = true;
          const done = Effect.suspend(() => {
            if (!open) return Effect.void;
            open = false;
            return SubscriptionRef.update(opening, (count) => count - 1);
          });
          yield* SubscriptionRef.update(opening, (count) => count + 1);
          return subscription.pipe(
            Stream.tap((value) => (open && synchronizes(value) ? done : Effect.void)),
            Stream.ensuring(done),
          );
        }),
      ),
    settled: SubscriptionRef.changes(opening).pipe(
      Stream.filter((count) => count === 0),
      Stream.take(1),
      Stream.runDrain,
    ),
  }),
);
