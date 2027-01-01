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

// witness: apps/web/src/components/ask/crewBody.logic.ts |     if (row !== undefined && working.has(id)) return { row, held: true }; →     if (row !== undefined) return { row, held: true };
it("AK-CREWROWS: A crew at its task is a row for each who is at a piece, saying what they do at this moment, and none for its lead while anyone builds; the next three pieces stand under them and the rest is folded; as a piece ends its builder's next one takes the place it left and the rows stay as many; breaks: a card that lists the whole plan or moves its rows each time a piece ends, says who works and not what they do, or gains and loses a row each time its lead has a word for a builder", () => {
  const begins = atWork(
    [
      ["grid", "backend", "working"],
      ["filters", "frontend", "working"],
      ["prices", "backend", "queued"],
      ["zoom", "frontend", "queued"],
      ["sort", "backend", "queued"],
      ["badges", "frontend", "queued"],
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
      ["badges", "frontend", "queued"],
    ],
    { backend: "Running the tests", frontend: "Editing zoom.ts", lead: "Reading the plan" },
  );
  const then = crewBodyRows(goesOn, first.places);
  const titles = (rows: typeof first.rows) => rows.map(({ title }) => title);
  const said = ({ rows, next, later, over }: typeof first) => ({
    rows: rows.map(({ title, says }) => [title, says]),
    next: titles(next),
    folded: titles([...later, ...over]),
  });
  expect([said(first), said(then)]).toEqual([
    {
      rows: [
        ["grid", "Editing grid.ts"],
        ["filters", "Thinking"],
      ],
      next: ["prices", "zoom", "sort"],
      folded: ["badges"],
    },
    {
      rows: [
        ["grid", "Running the tests"],
        ["zoom", "Editing zoom.ts"],
      ],
      next: ["prices", "sort", "badges"],
      folded: ["filters"],
    },
  ]);
});

// witness: apps/web/src/components/ask/crewBody.logic.ts |   for (const row of waiting) if (!has.has(row.id)) put(row, places.length < room); →   for (const row of waiting) if (!has.has(row.id)) put(row, places.length > room);
it("AK-CREWPLACES: A piece being checked has a place of its own beside its builder's next one, and a finished piece keeps its place until someone starts the next; breaks: a card that hides what is being checked, or grows shorter each time a piece ends", () => {
  const checked = crewBodyRows(
    atWork(
      [
        ["grid", "backend", "review"],
        ["filters", "frontend", "working"],
        ["prices", "backend", "working"],
        ["zoom", "frontend", "queued"],
      ],
      { backend: "Editing prices.ts", frontend: "Thinking" },
    ),
    [],
  );
  const ended = crewBodyRows(
    atWork(
      [
        ["grid", "backend", "landed"],
        ["filters", "frontend", "landed"],
        ["prices", "backend", "landed"],
        ["zoom", "frontend", "landed"],
      ],
      { lead: "Reading what came in" },
    ),
    checked.places,
  );
  const titles = ({ rows }: typeof checked) => rows.map(({ title }) => title);
  expect([titles(checked), ended.rows.length]).toEqual([["filters", "prices", "grid"], 3]);
});

// witness: apps/web/src/components/ask/crewBody.logic.ts |     if (!has.has(row.id) && !whose.has(row.who)) put(row, room > places.length); →     if (!has.has(row.id) && !whose.has(row.who)) put(row, room < places.length);
it("AK-CREWSTARTS: A crew that starts stands as tall as it will work: a builder who has not begun holds their place with their first piece; breaks: a card that shrinks after Accept and grows a row for every builder who starts", () => {
  const pieces = (grid: CrewTask["state"], filters: CrewTask["state"]) =>
    [
      ["grid", "backend", grid],
      ["prices", "backend", "queued"],
      ["filters", "frontend", filters],
      ["zoom", "frontend", "queued"],
    ] as const;
  const starts = crewBodyRows(atWork([...pieces("working", "queued")], { backend: null }), []);
  const works = crewBodyRows(
    atWork([...pieces("working", "working")], { backend: null, frontend: null }),
    starts.places,
  );
  const said = ({ rows }: typeof starts) => rows.map(({ title, works }) => [title, works]);
  expect([said(starts), said(works)]).toEqual([
    [
      ["grid", true],
      ["filters", false],
    ],
    [
      ["grid", true],
      ["filters", true],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | pulse?.kind !== "still" && → pulse?.kind === "still" &&
it("AK-CREWCHECKS: While a built piece's checks run with nobody's turn on, its builder's face works and its row says it is checked; breaks: the whole card is grey, as if the crew stood still", () => {
  const crew = atWork([["built", "backend", "merging"]], {});
  const { rows } = crewBodyRows(crew, []);
  const faces = crew.seats.flatMap((seat) =>
    seat.faces.filter((face) => face.corner === "working"),
  );
  expect({
    rows: rows.map(({ id, who, works, checks }) => ({ id, who, works, checks })),
    faces: faces.map(({ handle }) => handle),
  }).toEqual({
    rows: [{ id: "built", who: "backend", works: true, checks: true }],
    faces: ["backend"],
  });
});

// witness: apps/web/src/components/ask/crewBody.logic.ts |             who: leads ? lead.handle : null, →             who: null,
it("AK-CREWPLANS: While a crew plans, its row is its lead's, between two of the lead's turns too; breaks: the lead's face and name go as its turn ends and come back with the next, and the word jumps to their place", () => {
  const rows = (doing: Readonly<Record<string, string | null>>) =>
    crewBodyRows(atWork([], doing), []).rows.map(({ id, who, title }) => ({ id, who, title }));
  const planning = [{ id: "who:lead", who: "lead", title: "Planning" }];
  expect([rows({ lead: "Reading the plan" }), rows({})]).toEqual([planning, planning]);
});
