import type { EffectId } from "@t3tools/contracts";
import type { SubscribeUpdateChanges } from "./subscribeChanges.ts";
import type * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";

export interface UpdateIdleFacts {
  readonly idle: boolean;
  readonly blockers: ReadonlyArray<string>;
}

/** The engine's idle proof: its own blockers and the provider threads it leaves to the restart. */
export interface EngineIdleFacts extends UpdateIdleFacts {
  /**
   * The provider threads whose open turn the restart cuts: one that only waits on its person is
   * asked again by message, and an unresponsive one is continued. Neither their live sessions nor
   * their resume cursors hold an update; an unresponsive run's own blocker still holds one that is
   * not forced.
   */
  readonly leftToRestart: ReadonlySet<string>;
}

/**
 * What of the crew's own sends an update holds back: nothing, its reports to the Mate, or also
 * its crewmates' next turns.
 */
export type CrewHold = "none" | "reports" | "crew";

/** The engine owns admission and proves its own state; the updater joins external process facts. */
export interface MateUpdateDrain {
  /** Holds that much of the crew's own sends until the update passes; narrowed, the rest goes. */
  readonly hold: (what: Exclude<CrewHold, "none">) => Effect.Effect<void>;
  /** The hold ends (the update called off, or a drain that does not hold): the turns it held go. */
  readonly release: Effect.Effect<void>;
  /** The effects the hold keeps back now (a crewmate's next turn, a report to the Mate), and each change of them. */
  readonly held: {
    readonly effects: Effect.Effect<ReadonlyArray<EffectId>>;
    readonly changes: Stream.Stream<void>;
  };
  readonly begin: Effect.Effect<void>;
  readonly cancel: Effect.Effect<void>;
  readonly facts: Effect.Effect<EngineIdleFacts>;
  readonly changes: Stream.Stream<void>;
  readonly subscribeChanges?: SubscribeUpdateChanges;
  /**
   * Closes idle native sessions and persists their final resume bindings, keeping admission shut.
   * Forced, the proof reads past the overridable blockers (forcedUpdateFacts), so the sessions they
   * name close too.
   */
  readonly quiesce: (input: { readonly force: boolean }) => Effect.Effect<UpdateIdleFacts>;
  /** The final idle proof is under way: a person's answer is refused from now on. */
  readonly seal: Effect.Effect<void>;
  /** A final idle proof that did not hold: a person's answer is taken again. */
  readonly unseal: Effect.Effect<void>;
  /** When the Mate's last turn ended (epoch ms), of any conversation; absent before one has. */
  readonly lastTurnEndedAt?: Effect.Effect<number | undefined>;
}
