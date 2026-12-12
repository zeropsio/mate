import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { sqliteWithEngineTables } from "../../../engine/testing/fixtures.ts";
import { nextCrewId } from "../CrewHome.ts";
import { crewWriteRefusal, shownCrewOf, takenCrewIds } from "./crewIds.ts";

// witness: apps/server/src/zerops/crew/engine/crewIds.ts | SELECT conversation_id FROM engine_conversation WHERE conversation_id LIKE ${"crew/%"} → SELECT conversation_id FROM engine_event WHERE seq = 1 AND conversation_id LIKE ${"crew/%"}
it.effect(
  "CD-CREWIDTAKEN: A new crew's id skips every crew the engine holds a record of, a removed crew whose early events a refold pruned included; breaks: Create crew is handed a removed crew's id and refused on it every time",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      for (const [crew, head] of [
        ["main", 40],
        ["crew4", 1195],
        ["crew5", 855],
      ] as const) {
        yield* sql`
          INSERT INTO engine_conversation (conversation_id, owner_kind, head_seq, updated_at)
          VALUES (${`crew/${crew}`}, 'crew', ${head}, 0)
        `;
        // A record's events from its last snapshot on: seq 1 pruned away.
        yield* sql`
          INSERT INTO engine_event (conversation_id, seq, type, v, at, command_id, payload_json)
          VALUES (${`crew/${crew}`}, ${head}, 'ObservedUpTo', 1, 0, 'cmd', '{}')
        `;
      }
      // The removed crew4 has no home; crew2 and crew3 have homes and no record yet.
      expect(nextCrewId(yield* takenCrewIds(["main", "crew2", "crew3"]))).toBe("crew6");
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/crew/engine/crewIds.ts | named !== undefined && !homes.includes(named) && recorded.has(named) → !homes.includes(named ?? "") && recorded.has(named ?? "crew6")
it("CD-CREWWRITE: A write naming a crew with a record and no home is refused as a removed crew's; a new crew's first write names none and is written though its booting front has just recorded its id, and a crew with a home is written; breaks: Create crew refuses its own fresh id as a removed crew's", () => {
  const recorded = new Set(["main", "crew4", "crew6"]);
  const homes = ["main"];
  expect([
    crewWriteRefusal("crew4", homes, recorded),
    crewWriteRefusal(undefined, homes, recorded),
    crewWriteRefusal("main", homes, recorded),
  ]).toEqual(["This crew was removed. A new crew gets an id of its own.", null, null]);
});

// witness: apps/server/src/zerops/crew/engine/crewIds.ts | (crews.find((crew) => crew.atWork) ?? crews.find((crew) => crew.stands) ?? crews[0])?.id ?? → (crews.find((crew) => crew.atWork) ?? crews[0])?.id ??
it("CD-SHOWNCREW: The crew a Mate's view follows is its crew at work, else its first that stands, never a home written and never made ahead of it; with none standing it is the first listed, and with none listed the Mate's first; breaks: a refused Create crew's home becomes the Mate's crew, its cards say it has no crew and its Board offers none", () => {
  // A Mate's crews as found live: crew4 a home whose Create was refused, crew5 made and idle.
  const ghost = { id: "crew4", atWork: false, stands: false };
  const made = { id: "crew5", atWork: false, stands: true };
  expect([
    shownCrewOf([ghost, made]),
    shownCrewOf([made, { id: "crew6", atWork: true, stands: true }]),
    shownCrewOf([ghost]),
    shownCrewOf([]),
  ]).toEqual(["crew5", "crew6", "crew4", "main"]);
});
