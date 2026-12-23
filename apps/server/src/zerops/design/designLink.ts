/**
 * What the Mate's link to HQ and its designs hand each other: which designs are open here, each
 * write of one as it lands in the folder, and the same from the project's other Mates. Nothing here
 * is kept or answered: a change told while no link relays goes nowhere, and git sets it right.
 */
import type {
  DesignChangeDown,
  DesignChangeUp,
  DesignsMovedDown,
  DesignsOpenUp,
} from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

/** Writes waiting for the link to take them: past this the oldest are dropped, as a lost frame is. */
const WAITING = 256;
const NONE_OPEN: ReadonlyArray<string> = [];

/** What HQ says that moves a design: a write, a branch, or the end of a Draft that may hold one. */
export type DesignFrame = DesignChangeDown | DesignsMovedDown | { readonly type: "change-ended" };

/** What HQ's `welcome` offers on a link. */
export interface DesignRelays {
  /** Each write of an open design, both ways. */
  readonly writes: boolean;
  /** Word of what moved, once for all when the first design opens and then at each move. */
  readonly moves: boolean;
}

export class DesignLink extends Context.Service<
  DesignLink,
  {
    /** The link's side: runs from a `welcome` that relays designs until the link's end. */
    readonly relay: (
      send: (frame: DesignsOpenUp | DesignChangeUp) => Effect.Effect<void>,
    ) => (relays: DesignRelays) => Effect.Effect<never>;
    /** The link's side: a frame HQ sent. */
    readonly heard: (frame: DesignFrame) => Effect.Effect<void>;
    /** Whether a link relays writes now: without one there are no partners to tell. */
    readonly live: Effect.Effect<boolean>;
    /**
     * Whether HQ says here when a design's branch moves: as it is now, then each change. HQ says it
     * only to a Mate that names an open design.
     */
    readonly hearing: Stream.Stream<boolean>;
    /** The designs open here now, the whole set each time (`LIST_OPEN` for their list). */
    readonly open: (designs: ReadonlyArray<string>) => Effect.Effect<void>;
    readonly tell: (change: DesignChangeUp) => Effect.Effect<void>;
    readonly told: Stream.Stream<DesignFrame>;
  }
>()("t3/zerops/design/designLink") {}

export const layer = Layer.effect(
  DesignLink,
  Effect.gen(function* () {
    const open = yield* SubscriptionRef.make(NONE_OPEN);
    const waiting = yield* Queue.sliding<DesignChangeUp>(WAITING);
    const down = yield* PubSub.sliding<DesignFrame>(WAITING);
    const hearing = yield* SubscriptionRef.make(false);
    const links = new Set<DesignRelays>();
    const relaysWrites = () => [...links].some(({ writes }) => writes);
    const judge = Effect.flatMap(SubscriptionRef.get(open), (designs) =>
      SubscriptionRef.set(hearing, designs.length > 0 && [...links].some(({ moves }) => moves)),
    );
    return DesignLink.of({
      relay: (send) => (relays) =>
        Effect.acquireUseRelease(
          // What waited for the last link is old: those who missed it read git.
          Effect.andThen(
            Queue.clear(waiting),
            Effect.suspend(() => {
              links.add(relays);
              return judge;
            }),
          ),
          () => {
            // A new link holds nothing of this Mate's: an empty set is said only to end one said on it.
            let said: ReadonlyArray<string> = NONE_OPEN;
            const sets = SubscriptionRef.changes(open).pipe(
              Stream.runForEach((designs) => {
                if (designs === said || (designs.length === 0 && said.length === 0))
                  return Effect.void;
                said = designs;
                return send({ type: "designs-open", designs });
              }),
            );
            const writes = Effect.forever(Effect.flatMap(Queue.take(waiting), send));
            return Effect.andThen(
              Effect.all([sets, writes], { concurrency: "unbounded" }),
              Effect.never,
            );
          },
          () =>
            Effect.suspend(() => {
              links.delete(relays);
              return judge;
            }),
        ),
      heard: (frame) => Effect.asVoid(PubSub.publish(down, frame)),
      live: Effect.sync(relaysWrites),
      hearing: Stream.changes(SubscriptionRef.changes(hearing)),
      open: (designs) =>
        SubscriptionRef.update(open, (now) =>
          now.length === designs.length && now.every((name, index) => name === designs[index])
            ? now
            : designs,
        ).pipe(Effect.andThen(judge)),
      tell: (change) =>
        relaysWrites() ? Effect.asVoid(Queue.offer(waiting, change)) : Effect.void,
      told: Stream.fromPubSub(down),
    });
  }),
);
