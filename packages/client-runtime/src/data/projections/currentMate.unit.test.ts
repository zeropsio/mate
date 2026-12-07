import { expect, it } from "vite-plus/test";

import { currentMate, type CurrentMateCandidate } from "./currentMate.ts";

/** A project of four Mates; Ola is another project's Mate. */
const SKYE: CurrentMateCandidate = { projectId: "skye", environmentId: "env-skye" };
const DAG: CurrentMateCandidate = { projectId: "dag", environmentId: "env-dag" };
const JONA: CurrentMateCandidate = { projectId: "jona", environmentId: "env-jona" };
const AMOS: CurrentMateCandidate = { projectId: "amos", environmentId: undefined };
const PROJECT = [SKYE, DAG, JONA, AMOS];
const GROUP = [DAG, JONA];

interface Row {
  readonly row: string;
  readonly project: ReadonlyArray<CurrentMateCandidate>;
  readonly route: string | undefined;
  readonly visits: Readonly<Record<string, string>>;
  readonly mine: ReadonlyArray<string>;
  readonly current: string | undefined;
}

const answers = (rows: ReadonlyArray<Row>) =>
  rows.map(({ row, project, route, visits, mine }) => ({
    row,
    current: currentMate(project, route, visits, mine),
  }));
const expected = (rows: ReadonlyArray<Row>) => rows.map(({ row, current }) => ({ row, current }));

// witness: packages/client-runtime/src/data/projections/currentMate.ts | if (route !== undefined) return route; → if (route !== undefined) return lastOpened(project, visits) ?? route;
it("PJ220: A Mate page, its chat or its Mate settings, names its own Mate as the current one, whatever the person opened last; breaks: Amos's settings or Skye's chat offers the way back to Dag", () => {
  const rows: ReadonlyArray<Row> = [
    {
      row: "Skye's chat, Dag opened last",
      project: PROJECT,
      route: "skye",
      visits: {
        "env-skye:t1": "2026-12-07T10:00:00.000Z",
        "env-dag:t2": "2026-12-07T11:00:00.000Z",
      },
      mine: ["skye"],
      current: "skye",
    },
    {
      row: "E: Amos's Mate settings, Dag opened last",
      project: PROJECT,
      route: "amos",
      visits: { "env-dag:t2": "2026-12-07T11:00:00.000Z" },
      mine: ["dag"],
      current: "amos",
    },
    {
      row: "S04: a reader on a colleague's Mate settings",
      project: GROUP,
      route: "jona",
      visits: {},
      mine: [],
      current: "jona",
    },
  ];
  expect(answers(rows)).toEqual(expected(rows));
});

// witness: packages/client-runtime/src/data/projections/currentMate.ts | if (last === undefined || at > last.at) last = { projectId: mate.projectId, at }; → if (last === undefined || at < last.at) last = { projectId: mate.projectId, at };
it("PJ221: Off a Mate page, the current Mate is the project's Mate whose conversation this person opened last, ahead of their only own Mate, never another project's; breaks: the Board loses the Mate the person came from (B01, B03), or a reader who read a colleague's Mate is sent to their own (B06)", () => {
  const rows: ReadonlyArray<Row> = [
    {
      row: "B01: Board from Skye's chat, Dag their own and opened before",
      project: PROJECT,
      route: undefined,
      visits: {
        "env-dag:t2": "2026-12-07T09:00:00.000Z",
        "env-skye:t1": "2026-12-07T10:00:00.000Z",
        "env-skye:t3": "2026-12-07T08:00:00.000Z",
      },
      mine: ["dag"],
      current: "skye",
    },
    {
      row: "B03: Board through the project page, after Jona's chat; another project's Ola later",
      project: PROJECT,
      route: undefined,
      visits: {
        "env-dag:t2": "2026-12-07T09:00:00.000Z",
        "env-jona:t4": "2026-12-07T10:00:00.000Z",
        "env-ola:t9": "2026-12-07T12:00:00.000Z",
      },
      mine: ["dag", "jona"],
      current: "jona",
    },
    {
      row: "B06: a reader who read Dag's conversation",
      project: GROUP,
      route: undefined,
      visits: { "env-dag:t2": "2026-12-07T09:00:00.000Z" },
      mine: [],
      current: "dag",
    },
    {
      row: "P02/F right: a group of Dag and Jona, Dag opened last",
      project: GROUP,
      route: undefined,
      visits: {
        "env-jona:t4": "2026-12-07T09:00:00.000Z",
        "env-dag:t2": "2026-12-07T10:00:00.000Z",
      },
      mine: ["dag", "jona"],
      current: "dag",
    },
  ];
  expect(answers(rows)).toEqual(expected(rows));
});

// witness: packages/client-runtime/src/data/projections/currentMate.ts | return lastOpened(project, visits) ?? onlyOwnMate(mine); → return lastOpened(project, visits);
it("PJ222: A person who opened no conversation in the project has their only own Mate there as the current one, as the group's press opens it (M04); breaks: the Board of a project with one own Mate offers no way back to it", () => {
  const rows: ReadonlyArray<Row> = [
    {
      row: "M04: a group with exactly one own Mate",
      project: GROUP,
      route: undefined,
      visits: {},
      mine: ["jona"],
      current: "jona",
    },
    {
      row: "M04: only another project's conversation opened",
      project: GROUP,
      route: undefined,
      visits: { "env-ola:t9": "2026-12-07T12:00:00.000Z" },
      mine: ["dag"],
      current: "dag",
    },
  ];
  expect(answers(rows)).toEqual(expected(rows));
});

// witness: packages/client-runtime/src/data/projections/currentMate.ts | return mine.length === 1 ? mine[0] : undefined; → return mine.length >= 1 ? mine[0] : undefined;
it("PJ223: A person with no visit in the project and not exactly one own Mate there has no current Mate; breaks: a new device, a reader or a group of several Mates is handed a Mate nobody chose (B05, B06, P02)", () => {
  const rows: ReadonlyArray<Row> = [
    {
      row: "B05: a deep link on a new device, several own Mates",
      project: PROJECT,
      route: undefined,
      visits: {},
      mine: ["skye", "dag"],
      current: undefined,
    },
    {
      row: "B06: a reader who read no conversation",
      project: GROUP,
      route: undefined,
      visits: {},
      mine: [],
      current: undefined,
    },
    {
      row: "P02/F left: a group of Dag and Jona, both own, none opened",
      project: GROUP,
      route: undefined,
      visits: {},
      mine: ["dag", "jona"],
      current: undefined,
    },
  ];
  expect(answers(rows)).toEqual(expected(rows));
});
