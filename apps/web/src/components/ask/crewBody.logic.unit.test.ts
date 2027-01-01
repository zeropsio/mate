import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewBodyRows } from "./crewBody.logic";
import { crewOnCard } from "./crewOnCard.logic";
import { crewRunCard } from "./crewRunCard.logic";

/** The fixture's crew on a plan whose pieces stand as given, each named by its id. */
const atWork = (
  pieces: ReadonlyArray<readonly [id: string, owner: string, state: CrewTask["state"]]>,
  /** What each at work does; `null` where it is not told. */
  doing: Readonly<Record<string, string | null>>,
) => {
  const base = crewSnapshotFixture();
  const [task] = base.board.tasks;
  return crewOnCard({
    proposal: null,
    pressed: false,
    copies: null,
    run: crewRunCard({
      key: "card-a",
      proposal: null,
      crew: crewSnapshotFixture({
        attention: [],
        board: {
          ...base.board,
          tasks: pieces.map(([id, owner, state], index) => ({
            ...task!,
            id,
            number: index + 1,
            title: id,
            owner,
            state,
            dependsOn: [],
          })),
        },
        run: { ...base.run!, ask: "card-a", state: "running" },
      }),
      report: null,
      answered: new Set(),
      working: new Set(Object.keys(doing)),
      doing: Object.fromEntries(
        Object.entries(doing).map(([handle, words]) => [handle, { words, since: null }]),
      ),
      mateName: "Fen",
      viewer: { kind: "runs" },
      ready: true,
      stops: true,
      draftHeld: null,
      meter: "plan",
      plan: "your Claude plan",
      nowMs: Date.parse("2026-09-27T10:00:00.000Z"),
      clock: "24-hour",
      opensChanges: true,
      openLogins: [],
    }),
    short: null,
    removed: false,
    endedWhen: null,
    mateName: "Fen",
  })!;
};

// witness: apps/web/src/components/ask/crewBody.logic.ts |     const row = chosen.get(id) ?? free.shift(); →     const row = free.shift() ?? chosen.get(id);
it("AK-CREWROWS: A crew at its task is a row for each who works, saying what they do at this moment, its lead by name while it is at no piece, and the rest of its plan is behind them; as a piece ends its builder's next one takes the place it left and the rows stay as many; breaks: a card that lists the whole plan or moves its rows each time a piece ends, or says who works and not what they do", () => {
  const begins = atWork(
    [
      ["grid", "backend", "working"],
      ["filters", "frontend", "working"],
      ["prices", "backend", "queued"],
      ["zoom", "frontend", "queued"],
      ["sort", "backend", "queued"],
    ],
    { backend: "Editing grid.ts", frontend: "Thinking", lead: "Reading the plan" },
  );
  const first = crewBodyRows(begins, []);
  const goesOn = atWork(
    [
      ["grid", "backend", "working"],
      ["filters", "frontend", "landed"],
      ["prices", "backend", "queued"],
      ["zoom", "frontend", "working"],
      ["sort", "backend", "queued"],
    ],
    { backend: "Running the tests", frontend: "Editing zoom.ts", lead: "Reading the plan" },
  );
  const then = crewBodyRows(goesOn, first.places);
  const said = ({ rows, rest }: typeof first) => ({
    rows: rows.map(({ title, says }) => [title, says]),
    rest: rest.map(({ title }) => title),
  });
  expect([said(first), said(then)]).toEqual([
    {
      rows: [
        ["grid", "Editing grid.ts"],
        ["filters", "Thinking"],
        ["Lead", "Reading the plan"],
      ],
      rest: ["prices", "zoom", "sort"],
    },
    {
      rows: [
        ["grid", "Running the tests"],
        ["zoom", "Editing zoom.ts"],
        ["Lead", "Reading the plan"],
      ],
      rest: ["prices", "sort", "filters"],
    },
  ]);
});

// witness: apps/web/src/components/ask/crewBody.logic.ts | faces.find((face) => face.handle === at)?.name → undefined
it("AK-CREWNAMED: A row whose crewmate's step is not told says their name there; breaks: every row of a crew at work says the same one word", () => {
  const pieces = [
    ["grid", "backend", "working"],
    ["filters", "frontend", "working"],
  ] as const;
  const { rows } = crewBodyRows(
    atWork([...pieces], { backend: null, frontend: "Editing filters.ts" }),
    [],
  );
  expect(rows.slice(0, 2).map(({ says }) => says)).toEqual(["Backend", "Editing filters.ts"]);
});
