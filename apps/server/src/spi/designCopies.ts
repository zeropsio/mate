/**
 * Each conversation draws a design in its own copy of it: before words go to a conversation's
 * agent, the engine asks the designs to make its copy of every design they name. A service of its
 * own, since the engine hands words to the drivers and the designs read the drivers' events:
 * neither reaches the other. It imports nothing but packages.
 */
import type { Principal } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

export interface DesignCopiesAnswer {
  /**
   * Before `words` reach the agent of `conversation`, steered into its running turn or not: its
   * copy of each design they name stands; answers the words naming each copy where they named the
   * design, with what the designs kept to tell it, and `said`, run once the agent took them: until
   * then what they kept stays kept, for the next words.
   */
  readonly beforeWords: (
    conversation: string,
    words: string,
    steer: boolean,
    /** Whose words they are: the run's principal, or who steers; undefined where not known. */
    whose: Principal | undefined,
  ) => Effect.Effect<{ readonly text: string; readonly said: Effect.Effect<void> }>;
}

export class DesignCopies extends Context.Service<
  DesignCopies,
  {
    /** The designs' answer, while they run; undefined: none, words go as they are. */
    readonly answer: Effect.Effect<DesignCopiesAnswer | undefined>;
    /** The designs answer while the scope holds. */
    readonly answering: (answer: DesignCopiesAnswer) => Effect.Effect<void, never, Scope.Scope>;
  }
>()("t3/spi/designCopies") {}

export const layer = Layer.effect(
  DesignCopies,
  Effect.map(Ref.make<DesignCopiesAnswer | undefined>(undefined), (current) =>
    DesignCopies.of({
      answer: Ref.get(current),
      answering: (answer) =>
        Effect.asVoid(
          Effect.acquireRelease(Ref.set(current, answer), () => Ref.set(current, undefined)),
        ),
    }),
  ),
);
