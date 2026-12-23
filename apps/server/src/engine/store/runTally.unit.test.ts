import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { sqliteWithEngineTables } from "../testing/fixtures.ts";
import { makeRecords } from "../wire/records.ts";
import { EMPTY_TALLY, tallied, tallyText, type RunTally, type TalliedItem } from "./runTally.ts";

const call = (id: string, seq: number, by: string, body: unknown): TalliedItem => ({
  item_id: id,
  kind: "call",
  state: "open",
  by_json: JSON.stringify({ kind: by }),
  body_json: JSON.stringify(body),
  opened_seq: seq,
});

const fold = (changes: ReadonlyArray<readonly [TalliedItem | undefined, TalliedItem]>): RunTally =>
  changes.reduce((tally, [before, after]) => tallied(tally, before, after).tally, EMPTY_TALLY);

describe("runTally", () => {
  // witness: apps/server/src/engine/store/runTally.ts | if (was !== undefined) next = withContribution(next, was, -1); → if (was !== undefined) next = next;
  it("ES-RUN-TALLY: A run's card counts each of its own calls once by its step and tool, and the files its edits name as they stand after every change, never its helpers' calls; breaks: a call updated while it runs counts twice, or an edit that moved to another file counts both", () => {
    const editA = call("edit", 2, "mate", { step: "edit", shows: { path: "src/a.ts" } });
    const editB = {
      ...editA,
      body_json: JSON.stringify({ step: "edit", shows: { changes: [{ filePath: "src/b.ts" }] } }),
    };
    const grep = call("grep", 3, "mate", { step: "tool", tool: { name: "grep" } });
    const grepDone = {
      ...grep,
      state: "closed",
      body_json: JSON.stringify({ step: "tool", tool: { name: "grep" }, result: "3 lines" }),
    };
    const helpers = call("helper", 4, "helper", { step: "command" });
    const tally = fold([
      [undefined, editA],
      [undefined, grep],
      [undefined, helpers],
      [editA, editB],
      [grep, grepDone],
    ]);
    expect(tally.items).toBe(3);
    expect(tally.lastItemSeq).toBe(4);
    expect(tally.calls).toEqual({ edit: 1, tool: 1 });
    expect(tally.tools).toEqual({ grep: 1 });
    expect(tally.editPaths).toEqual({ "src/b.ts": 1 });
    expect(tally.unnamedEdits).toBe(0);
  });

  // witness: apps/server/src/engine/store/runTally.ts | return `${design}\u0000${page[1] === "screen" ? (query.get("screen") ?? "") : ""}`; → return `${design}\u0000`;
  it("ES-DESIGN-LOOKS: A run's card counts its looks in the browser at the Mate's own designs by the screens they showed, each screen once however often it was looked at, and a look at the app's own page is no look at a design; breaks: a run that looked at Home and the Bag says it looked at one screen, or counts the app's pages as screens", () => {
    const look = (id: string, seq: number, input: string) =>
      call(id, seq, "mate", { step: "mcp", tool: { name: "zerops_browser" }, input });
    const page = (screen: string) =>
      `{"url":"http://127.0.0.1:4100/api/mate/design/screen?design=app/design/checkout&screen=${screen}"}`;
    const tally = fold([
      [undefined, look("a", 2, page("home.html"))],
      [undefined, look("b", 3, page("cart.html"))],
      [undefined, look("c", 4, page("home.html"))],
      [undefined, look("d", 5, '{"url":"https://app-1a2b-3000.prg1.zerops.app/bag"}')],
    ]);
    expect(tally.tools).toEqual({ zerops_browser: 4 });
    expect(tally.designLooks).toEqual({
      "app/design/checkout\u0000home.html": 2,
      "app/design/checkout\u0000cart.html": 1,
    });
  });

  // witness: apps/server/src/engine/store/runTally.ts | if (item.kind === "call" && by !== "helper" && item.state !== "declined") { → if (item.kind === "call" && by !== "helper") {
  it('ES-RUN-DECLINED: A run\'s card counts no call the person declined, though it was counted while it waited on them; breaks: a run whose one command was refused reads "1 command"', () => {
    const command = call("command", 2, "mate", { step: "command" });
    const asked = fold([[undefined, command]]);
    expect(asked.calls).toEqual({ command: 1 });
    expect(tallied(asked, command, { ...command, state: "declined" }).tally.calls).toEqual({});
  });

  // witness: apps/server/src/engine/store/runTally.ts | const { cards: _read, ...current } = tally; → const { ...current } = tally;
  it("ES-RUN-CARDS: A run's kept closed cards go with the next change of any of its items, and each change moves the revision they were kept at; breaks: a run whose call ended after its cards were kept opens on the call still running", () => {
    const grep = call("grep", 3, "mate", { step: "tool", tool: { name: "grep" } });
    const grepDone = { ...grep, state: "closed" };
    const kept = { ...fold([[undefined, grep]]), cards: { items: [], more: false, failed: [] } };
    expect(kept.rev).toBe(1);
    const next = tallied(kept, grep, grepDone).tally;
    expect(next.cards).toBeUndefined();
    expect(next.rev).toBe(2);
  });

  // witness: apps/server/src/engine/wire/records.ts | WHERE run_id = ${runId} AND COALESCE(json_extract(tally_json, '$.rev'), 0) = ${rev} → WHERE run_id = ${runId}
  it.effect(
    "ES-RUN-CARDS-KEPT: A run's closed cards are kept only at the revision they were read at, and read back as they were kept; breaks: cards read before a call ended are kept after it ended and drawn instead of its end",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const records = yield* makeRecords;
        yield* sql`
          INSERT INTO engine_run_tally (run_id, conversation_id, tally_json)
          VALUES ('r1', 'mate', ${tallyText({ ...EMPTY_TALLY, rev: 2 })})
        `;
        const cards = { items: [{ id: "i1" }], more: false, failed: ["zerops_deploy"] };
        yield* records.keepCards("r1", 1, cards);
        expect((yield* records.keptCards(["r1"])).get("r1")).toEqual({ rev: 2, cards: undefined });
        yield* records.keepCards("r1", 2, cards);
        expect((yield* records.keptCards(["r1"])).get("r1")).toEqual({ rev: 2, cards });
      }).pipe(Effect.provide(sqliteWithEngineTables)),
  );
});
