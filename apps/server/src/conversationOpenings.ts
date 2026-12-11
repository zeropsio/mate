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
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

interface Openings {
  /** Subscriptions started and not yet synchronized or ended. */
  readonly opening: number;
  /** Whether any began on this socket. */
  readonly begun: boolean;
}

export interface ConversationOpenings {
  /** `subscription`, counted as opening until `synchronizes` holds for a value of it, or it ends. */
  readonly track: <A, E, R>(
    subscription: Stream.Stream<A, E, R>,
    synchronizes: (value: A) => boolean,
  ) => Stream.Stream<A, E, R>;
  /**
   * Ends once a conversation this socket began has synchronized and none is opening. A socket that
   * begins none within `none` (a settings page, a client that opens no conversation) waits that
   * long, then for whatever began meanwhile.
   */
  readonly settled: (none: Duration.Input) => Effect.Effect<void>;
}

export const makeConversationOpenings: Effect.Effect<ConversationOpenings> = Effect.map(
  SubscriptionRef.make<Openings>({ opening: 0, begun: false }),
  (ref) => {
    const until = (holds: (openings: Openings) => boolean) =>
      SubscriptionRef.changes(ref).pipe(Stream.filter(holds), Stream.take(1), Stream.runDrain);
    return {
      track: (subscription, synchronizes) =>
        Stream.unwrap(
          Effect.gen(function* () {
            let open = true;
            const done = Effect.suspend(() => {
              if (!open) return Effect.void;
              open = false;
              return SubscriptionRef.update(ref, (s) => ({ ...s, opening: s.opening - 1 }));
            });
            yield* SubscriptionRef.update(ref, (s) => ({ opening: s.opening + 1, begun: true }));
            return subscription.pipe(
              Stream.tap((value) => (open && synchronizes(value) ? done : Effect.void)),
              Stream.ensuring(done),
            );
          }),
        ),
      settled: (none) =>
        Effect.race(
          until((s) => s.begun && s.opening === 0),
          Effect.andThen(
            Effect.sleep(none),
            until((s) => s.opening === 0),
          ),
        ),
    };
  },
);
