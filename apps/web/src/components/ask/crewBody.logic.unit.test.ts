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

const titles = (rows: ReturnType<typeof crewBodyRows>["rows"]) => rows.map(({ title }) => title);

// witness: apps/web/src/components/ask/crewBody.logic.ts |   const room = Math.max(1, builders + NEXT_SHOWN - rows.length); →   const room = NEXT_SHOWN;
it("AK-CREWROWS: A crew's rows are who is at a piece or asks and what is being checked, with what they do at this moment, and none for its lead while the plan has pieces left; a piece that ends stands with what is done, and the next pieces take the room it left, so the card is as tall with one at work as with all of them; breaks: a finished piece among those being worked on, or a card that grows and shrinks each time a piece ends or its lead has a word for a builder", () => {
  const said = ({ rows, next, later, over }: ReturnType<typeof crewBodyRows>) => ({
    rows: rows.map(({ title, says }) => [title, says]),
    next: titles(next),
    later: titles(later),
    over: titles(over),
  });
  const plan = (grid: CrewTask["state"], filters: CrewTask["state"], zoom: CrewTask["state"]) =>
    [
      ["grid", "backend", grid],
      ["filters", "frontend", filters],
      ["zoom", "frontend", zoom],
      ["prices", "backend", "queued"],
      ["sort", "backend", "queued"],
      ["badges", "frontend", "queued"],
      ["maps", "frontend", "queued"],
      ["icons", "backend", "queued"],
    ] as const;
  const at = (...given: Parameters<typeof atWork>) => said(crewBodyRows(atWork(...given)));
  expect([
    at(plan("working", "working", "queued"), {
      backend: "Editing grid.ts",
      frontend: "Thinking",
      lead: "Reading the plan",
    }),
    at(plan("working", "landed", "queued"), { backend: "Running the tests" }),
    at(plan("landed", "landed", "queued"), { lead: "Reading what came in" }),
    at(plan("review", "landed", "working"), { frontend: "Editing zoom.ts" }),
  ]).toEqual([
    {
      rows: [
        ["grid", "Editing grid.ts"],
        ["filters", "Thinking"],
      ],
      next: ["zoom", "prices", "sort", "badges"],
      later: ["maps", "icons"],
      over: [],
    },
    {
      rows: [["grid", "Running the tests"]],
      next: ["zoom", "prices", "sort", "badges", "maps"],
      later: ["icons"],
      over: ["filters"],
    },
    {
      rows: [],
      next: ["zoom", "prices", "sort", "badges", "maps", "icons"],
      later: [],
      over: ["grid", "filters"],
    },
    {
      rows: [
        ["grid", expect.any(String)],
        ["zoom", "Editing zoom.ts"],
      ],
      next: ["prices", "sort", "badges", "maps"],
      later: ["icons"],
      over: ["filters"],
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | pulse?.kind !== "still" && → pulse?.kind === "still" &&
it("AK-CREWCHECKS: While a built piece's checks run with nobody's turn on, its builder's face works and its row says it is checked; breaks: the whole card is grey, as if the crew stood still", () => {
  const crew = atWork([["built", "backend", "merging"]], {});
  const { rows } = crewBodyRows(crew);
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

// witness: apps/web/src/components/ask/crewBody.logic.ts |   const step = run === null ? wraps : (run.steps[run.at] ?? run.label); →   const step = run === null ? undefined : (run.steps[run.at] ?? run.label);
it("AK-CREWPLANS: While a crew plans, and once every piece is in, its one row is its lead's, between two of the lead's turns too; breaks: the card folds up as the lead's turn ends and opens again with the next", () => {
  const rows = (
    pieces: Parameters<typeof atWork>[0],
    doing: Readonly<Record<string, string | null>>,
  ) => crewBodyRows(atWork(pieces, doing)).rows.map(({ id, who, title }) => ({ id, who, title }));
  const step = (title: string) => [{ id: "step", who: "lead", title }];
  const landed = [["grid", "backend", "landed"]] as const;
  expect([
    rows([], { lead: "Reading the plan" }),
    rows([], {}),
    rows(landed, { lead: "Reading what came in" }),
    rows(landed, {}),
  ]).toEqual([step("Planning"), step("Planning"), step("Wrapping up"), step("Wrapping up")]);
});

// witness: apps/web/src/components/ask/crewBody.logic.ts |       next: planned.map((row) => ({ ...row, rests: false })), →       next: crew.pieces.map(pieceRow),
it("AK-CREWACCEPT: A later plan that waits for its Accept lists only what it proposes, what is already in stands with what is done; breaks: a finished piece among those the reader is asked to accept", () => {
  const { rows, next, over } = crewBodyRows(
    atWork(
      [
        ["grid", "backend", "landed"],
        ["zoom", "frontend", "proposed"],
      ],
      {},
    ),
  );
  expect([titles(rows), titles(next), titles(over)]).toEqual([[], ["zoom"], ["grid"]]);
});
