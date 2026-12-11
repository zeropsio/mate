/**
 * `crew.land` (replay-safe): a checked copy landed on your tree as one squash
 * commit (`CrewIntegration.land`, unchanged: its anchor, its fast-forward, git's refusals).
 *
 * A landing's own evidence is its `Crew-Assignment:` trailer in your tree's first-parent history:
 * one landing per task, which HQ's squash merge carries onto main where a sha does not. Run again
 * after a crash, the handler first reads it; a landing that went through is adopted — the copy
 * moved to it as the landing would have, its anchor dropped, the copy's last landing recorded —
 * and answered as already landed without asking the integration to land it again.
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

  const adopt = (row: EffectRow) =>
    Effect.gen(function* () {
      const payload = payloadOf<LandPayload>(row);
      const key = laneKey(row, payload.handle);
      const lane = yield* store.requireLane(key.crew, key.handle);
      const commit = yield* integration.landingEvidence(lane.host, payload.assignment);
      if (commit === null) return Option.none<EffectOutcome>();
      // The copy stands where the landing would have left it, recorded.
      if (lane.lastLanding !== commit) {
        yield* workspace.adopt(key, { operation: row.effectId, landed: commit });
      }
      yield* integration.dropLandingAnchor(lane.host, payload.assignment);
      const value: LandValue = { _tag: "already-landed", commit };
      return Option.some<EffectOutcome>({ kind: "ok", value });
    }).pipe(Effect.orElseSucceed(() => Option.none<EffectOutcome>()));

  return {
    kind: CREW_EFFECT_KINDS.land,
    adopt,
    run: (row) =>
      settled(
        Effect.map(integration.land(inputOf(row, payloadOf<LandPayload>(row))), (outcome) =>
          done(outcome satisfies LandValue),
        ),
      ),
  } satisfies EffectHandler;
});
