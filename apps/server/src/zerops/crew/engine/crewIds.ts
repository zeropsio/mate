/**
 * Which crew ids a Mate has used: one rule for naming a new crew (`nextCrewId`) and for refusing
 * a write to a removed one; and which of its crews its own view follows (`shownCrewOf`). An id is taken while it has a home on disk or a record in the engine.
 *
 * A record is the crew owner's row in `engine_conversation`, which stays whatever its events
 * became: a refold prunes the early ones below its snapshot, so no event row proves a record.
 *
 * @module crew/engine/crewIds
 */
import { crewIdOfOwner, FIRST_CREW_ID } from "@t3tools/contracts";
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

/**
 * Why a write to a crew's home is refused: one naming a crew that has a record and no home names
 * a removed crew, whose id is never written again. A new crew's first write names none (the Mate
 * names it), so the record its own front makes as it boots refuses nothing. `null`: it is written.
 */
export const crewWriteRefusal = (
  named: string | undefined,
  homes: ReadonlyArray<string>,
  recorded: ReadonlySet<string>,
): string | null =>
  named !== undefined && !homes.includes(named) && recorded.has(named)
    ? "This crew was removed. A new crew gets an id of its own."
    : null;

/** A listed crew as the Mate's own view chooses among them. */
export interface ShownCrewChoice {
  readonly id: string;
  /** Its run is on, or starting. */
  readonly atWork: boolean;
  /** It was made (applied): a home written and never made is no crew yet. */
  readonly stands: boolean;
}

/**
 * The crew the Mate's own view follows (the crew feed naming none, its overview, its crew verbs):
 * the crew at work, else the first that stands, in the Mate's order; with none standing, the first
 * listed (a home never made, which says the Mate has no crew yet), else the Mate's first.
 */
export const shownCrewOf = (crews: ReadonlyArray<ShownCrewChoice>): string =>
  (crews.find((crew) => crew.atWork) ?? crews.find((crew) => crew.stands) ?? crews[0])?.id ??
  FIRST_CREW_ID;
