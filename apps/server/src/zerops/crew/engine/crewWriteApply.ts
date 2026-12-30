/**
 * A crew-files put that carries presses (`CrewFilesPut.presses`): the Mate writes the files, then runs
 * the presses in order, as one job of its own, so a tab that closes between them leaves no half.
 *
 * The Mate records a crew only at its Apply, which makes the crew and starts its first run in one
 * decision: a refused start refuses the Apply and records nothing. So a new crew whose first press
 * the crew refused takes its home back (`takeBack`, Remove crew, which the Mate takes for a crew
 * never made), and the put fails with that refusal. A refusal later, or a defect, leaves the crew
 * as it stands: it was made, or may have been, and its feed says which.
 *
 * @module crew/engine/crewWriteApply
 */
import { type CrewCommand, CrewCommandError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

import { crewWriteRefusal } from "./crewIds.ts";

export const crewHomeAccess = (homeWrites: Semaphore.Semaphore) => {
  const local = Semaphore.makeUnsafe(1);
  return {
    read: local.withPermits(1),
    remove: local.withPermits(1),
    write: homeWrites.withPermits(1),
  };
};

export interface CrewWriteThenSteps<A, R> {
  readonly named?: {
    readonly id: string;
    readonly homes: Effect.Effect<ReadonlyArray<string>, CrewCommandError>;
    readonly recorded: Effect.Effect<ReadonlySet<string>>;
  };
  /** Writes the files; what the presses and the take-back act on (the crew written). */
  readonly write: Effect.Effect<A, CrewCommandError, R>;
  readonly listCrews?: Effect.Effect<void>;
  readonly presses: ReadonlyArray<CrewCommand>;
  readonly press: (written: A, command: CrewCommand) => Effect.Effect<unknown, CrewCommandError, R>;
  /** A new crew's home goes; absent for a crew that already stands, whose files stay written. */
  readonly takeBack: ((written: A) => Effect.Effect<unknown, CrewCommandError, R>) | undefined;
  /** Told how the job ended, its request cut or not: what refused it, or `null` once all of it took. */
  readonly ended: (refused: CrewCommandError | null) => Effect.Effect<void>;
}

/**
 * The job runs in `scope`, the Mate's engine: a request cut (a closed tab) leaves it running to its
 * end, and the engine's own end stops it, so no wait in a press holds the Mate's shutdown.
 */
export const writeThenPress = <A, R>(
  steps: CrewWriteThenSteps<A, R>,
  scope: Scope.Scope,
  homeWrites: Semaphore.Semaphore,
): Effect.Effect<A, CrewCommandError, R> =>
  Effect.forkIn(
    Effect.gen(function* () {
      const named = steps.named;
      if (named !== undefined) {
        const detail = crewWriteRefusal(named.id, yield* named.homes, yield* named.recorded);
        if (detail !== null) return yield* new CrewCommandError({ reason: "wrong-state", detail });
      }
      const written = yield* steps.write;
      const listCrews = steps.listCrews ?? Effect.void;
      if (steps.takeBack === undefined || steps.presses.length === 0) yield* listCrews;
      for (const [index, command] of steps.presses.entries()) {
        const takeBack = index === 0 ? steps.takeBack : undefined;
        yield* steps.press(written, command).pipe(
          Effect.tapError(() =>
            takeBack === undefined ? Effect.void : Effect.ignore(takeBack(written)),
          ),
          Effect.ensuring(takeBack === undefined ? Effect.void : listCrews),
        );
      }
      return written;
    }).pipe(
      Semaphore.withPermits(homeWrites, 1),
      Effect.tapError(steps.ended),
      Effect.tap(() => steps.ended(null)),
    ),
    scope,
  ).pipe(Effect.flatMap(Fiber.join));
