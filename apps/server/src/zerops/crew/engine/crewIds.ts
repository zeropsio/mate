/**
 * Which crew ids a Mate has used: one rule for naming a new crew (`nextCrewId`) and for refusing
 * a write to a removed one. An id is taken while it has a home on disk or a record in the engine.
 *
 * A record is the crew owner's row in `engine_conversation`, which stays whatever its events
 * became: a refold prunes the early ones below its snapshot, so no event row proves a record.
 *
 * @module crew/engine/crewIds
 */
import { crewIdOfOwner } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** The crew ids the engine holds a record of. */
export const recordedCrewIds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly conversation_id: string }>`
    SELECT conversation_id FROM engine_conversation WHERE conversation_id LIKE ${"crew/%"}
  `;
  return new Set(rows.map((row) => crewIdOfOwner(row.conversation_id)));
});

/** Every id taken: a home, or a record. */
export const takenCrewIds = (homes: ReadonlyArray<string>) =>
  Effect.map(recordedCrewIds, (recorded) => new Set([...homes, ...recorded]));
