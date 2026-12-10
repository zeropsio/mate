/**
 * The `MateEngine` layer: its store and migrations on the server's SQLite, its actors, outbox,
 * live plane and pump.
 *
 * @module engine/layer
 */
import { liveEngineLayer } from "./live.ts";

export const engineLayer = liveEngineLayer();

/** The engine's migration chain on the shared file: the update snapshot names it by its tuple. */
export { ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID } from "./store/migrations.ts";
