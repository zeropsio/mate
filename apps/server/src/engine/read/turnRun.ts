/**
 * The run a provider turn belongs to, as the engine's tables hold it: the run whose own turn it is,
 * or the run a turn filed beside another run's own is filed under (`engine_filed_turn`).
 *
 * @module engine/read/turnRun
 */
import * as Effect from "effect/Effect";

import { Runs } from "../store/Runs.ts";

/**
 * One run holds a turn: a message that went into a filed turn takes its row from the run it was
 * filed under. A message that joined a running turn shares its driver's id with that turn's run:
 * the latest answers.
 */
export const turnRun = (providerTurnId: string) =>
  Effect.gen(function* () {
    const runStore = yield* Runs;
    const [row] = yield* runStore.forProviderTurn(providerTurnId);
    return row;
  });
