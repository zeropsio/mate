import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { sqliteWithEngineTables } from "../../../engine/testing/fixtures.ts";
import { nextCrewId } from "../CrewHome.ts";
import {
  copyKeptCrewIds,
  crewOfVerb,
  crewWriteRefusal,
  shownCrewOf,
  takenCrewIds,
} from "./crewIds.ts";

// witness: apps/server/src/engine/store/ConversationRows.ts | SELECT conversation_id FROM engine_conversation WHERE conversation_id LIKE ${"crew/%"} → SELECT conversation_id FROM engine_event WHERE seq = 1 AND conversation_id LIKE ${"crew/%"}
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

// witness: apps/server/src/zerops/crew/engine/crewIds.ts | WHERE owner_id LIKE ${"crew/%"} AND state_json LIKE ${"%copy-kept:%"} → WHERE owner_id LIKE ${"crew/%"} AND state_json LIKE ${"%nothing%"}
it.effect(
  "CD-KEPTIDS: Every crew whose record names a kept copy is found at boot, in its events or only in the snapshot that replaced them, and no other crew; breaks: after a restart a removed crew's kept copy is shown to nobody",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const row = JSON.stringify({ row: { id: "copy-kept:bob" } });
      for (const [crew, snapshot, event] of [
        ["main", "{}", "{}"],
        ["crew2", "{}", row],
        ["crew3", row, "{}"],
      ] as const) {
        yield* sql`
          INSERT INTO engine_snapshot (owner_id, key, seq, state_json)
          VALUES (${`crew/${crew}`}, 'k', 1, ${snapshot})
        `;
        yield* sql`
          INSERT INTO engine_event (conversation_id, seq, type, v, at, command_id, payload_json)
          VALUES (${`crew/${crew}`}, 1, 'AttentionRaised', 1, 0, 'cmd', ${event})
        `;
      }
      expect((yield* copyKeptCrewIds).toSorted()).toEqual(["crew2", "crew3"]);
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

// witness: apps/server/src/zerops/crew/engine/crewIds.ts |       ? crew.asks.includes(verb.piece) →       ? false
it("CD-VERBCREW: A Mate's verb reaches the crew it names, whatever the others do; unnamed, an answer reaches the crew whose piece waits for it and a start sent on the crew whose start is held, else the crew at work, else the only crew; where several could be meant, or none has the name, it is told their names; breaks: the Mate's answer lands on the crew listed first and the crew that asked waits until the other's run ends", () => {
  const crew = (id: string, name: string, more: object = {}) => ({
    id,
    name,
    atWork: false,
    asks: [],
    startHeld: false,
    lacks: [],
    ...more,
  });
  const load = crew("main", "Load crew", { atWork: true });
  const build = crew("crew2", "Build crew", { atWork: true, asks: [2] });
  const idle = crew("crew3", "Docs crew", { startHeld: true });
  const tell = { verb: "tell", words: "Go on." } as const;
  const answer = { verb: "answer", piece: 2, words: "Done." } as const;
  const meant = (
    crews: Parameters<typeof crewOfVerb>[0],
    verb: Parameters<typeof crewOfVerb>[1],
  ) => {
    const of = crewOfVerb(crews, verb);
    return of.kind === "crew" ? of.id : of.kind;
  };
  expect([
    meant([load, build], { ...tell, crew: "build crew" }),
    meant([load, build], answer),
    meant([load, idle], { verb: "startAgain" }),
    meant([load, idle], { verb: "read" }),
    meant([idle], tell),
    meant([load, build], tell),
    meant([load, build], { ...tell, crew: "Other crew" }),
    meant([], tell),
  ]).toEqual(["crew2", "crew2", "crew3", "main", "crew3", "refused", "refused", "none"]);
  expect(crewOfVerb([load, build], tell)).toMatchObject({
    text: expect.stringContaining('"Load crew", "Build crew"'),
  });
});
