import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { sqliteWithEngineTables } from "../../../engine/testing/fixtures.ts";
import { nextCrewId } from "../CrewHome.ts";
import { takenCrewIds } from "./crewIds.ts";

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
