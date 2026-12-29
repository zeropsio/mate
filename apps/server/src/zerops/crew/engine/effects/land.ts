/**
 * `crew.land` (replay-safe): a checked copy landed on your tree as one squash
 * commit (`CrewIntegration.land`, unchanged: its anchor, its fast-forward, git's refusals).
 *
 * A landing's own evidence is its `Crew-Assignment:` trailer in the first-parent history of its base,
 * or of any branch but the copies' own where it names none (`landingEvidence`):
 * one landing per task, which HQ's squash merge carries onto main where a sha does not. Run again
 * after a crash, the handler first reads it; a landing that went through is adopted — the copy
 * moved to it as the landing would have and recorded, unless it holds other work by then, its
 * anchor dropped — and answered as already landed without asking the integration to land it again. A look that
 * fails leaves the answer to the landing, which looks again under its lock.
 *
 * @module zerops/crew/engine/effects/land
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { EffectOutcome } from "@t3tools/contracts";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import type { EffectRow } from "../../../../engine/outbox/EffectOutbox.ts";
import { CrewIntegration, type LandInput, type LandOutcome } from "../../CrewIntegration.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { CREW_EFFECT_KINDS, done, laneKey, payloadOf, settled } from "./shared.ts";

export interface LandPayload {
  readonly handle: string;
  readonly assignment: string;
  /** The task's title; its first line is the landing's subject. */
  readonly title: string;
  /** The copy's tip its check passed on: any other tip is refused `unchecked`. */
  readonly checkedTip?: string;
  /** The branch it lands into; absent: the branch your tree has checked out. */
  readonly base?: string;
}

export type LandValue = LandOutcome;

const inputOf = (row: EffectRow, payload: LandPayload): LandInput => ({
  ...laneKey(row, payload.handle),
  assignment: payload.assignment,
  title: payload.title,
  checkedTip: payload.checkedTip,
  base: payload.base,
});

export const makeLand = Effect.gen(function* () {
  const integration = yield* CrewIntegration;
  const workspace = yield* CrewWorkspace;
  const store = yield* CrewStore;

  /** Moves the copy to its landing, recorded; one that holds other work, or is gone, is left as it is. */
  const landedBefore = (row: EffectRow, payload: LandPayload, commit: string) =>
    Effect.gen(function* () {
      const key = laneKey(row, payload.handle);
      const lane = yield* store.requireLane(key.crew, key.handle);
      if (lane.lastLanding !== commit) {
        yield* workspace.adopt(key, { operation: row.effectId, landed: commit });
      }
      yield* integration.dropLandingAnchor(lane.host, payload.assignment);
      const value: LandValue = { _tag: "already-landed", commit };
      return value;
    });

  const adopt = (row: EffectRow) =>
    Effect.gen(function* () {
      const payload = payloadOf<LandPayload>(row);
      const { crew, handle } = laneKey(row, payload.handle);
      const { host } = yield* store.requireLane(crew, handle);
      const commit = yield* integration.landingEvidence(host, payload.assignment, payload.base);
      if (commit === null) return Option.none<EffectOutcome>();
      const value = yield* landedBefore(row, payload, commit);
      return Option.some<EffectOutcome>({ kind: "ok", value });
    }).pipe(Effect.orElseSucceed(() => Option.none<EffectOutcome>()));

  return {
    kind: CREW_EFFECT_KINDS.land,
    adopt,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const payload = payloadOf<LandPayload>(row);
          const outcome: LandValue = yield* integration.land(inputOf(row, payload));
          return done(
            outcome._tag === "already-landed"
              ? yield* landedBefore(row, payload, outcome.commit)
              : outcome,
          );
        }),
      ),
  } satisfies EffectHandler;
});
