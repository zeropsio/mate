import { expect, it } from "vite-plus/test";

import {
  servicesByPlace,
  type PlaceTableColumn,
  type PlaceTableService,
} from "./project/servicesByPlace.ts";

const service = (hostname: string, scaling?: string): PlaceTableService => ({
  hostname,
  type: "Node.js 22",
  computer: false,
  scaling,
});
const computer: PlaceTableService = {
  hostname: "zcp",
  type: undefined,
  computer: true,
  scaling: "1 container",
};
const place = (key: string, services: ReadonlyArray<PlaceTableService>): PlaceTableColumn => ({
  key,
  title: key,
  projects: [{ projectId: key, services }],
  onZerops: true,
  cost: { kind: "project", projectId: key },
});
const kinds = (table: ReturnType<typeof servicesByPlace>) =>
  table?.rows.map(({ key, cells }) => [
    key,
    cells.map((cell) => (cell.kind === "runs" ? cell.said : cell.kind)),
  ]);

// witness: packages/client-runtime/src/data/projections/project/servicesByPlace.ts | ...new Set([...input.application, ...runs.flat().map(({ hostname }) => hostname)]), → ...new Set([...runs.flat().map(({ hostname }) => hostname), ...input.application]),
it("PJ264: Services by place sets each service of the application in its order beside what Dev, each Stage and Production run of it, and a dash where a place runs none; breaks: a service Stage lacks reads as running there, or the rows lose the application's order", () => {
  const dev: PlaceTableColumn = {
    key: "dev",
    title: "Dev",
    projects: [{ projectId: "ada", services: [computer, service("webpool", "3 of 0–3")] }],
    onZerops: true,
    cost: { kind: "dev" },
  };
  const stage = place("stage", [service("api", "1 of 1–3"), service("web", "1 of 1–10")]);
  const production = place("production", [
    service("api", "2 of 2–6"),
    service("web", "1 container"),
    service("cache", "HA · 3"),
  ]);
  const table = servicesByPlace({
    application: ["web", "api", "cache"],
    columns: [dev, stage, production],
    mates: [],
  });
  expect(kinds(table)).toEqual([
    ["web", ["lacks", "1 of 1–10", "1 container"]],
    ["api", ["lacks", "1 of 1–3", "2 of 2–6"]],
    ["cache", ["lacks", "lacks", "HA · 3"]],
    ["webpool", ["3 of 0–3", "lacks", "lacks"]],
  ]);
  // One place running something has nothing to stand beside.
  expect(
    servicesByPlace({ application: ["web"], columns: [dev, place("stage", [])], mates: [] }),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/project/servicesByPlace.ts | column.projects.some((project) => servicesOf(project).length > 0), → column.projects.some((project) => servicesOf(project).some(({ computer }) => !computer)),
it("PJ265: Services by place gives each Mate in Dev its own row reading its computer, and a place with no Zerops project a column with nothing in it; breaks: a team whose Mates run only their computers loses the table, or a Git Stage reads as running a service", () => {
  const mates = ["rw", "dispo", "auto"];
  const table = servicesByPlace({
    application: ["api", "web"],
    columns: [
      {
        key: "dev",
        title: "Dev",
        projects: mates.map((projectId) => ({ projectId, services: [computer] })),
        onZerops: true,
        cost: { kind: "dev" },
      },
      { key: "git", title: "Stage", projects: [], onZerops: false, cost: undefined },
      place("production", [service("api", "1 of 1–10"), service("web", "1 of 1–10")]),
    ],
    mates: mates.map((projectId) => ({ projectId, name: projectId })),
  });
  expect(kinds(table)).toEqual([
    ["api", ["lacks", "lacks", "1 of 1–10"]],
    ["web", ["lacks", "lacks", "1 of 1–10"]],
    ["rw", ["Mate computer", "lacks", "lacks"]],
    ["dispo", ["Mate computer", "lacks", "lacks"]],
    ["auto", ["Mate computer", "lacks", "lacks"]],
  ]);
  expect(table?.columns.map(({ note }) => note)).toEqual([undefined, "Not on Zerops", undefined]);
});
