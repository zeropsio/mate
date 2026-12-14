/**
 * A pool writer's copy is the crew's only once its acquire answers it: the lease zcp gave stays
 * held only by an acquire that answers "acquired".
 *
 * @module crew/engine/copyHeld
 */
import * as Effect from "effect/Effect";

/** An acquire's answer after zcp leased the copy: its copy, or its refusal in its own words. */
type Answer =
  | { readonly _tag: "acquired" }
  | { readonly _tag: "failed"; readonly detail: string; readonly reason?: string };

/** zcp's answer to releasing one writer's holding (`ZeropsCli.leaseReleaseCopy`). */
type Released =
  | { readonly outcome: "released" | "ended" }
  | { readonly outcome: "refused" }
  | { readonly outcome: "failed"; readonly reason: string };

/**
 * The answer of what follows a lease (the copy's checks and reads), with the lease released when
 * that answer is a refusal: nothing records a refused copy, so nothing else would ever release
 * it, and its pool would stay a copy short. A release zcp refuses or fails is said with the
 * refusal.
 */
export const copyHeldOnlyAcquired = <A extends Answer, R, R2>(
  placed: Effect.Effect<A, never, R>,
  release: Effect.Effect<Released, never, R2>,
): Effect.Effect<A | Extract<Answer, { _tag: "failed" }>, never, R | R2> =>
  Effect.gen(function* () {
    const answer = yield* placed;
    if (answer._tag === "acquired") return answer;
    const released = yield* release;
    if (released.outcome === "released" || released.outcome === "ended") return answer;
    const why = released.outcome === "failed" ? released.reason : "zcp refused";
    const unreleased = `Its copy's lease could not be released (${why}).`;
    return {
      ...answer,
      detail: answer.detail === "" ? unreleased : `${answer.detail} ${unreleased}`,
    } as const;
  });
