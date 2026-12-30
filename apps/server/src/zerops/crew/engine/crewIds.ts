/**
 * Which crew ids a Mate has used: one rule for naming a new crew (`nextCrewId`) and for refusing
 * a write to a removed one; which of its crews its own view follows (`shownCrewOf`), and which one
 * a verb of its Mate's means (`crewOfVerb`). An id is taken while it has a home on disk or a record in the engine.
 *
 * A record is the crew owner's row in `engine_conversation`, which stays whatever its events
 * became: a refold prunes the early ones below its snapshot, so no event row proves a record.
 *
 * @module crew/engine/crewIds
 */
import { crewIdOfOwner, FIRST_CREW_ID } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { CrewMateVerb } from "../crewSeams.ts";

/** The crew ids the engine holds a record of. */
export const recordedCrewIds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly conversation_id: string }>`
    SELECT conversation_id FROM engine_conversation WHERE conversation_id LIKE ${"crew/%"}
  `;
  return new Set(rows.map((row) => crewIdOfOwner(row.conversation_id)));
});

/** A kept copy or a Board delivery can outlive the crew's home. */
export const crewIdsToRecover = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly conversation_id: string }>`
    SELECT owner_id AS conversation_id FROM engine_snapshot
    WHERE owner_id LIKE ${"crew/%"} AND state_json LIKE ${"%copy-kept:%"}
    UNION
    SELECT conversation_id FROM engine_event
    WHERE conversation_id LIKE ${"crew/%"} AND type = 'AttentionRaised'
      AND payload_json LIKE ${"%copy-kept:%"}
    UNION
    SELECT owner_conversation_id FROM engine_wake
    WHERE kind = 'task-word' AND state = 'armed'
    UNION
    SELECT conversation_id FROM engine_effect
    WHERE kind = 'crew.taskProgress' AND state IN ('pending', 'running', 'settling')
  `;
  return rows.map((row) => crewIdOfOwner(row.conversation_id));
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
 * The crew the Mate's own view follows (the crew feed naming none, its overview):
 * the crew at work, else the first that stands, in the Mate's order; with none standing, the first
 * listed (a home never made, which says the Mate has no crew yet), else the Mate's first.
 */
export const shownCrewOf = (crews: ReadonlyArray<ShownCrewChoice>): string =>
  (crews.find((crew) => crew.atWork) ?? crews.find((crew) => crew.stands) ?? crews[0])?.id ??
  FIRST_CREW_ID;

/** A crew that stands, as a verb of its Mate's is routed among them. */
export interface VerbCrew {
  readonly id: string;
  readonly name: string;
  readonly atWork: boolean;
  /** The seats it needs before it takes a task that stand empty. */
  readonly lacks: ReadonlyArray<"lead" | "builder">;
  /** The numbers of its pieces that wait for the Mate. */
  readonly asks: ReadonlyArray<number>;
  /** Its start waits for the Mate to clear a copy. */
  readonly startHeld: boolean;
}

/** The crew a verb means; `none`: no crew of the Mate stands. */
export type CrewOfVerb =
  | { readonly kind: "crew"; readonly id: string }
  | { readonly kind: "refused"; readonly text: string }
  | { readonly kind: "none" };

/**
 * Which of the Mate's crews its verb means: the one it names, whatever the others do; unnamed, the
 * one that waits for just this verb (an answer, a start sent on), else the crew at work, else the
 * Mate's only crew. Where that leaves several, the Mate is asked to name one: a verb never lands on
 * a crew by its place in the list.
 */
export const crewOfVerb = (crews: ReadonlyArray<VerbCrew>, verb: CrewMateVerb): CrewOfVerb => {
  if (crews.length === 0) return { kind: "none" };
  const waitsFor = (crew: VerbCrew) =>
    verb.verb === "answer"
      ? crew.asks.includes(verb.piece)
      : verb.verb === "startAgain"
        ? crew.startHeld
        : false;
  const called = verb.crew?.trim().toLowerCase();
  const among =
    called === undefined ? crews : crews.filter((crew) => crew.name.toLowerCase() === called);
  const names = crews.map((crew) => `"${crew.name}"`).join(", ");
  if (among.length === 0) {
    return { kind: "refused", text: `You have no crew named "${verb.crew}". Yours: ${names}.` };
  }
  const waiting = among.filter(waitsFor);
  const working = among.filter((crew) => crew.atWork);
  const left = waiting.length > 0 ? waiting : working.length > 0 ? working : among;
  // Crews of one name are told apart by nothing the Mate could say: the newest of them is meant.
  const meant = left.length === 1 || called !== undefined ? left.at(-1) : undefined;
  return meant === undefined
    ? {
        kind: "refused",
        text: `You have several crews (${names}): call it again with crew set to the one you mean.`,
      }
    : { kind: "crew", id: meant.id };
};
