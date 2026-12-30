/**
 * What the Mate's link to HQ and its designs hand each other: which designs are open here, each
 * write of one as it lands in the folder, and the same from the project's other Mates; and who of
 * the Mate draws in each design now, for the design's room. Nothing here is kept or answered: a
 * change told while no link relays goes nowhere, and git sets it right; hands are told again whole
 * on each link.
 */
import { sameToldHands, type ToldHand } from "@t3tools/shared/design/toldHands";
import type {
  DesignChangeDown,
  DesignChangeUp,
  DesignHandsUp,
  DesignsMovedDown,
  DesignsOpenUp,
} from "@t3tools/shared/mateLink";

import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { LIST_OPEN } from "./designLive.ts";

/** Writes waiting for the link to take them: past this the oldest are dropped, as a lost frame is. */
const WAITING = 256;
const NONE_OPEN: ReadonlyArray<string> = [];
/** A design's hands go up at most once a tick, HQ's own, the latest set winning. */
const HANDS_TICK = Duration.millis(50);

/** What HQ says that moves a design: a write, a branch, or the end of a Draft that may hold one. */
export type DesignFrame = DesignChangeDown | DesignsMovedDown | { readonly type: "change-ended" };

/** What HQ's `welcome` offers on a link. */
export interface DesignRelays {
  /** Each write of an open design, both ways. */
  readonly writes: boolean;
  /** Word of what moved, once for all when the first design opens and then at each move. */
  readonly moves: boolean;
  /** Who of the Mate draws in each design, for its room. */
  readonly hands: boolean;
}

export class DesignLink extends Context.Service<
  DesignLink,
  {
    /** The link's side: runs from a `welcome` that relays designs until the link's end. */
    readonly relay: (
      send: (frame: DesignsOpenUp | DesignChangeUp | DesignHandsUp) => Effect.Effect<void>,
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
    /**
     * Each design a link has just said open that it had not said before (every one at its first
     * set): told once its `designs-open` went, so what is told after it reaches the others' Mates.
     */
    readonly opened: Stream.Stream<string>;
    /** Whether a link tells hands now: as it is now, then each change. */
    readonly telling: Stream.Stream<boolean>;
    /** Who of the Mate draws in a design now, the whole set, none for nobody. */
    readonly hands: (design: string, hands: ReadonlyArray<ToldHand>) => Effect.Effect<void>;
  }
>()("t3/zerops/design/designLink") {}

export const layer = Layer.effect(
  DesignLink,
  Effect.gen(function* () {
    const open = yield* SubscriptionRef.make(NONE_OPEN);
    const waiting = yield* Queue.sliding<DesignChangeUp>(WAITING);
    const down = yield* PubSub.sliding<DesignFrame>(WAITING);
    const opened = yield* PubSub.unbounded<string>();
    const hearing = yield* SubscriptionRef.make(false);
    const telling = yield* SubscriptionRef.make(false);
    /** Each design's hands as told last, a design with none absent. */
    const held = new Map<string, ReadonlyArray<ToldHand>>();
    /** Each link that tells hands: the designs it owes, and what wakes it. */
    const handLinks = new Set<{ owed: Set<string>; readonly wake: Queue.Queue<void> }>();
    const links = new Set<DesignRelays>();
    const relaysWrites = () => [...links].some(({ writes }) => writes);
    const judge = Effect.flatMap(SubscriptionRef.get(open), (designs) =>
      SubscriptionRef.set(hearing, designs.length > 0 && [...links].some(({ moves }) => moves)),
    ).pipe(
      Effect.andThen(
        Effect.suspend(() =>
          SubscriptionRef.set(
            telling,
            [...links].some(({ hands }) => hands),
          ),
        ),
      ),
    );
    /**
     * A link's hands: every design's as held when it opens, then each design that moved, at most
     * once a tick, its latest set going (`[]` once none is left).
     */
    const tellHands = (send: (frame: DesignHandsUp) => Effect.Effect<void>) =>
      Effect.acquireUseRelease(
        Effect.map(Queue.sliding<void>(1), (wake) => {
          const link = { owed: new Set(held.keys()), wake };
          handLinks.add(link);
          Queue.offerUnsafe(wake, undefined);
          return link;
        }),
        (link) =>
          Effect.forever(
            Effect.gen(function* () {
              yield* Queue.take(link.wake);
              const now = link.owed;
              link.owed = new Set();
              for (const design of now)
                yield* send({ type: "design-hands", design, hands: held.get(design) ?? [] });
              yield* Effect.sleep(HANDS_TICK);
            }),
          ),
        (link) => Effect.sync(() => handLinks.delete(link)),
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
                const fresh = designs.filter(
                  (design) => design !== LIST_OPEN && !said.includes(design),
                );
                said = designs;
                return send({ type: "designs-open", designs }).pipe(
                  Effect.andThen(PubSub.publishAll(opened, fresh)),
                );
              }),
            );
            const writes = Effect.forever(Effect.flatMap(Queue.take(waiting), send));
            return Effect.andThen(
              Effect.all([sets, writes, ...(relays.hands ? [tellHands(send)] : [])], {
                concurrency: "unbounded",
              }),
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
      opened: Stream.fromPubSub(opened),
      telling: Stream.changes(SubscriptionRef.changes(telling)),
      hands: (design, hands) =>
        Effect.suspend(() => {
          const was = held.get(design) ?? [];
          if (sameToldHands(was, hands)) return Effect.void;
          if (hands.length === 0) held.delete(design);
          else held.set(design, hands);
          for (const link of handLinks) {
            link.owed.add(design);
            Queue.offerUnsafe(link.wake, undefined);
          }
          return Effect.void;
        }),
    });
  }),
);
