/**
 * `crew.app.probe` (replay-safe): whether a crewmate's app runs on its crew port from its copy,
 * whoever started it (`CrewApp.probe`). It reads, and starts or stops nothing.
 *
 * @module zerops/crew/engine/effects/appProbe
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { CrewApp, type AppStatus } from "../../CrewApp.ts";
import type { AppStopPayload } from "./appStop.ts";
import { CREW_EFFECT_KINDS, done, laneKey, payloadOf, settled } from "./shared.ts";

export type AppProbeValue = AppStatus;

export const makeAppProbe = Effect.gen(function* () {
  const app = yield* CrewApp;
  return {
    kind: CREW_EFFECT_KINDS.appProbe,
    run: (row) =>
      settled(
        Effect.map(
          app.probe({
            ...payloadOf<AppStopPayload>(row),
            ...laneKey(row, payloadOf<AppStopPayload>(row).handle),
          }),
          (status) => done(status satisfies AppProbeValue),
        ),
      ),
  } satisfies EffectHandler;
});
