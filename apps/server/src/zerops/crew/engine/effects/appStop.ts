/**
 * `crew.app.stop` (replay-safe): a crewmate's own app stopped with everything
 * it started — its supervisor's runtime entry removed, its process group stopped, and whatever
 * listens on its crew port from its copy (`CrewApp.stop`).
 *
 * A stopped app's evidence is no such entry, or without a supervisor that answers, its pidfile
 * gone or naming no live process: a re-run after a crash that finds it so signals nothing and
 * answers stopped.
 *
 * @module zerops/crew/engine/effects/appStop
 */
import * as Effect from "effect/Effect";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { CrewApp, type AppStatus, type AppStop } from "../../CrewApp.ts";
import { CREW_EFFECT_KINDS, done, laneKey, payloadOf, settled } from "./shared.ts";

export type AppStopPayload = Omit<AppStop, "crew" | "handle"> & { readonly handle: string };

export type AppStopValue = AppStatus;

export const makeAppStop = Effect.gen(function* () {
  const app = yield* CrewApp;
  return {
    kind: CREW_EFFECT_KINDS.appStop,
    run: (row) =>
      settled(
        Effect.map(
          app.stop({
            ...payloadOf<AppStopPayload>(row),
            ...laneKey(row, payloadOf<AppStopPayload>(row).handle),
          }),
          (status) => done(status satisfies AppStopValue),
        ),
      ),
  } satisfies EffectHandler;
});
