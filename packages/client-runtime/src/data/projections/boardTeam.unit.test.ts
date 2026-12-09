import { expect, it } from "vite-plus/test";

import {
  boardTeamOf,
  boardWhoseOf,
  type TeamChangeRow,
  type TeamTaskRow,
  type WhoseChangeRow,
  type WhoseTaskRow,
} from "./work/boardTeam.ts";

const person = (id: string, name: string) => ({ kind: "person" as const, person: { id, name } });
const NAMES: Record<string, string> = { u1: "Karel", u2: "Ales", u3: "Hana" };
const facts = {
  viewerId: "u1",
  personName: (userId: string) => NAMES[userId],
  mates: new Map([
    ["p-hana", { name: "Lark", owner: "u3", automated: false }],
    ["p-ales", { name: "Pim", owner: "u2", automated: false }],
    ["p-pool", { name: "Sol", owner: null, automated: true }],
  ]),
  stopped: false,
};
const task = (fields: Partial<TeamTaskRow>): TeamTaskRow => ({
  lane: "progress",
  state: null,
  holder: null,
  title: "A task",
  origin: { putter: null },
  change: null,
  ...fields,
});
const change = (projectId: string, fields: Partial<TeamChangeRow>): TeamChangeRow => ({
  numberLabel: "#7",
  pull: { mateProjectId: projectId },
  ...fields,
});

// witness: packages/client-runtime/src/data/projections/work/boardTeam.ts |     waitOn(personOf(row.rowState)); →     add(personOf(row.rowState));
it("PJ343: A person's entry on the team line counts the rows waiting on them, task and change rows alike, said as on you in the warning ink to the reader and by name to anyone else; breaks: the reader's own waits read as a colleague's, or a Draft waiting on them is not counted", () => {
  const team = boardTeamOf(
    [
      task({ state: { s: "asks", of: person("u1", "Karel") } }),
      task({ state: { s: "waits", of: person("u2", "Ales") } }),
      task({ lane: "history", state: { s: "waits", of: person("u2", "Ales") } }),
    ],
    [
      change("p-hana", { rowState: { s: "accept", of: person("u1", "Karel"), merges: false } }),
      change("p-hana", { rowState: { s: "merge", of: person("u2", "Ales") } }),
    ],
    facts,
  );
  expect(
    team
      .filter((entry) => entry.kind === "person")
      .map(({ name, words, tone }) => [name, words, tone]),
  ).toEqual([
    ["Karel", "2 wait on you", "warning"],
    ["Ales", "2 wait on Ales", "neutral"],
    ["Hana", "free", "neutral"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/boardTeam.ts |     if (row.rowState?.s === "working") on(row.pull.mateProjectId, row.numberLabel, owner, null); →     if (row.rowState?.s === "checking") on(row.pull.mateProjectId, row.numberLabel, owner, null);
it("PJ344: A person nothing waits on says what their Mate is working on, and free where it works on nothing; breaks: the team line says a person's Mate is free while it works on a change", () => {
  const team = boardTeamOf(
    [
      task({
        state: { s: "working" },
        holder: { kind: "pool", projectId: "p-pool", name: "Sol" },
        change: { said: "#24" },
      }),
    ],
    [
      change("p-hana", { rowState: { s: "working" } }),
      change("p-ales", { rowState: { s: "taken" } }),
    ],
    facts,
  );
  expect(team.map(({ name, words }) => [name, words])).toEqual([
    ["Ales", "free"],
    ["Hana", "Lark on #7"],
    ["Sol", "on #24"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/boardTeam.ts |     if (holder !== null && (row.state?.s === "working" || holder.kind === "pool")) →     if (holder !== null && row.state?.s === "working")
it("PJ345: Each automated Mate stands on the team line after the people and says the task it holds, working on it or asking about it, and free only while it holds none; breaks: the Board says a Mate is free while HQ will hand it nothing, so a queued task looks stuck for no reason", () => {
  const pool = { kind: "pool" as const, projectId: "p-pool", name: "Sol" };
  const asking = boardTeamOf(
    [
      task({
        state: { s: "asks", of: person("u1", "Karel") },
        holder: pool,
        change: { said: "#24" },
      }),
    ],
    [],
    facts,
  );
  expect(asking.at(-1)).toMatchObject({ kind: "mate", name: "Sol", words: "on #24", busy: true });
  expect(boardTeamOf([], [], facts)).toEqual([
    { kind: "mate", projectId: "p-pool", name: "Sol", words: "free", tone: "neutral", busy: false },
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/boardTeam.ts |       words: facts.stopped ? "stopped" : working === undefined ? "free" : `on ${working}`, →       words: working === undefined ? "free" : `on ${working}`,
it("PJ348: An automated Mate says stopped on the team line while the organization is out of credit, the task it holds included, in the failed ink and with its face asleep; breaks: the team line says a Mate is on a task or free while Zerops has stopped it", () => {
  const team = boardTeamOf(
    [task({ state: { s: "working" }, holder: { kind: "pool", projectId: "p-pool", name: "Sol" } })],
    [],
    { ...facts, stopped: true },
  );
  expect(team.at(-1)).toEqual({
    kind: "mate",
    projectId: "p-pool",
    name: "Sol",
    words: "stopped",
    tone: "danger",
    busy: false,
  });
});

// witness: packages/client-runtime/src/data/projections/work/boardTeam.ts |       (change !== null && keys.has(change)); →       false;
it("PJ346: Pressing a person on the team line shows the rows they asked, the rows their Mate does and the rows that wait on them, in every phase, a task and the change it became together; breaks: the Board shown for one person hides the task a Draft of their Mate came from, or shows a colleague's row", () => {
  const owners: Record<string, string> = { "p-ales": "u2", "p-hana": "u3" };
  const whose = (id: string, fields: Partial<WhoseTaskRow>): WhoseTaskRow => ({
    id,
    state: null,
    holder: null,
    origin: { putter: "u3" },
    change: null,
    ...fields,
  });
  const pull = (projectId: string, number: number, fields: Partial<WhoseChangeRow> = {}) => ({
    rowState: undefined,
    pull: { mateProjectId: projectId, repository: "app", number },
    ...fields,
  });
  const keys = boardWhoseOf(
    [
      whose("asked", { origin: { putter: "u2" } }),
      whose("made", { change: { work: { repo: "app", number: 7 } } }),
      whose("waits", { state: { s: "waits", of: person("u2", "Ales") } }),
      whose("other", {}),
    ],
    [
      pull("p-ales", 7),
      pull("p-hana", 8, { rowState: { s: "accept", of: person("u2", "Ales"), merges: false } }),
      pull("p-hana", 9),
    ],
    "u2",
    (projectId) => owners[projectId] ?? null,
  );
  expect([...keys].toSorted()).toEqual(
    ["c:app:7", "c:app:8", "t:asked", "t:made", "t:waits"].toSorted(),
  );
});
