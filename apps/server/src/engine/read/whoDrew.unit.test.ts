import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { whoDrew } from "./whoDrew.ts";

const s = (seconds: number) => 1_000_000_000 + seconds * 1_000;
const FOLDER = "/var/www/app-designs/design/kiln-days";
const MATE = { kind: "mate" };
const helper = (helperId: string) => ({ kind: "helper", helperId });

/** A conversation's run from its start to its end, in seconds. */
const run = (conversation: string, from: number, to: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
        principal_json, state, maintenance, queued_at, started_at, ended_at)
      VALUES (${`${conversation}/1`}, ${conversation}, 1, 1, 1, '{}', '{}', 'ended', 0, ${s(from)},
        ${s(from)}, ${s(to)})
    `;
  });
let items = 0;
/** An item of that run, by whom and since when. */
const item = (conversation: string, seconds: number, by: object, kind: string, body: object) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    items += 1;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${items}`}, ${conversation}, ${`${conversation}/1`}, ${kind}, 'open',
        ${JSON.stringify(by)}, ${JSON.stringify(body)}, ${items}, 1, ${s(seconds)})
    `;
  });

// witness: apps/server/src/engine/read/whoDrew.ts | AND json_extract(work.body_json, '$.work') = wrote.helper → AND json_extract(work.body_json, '$.work') = 'none'
it.effect(
  "RS-WHODREW: A design's file written after its run ended is of the conversation whose helper was at work then, by the helper whose call last named it, and a helper's own helper draws for the one that started it; breaks: a page Claude's helper drew in the background is nobody's",
  () =>
    Effect.gen(function* () {
      yield* run("asked", 0, 17);
      yield* run("quiet", 0, 17);
      const work = (name: string, endedAt?: number) => ({
        work: name,
        workKind: "helper",
        ...(endedAt === undefined ? {} : { endedAt: s(endedAt) }),
      });
      yield* item("quiet", 5, MATE, "work", work("done", 12));
      yield* item("asked", 5, MATE, "work", work("raku"));
      yield* item("asked", 6, MATE, "work", work("slip", 50));
      yield* item("asked", 8, helper("raku"), "work", work("under-raku"));
      const wrote = (seconds: number, by: object, step: string, input: string) =>
        item("asked", seconds, by, "call", { step, input });
      yield* wrote(30, helper("slip"), "edit", `Write ${FOLDER}/slip.html`);
      yield* wrote(31, helper("under-raku"), "command", `cd ${FOLDER} && cat > raku.html <<'EOF'`);
      yield* wrote(32, helper("slip"), "read", `Read ${FOLDER}/raku.html`);
      yield* wrote(45, helper("slip"), "edit", `Edit ${FOLDER}/raku.html`);
      const by = (file: string, seconds: number) =>
        Effect.map(whoDrew({ design: "kiln-days", file, at: s(seconds) }), (found) =>
          found.map((one) => [one.conversationId, one.helper]),
        );
      assert.deepStrictEqual(yield* by("slip.html", 30), [["asked", "slip"]]);
      assert.deepStrictEqual(yield* by("raku.html", 33), [["asked", "raku"]]);
      assert.deepStrictEqual(yield* by("oribe.html", 33), [["asked", undefined]]);
    }).pipe(Effect.provide(engineDatabase())),
);
