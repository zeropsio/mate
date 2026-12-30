/**
 * The engine's own migration track, recorded in `engine_migrations`, never in V1's
 * `effect_sql_migrations`: the two chains never interleave.
 *
 * @module engine/store/migrations
 */
import * as Effect from "effect/Effect";
import * as Migrator from "effect/sql/Migrator";

import { refuseNewerState } from "../../persistence/NewerState.ts";
import { bootStep, withMigrationProgress } from "../../spi/serverCommandReadiness.ts";

import Migration0001 from "./Migrations/0001_EngineCore.ts";
import Migration0002 from "./Migrations/0002_EngineWakeArming.ts";
import Migration0003 from "./Migrations/0003_EngineEffectSettling.ts";
import Migration0004 from "./Migrations/0004_EngineWakeRetry.ts";
import Migration0005 from "./Migrations/0005_EngineConversationAgent.ts";
import Migration0006 from "./Migrations/0006_EngineItemData.ts";
import Migration0007 from "./Migrations/0007_EngineWire.ts";
import Migration0008 from "./Migrations/0008_EngineOwners.ts";
import Migration0009 from "./Migrations/0009_EngineCrewTask.ts";
import Migration0010 from "./Migrations/0010_EngineCrewMemory.ts";
import Migration0011 from "./Migrations/0011_EngineCrewLog.ts";
import Migration0012 from "./Migrations/0012_EnginePageHeight.ts";
import Migration0013 from "./Migrations/0013_EngineViewLookups.ts";
import Migration0014 from "./Migrations/0014_EngineTaskTake.ts";
import Migration0015 from "./Migrations/0015_EngineRunTally.ts";
import Migration0016 from "./Migrations/0016_EngineWorkMessage.ts";
import Migration0017 from "./Migrations/0017_EngineItemFrom.ts";
import Migration0018 from "./Migrations/0018_EngineSnapshot.ts";
import Migration0019 from "./Migrations/0019_EngineRunAgent.ts";
import Migration0020 from "./Migrations/0020_EngineFiledTurn.ts";
import Migration0021 from "./Migrations/0021_EngineRunAbout.ts";
import Migration0022 from "./Migrations/0022_EngineUnnamedStart.ts";
import Migration0023 from "./Migrations/0023_EngineRunSent.ts";
import Migration0024 from "./Migrations/0024_EngineTakeNumber.ts";
import Migration0025 from "./Migrations/0025_EngineRequestKey.ts";

export const ENGINE_MIGRATIONS_TABLE = "engine_migrations";

const migrations = {
  "1_EngineCore": Migration0001,
  "2_EngineWakeArming": Migration0002,
  "3_EngineEffectSettling": Migration0003,
  "4_EngineWakeRetry": Migration0004,
  "5_EngineConversationAgent": Migration0005,
  "6_EngineItemData": Migration0006,
  "7_EngineWire": Migration0007,
  "8_EngineOwners": Migration0008,
  "9_EngineCrewTask": Migration0009,
  "10_EngineCrewMemory": Migration0010,
  "11_EngineCrewLog": Migration0011,
  "12_EnginePageHeight": Migration0012,
  "13_EngineViewLookups": Migration0013,
  "14_EngineTaskTake": Migration0014,
  "15_EngineRunTally": Migration0015,
  "16_EngineWorkMessage": Migration0016,
  "17_EngineItemFrom": Migration0017,
  "18_EngineSnapshot": Migration0018,
  "19_EngineRunAgent": Migration0019,
  "20_EngineFiledTurn": Migration0020,
  "21_EngineRunAbout": Migration0021,
  "22_EngineUnnamedStart": Migration0022,
  "23_EngineRunSent": Migration0023,
  "24_EngineTakeNumber": Migration0024,
  "25_EngineRequestKey": Migration0025,
} as const;

/** The highest engine migration this server knows. */
export const KNOWN_ENGINE_MIGRATION_ID = Math.max(
  ...Object.keys(migrations).map((key) => Number.parseInt(key, 10)),
);

const run = Migrator.make({});

/** Refuses state written by a newer version, then runs the engine's pending migrations; returns the ones it ran as `[id, name]`. */
export const runEngineMigrations = Effect.fn("runEngineMigrations")(function* () {
  yield* refuseNewerState(ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID);
  return yield* bootStep(
    "engine.migrations",
    run({
      loader: Migrator.fromRecord(
        Object.fromEntries(
          Object.entries(migrations).map(([key, migration]) => [
            key,
            withMigrationProgress(migration),
          ]),
        ),
      ),
      table: ENGINE_MIGRATIONS_TABLE,
    }),
  );
});
