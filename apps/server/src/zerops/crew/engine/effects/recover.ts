/**
 * `crew.recover` (replay-safe): after a self-deploy, a container replacement,
 * or whenever a copy's directory is missing, a host's copies brought back from their branches and
 * set up again, or what was lost named. The crew owner decides when to thaw the host.
 *
 * The landings that must still be in your tree come with the effect (`landings`): the engine
 * keeps its tasks, not the git core's tables. One that no branch but the copies' own has in its
 * first-parent history is named and no copy comes back, as `recover` itself does for a lost branch or lost work.
 *
 * A copy brought back writes no commit. Run again after a crash, `recover` finds a copy its
 * earlier attempt re-added already there and does not add it twice, but cannot tell it from one
 * that never left, so a re-run (`attempt` > 1) sets up every copy whose setup it did not run:
 * a setup is safe to run again, a copy left without one is not.
 *
 * A deploy may put a new container on the host meanwhile: the whole recovery holds to the container it
 * began in, and one overtaken writes nothing more there and starts again on the new one.
 *
 * @module zerops/crew/engine/effects/recover
 */
import { crewIdOfOwner } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { CrewChecks, type CheckOutcome } from "../../CrewChecks.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { CrewShell } from "../../CrewShell.ts";
import { CrewWorkspace, type RecoverOutcome } from "../../CrewWorkspace.ts";
import { CREW_EFFECT_KINDS, done, laneKey, payloadOf, settled } from "./shared.ts";

interface RecoverSpec {
  readonly handle: string;
  readonly setup?: string;
  readonly crewPort?: number;
  readonly env?: Readonly<Record<string, string>>;
}

export interface RecoverPayload {
  readonly host: string;
  /** Every writer whose copy lives on the host. */
  readonly specs: ReadonlyArray<RecoverSpec>;
  /** Every landing from the host's copies that must still be there, with the branch it went into. */
  readonly landings: ReadonlyArray<{
    readonly assignment: string;
    readonly title: string;
    readonly base?: string | null;
  }>;
}

export type RecoverValue =
  | RecoverOutcome
  /** Landings no longer in your tree's history: nothing was brought back. */
  | {
      readonly _tag: "landings-lost";
      readonly landings: ReadonlyArray<{ readonly assignment: string; readonly title: string }>;
    };

export const makeRecover = Effect.gen(function* () {
  const workspace = yield* CrewWorkspace;
  const integration = yield* CrewIntegration;
  const checks = yield* CrewChecks;
  const shell = yield* CrewShell;

  return {
    kind: CREW_EFFECT_KINDS.recover,
    run: (row) => {
      const payload = payloadOf<RecoverPayload>(row);
      const recovering = Effect.gen(function* () {
        const lost = yield* Effect.filter(payload.landings, ({ assignment, base }) =>
          Effect.gen(function* () {
            const landed = yield* integration.landingEvidence(payload.host, assignment, base);
            if (landed !== null) return false;
            return (yield* integration.landingEvidence(payload.host, assignment)) === null;
          }),
        );
        if (lost.length > 0) {
          return done({ _tag: "landings-lost", landings: lost } satisfies RecoverValue);
        }
        const specs = payload.specs.map((spec) => ({
          ...spec,
          crew: laneKey(row, spec.handle).crew,
          host: payload.host,
        }));
        const recovered = yield* workspace.recover(
          payload.host,
          crewIdOfOwner(row.conversationId),
          specs,
        );
        if (recovered._tag !== "recovered" || row.attempt <= 1) {
          return done(recovered satisfies RecoverValue);
        }
        const setups: Record<string, CheckOutcome> = { ...recovered.setups };
        for (const spec of specs) {
          if (spec.setup === undefined || setups[spec.handle] !== undefined) continue;
          // Git can't read this copy: it did not come back, and its sweep says so.
          if (recovered.unread.includes(spec.handle)) continue;
          setups[spec.handle] = yield* checks.run({
            host: payload.host,
            lane: laneKey(row, spec.handle),
            kind: "setup",
            command: spec.setup,
            crewPort: spec.crewPort,
            env: spec.env,
          });
        }
        return done({ ...recovered, setups } satisfies RecoverValue);
      });
      return settled(shell.onOneContainer(payload.host, recovering));
    },
  } satisfies EffectHandler;
});
