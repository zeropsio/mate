/**
 * When the crew's thread policy is installed: once, at boot for a Mate with an applied crew, else at
 * its first Apply. An agent's session holds the tools it opened with, so the sessions open at a
 * first Apply, the one that proposed the crew among them, have none of the crew's verbs: each closes
 * once at rest and its next run resumes with them.
 *
 * @module crew/engine/crewActivation
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

export interface CrewActivation {
  /** The Mate boots with an applied crew: no session is open yet. */
  readonly atBoot: Effect.Effect<void>;
  readonly atApply: Effect.Effect<void>;
}

export const crewActivation = (
  install: Effect.Effect<void>,
  replaceTools: (generation: number) => Effect.Effect<boolean>,
): CrewActivation => {
  let installed = false;
  const once = Effect.suspend(() =>
    installed
      ? Effect.succeed(false)
      : Effect.map(install, () => {
          installed = true;
          return true;
        }),
  );
  return {
    atBoot: Effect.asVoid(once),
    // The time as the generation: never one of the loader's small counts, so neither hides the other.
    atApply: Effect.flatMap(once, (first) =>
      first ? Effect.asVoid(Effect.flatMap(Clock.currentTimeMillis, replaceTools)) : Effect.void,
    ),
  };
};
