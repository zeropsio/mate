import { SessionSubject } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { actingIn, type MateActing, ZeropsHqLink } from "./ZeropsHqLink.ts";
import { ZeropsMateOwner } from "./ZeropsMateOwner.ts";

/**
 * How one signed-in person stands in the Mate, asked again on each run: HQ may name another owner,
 * or refuse the key, while a socket or a ticket lives. Outside a Zerops Mate everyone acts.
 */
export const mateActingOf = (subject: string): Effect.Effect<Effect.Effect<MateActing>> =>
  Effect.gen(function* () {
    const hqLink = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsHqLink));
    const mateOwner = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsMateOwner));
    return hqLink === undefined
      ? Effect.succeed<MateActing>("acts")
      : Effect.zipWith(
          mateOwner?.owner ?? Effect.succeed(undefined),
          hqLink.standing,
          (owner, standing) => actingIn(owner, standing, SessionSubject.make(subject)),
        );
  });

/**
 * Fires whenever how a person stands in the Mate may have moved: HQ names another owner, or the
 * link's standing moves. Outside a Zerops Mate it never moves.
 */
export const mateActingChanges: Effect.Effect<Stream.Stream<void>> = Effect.gen(function* () {
  const hqLink = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsHqLink));
  const mateOwner = Option.getOrUndefined(yield* Effect.serviceOption(ZeropsMateOwner));
  if (hqLink === undefined) return Stream.never;
  return mateOwner === undefined ? hqLink.changes : Stream.merge(hqLink.changes, mateOwner.changes);
});
