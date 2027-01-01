import { expect, it } from "vite-plus/test";

import type { PlaceResources, PlaceRowRead } from "@t3tools/client-runtime/data/projections/place";
import { placeRowsFixtures } from "~/design/project-places.fixtures";

import {
  bandServiceRows,
  placeRowOf,
  placeSubPage,
  releaseRunSays,
  withContainersWhy,
  withTierStops,
  type BandServiceRow,
} from "./places.logic";

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (read === "reading" && row === undefined) return { kind: "reading" } as const; → if (row === undefined) return { kind: "reading" } as const;
it("SNL12: A place's Domains or Vault page waits only while the places are read and leads to the project once they are read without it; breaks: a link to a hidden or deleted place reads forever", () => {
  const listed = placeRowsFixtures.p2team.rows;
  expect(placeSubPage("reading", [], "p2team-production").kind).toBe("reading");
  expect(placeSubPage("known", listed, "p2team-production").kind).toBe("known");
  expect(placeSubPage("known", listed, "p2team-deleted").kind).toBe("missing");
  // A Git Stage has no Zerops project to read.
  expect(placeSubPage("known", listed, "p2team-stage").kind).toBe("missing");
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | cents: costs.get(service.serviceId), → cents: costs.get(service.serviceId) ?? 0,
it("SNL18: A place's page heads its services with each one's 30 days' cost and their total; a viewer Zerops refuses billing to sees no cost and no zero, while the services and their meters stay; breaks: a viewer without billing reads $0.00 beside every service, or the page names no cost", () => {
  const resources: PlaceResources = {
    kind: "known",
    services: [
      {
        serviceId: "app",
        hostname: "app",
        mark: "runtime",
        type: "Bun 1.2",
        stopped: false,
        scaling: "1 container",
        usage: {
          containers: 1,
          cores: { used: 0.1, limit: 1 },
          memoryGb: { used: 0.2, limit: 0.5 },
          diskGb: { used: 0.2, limit: 1 },
        },
      },
    ],
    total: {
      containers: 1,
      cores: { used: 0.1, limit: 1 },
      memoryGb: { used: 0.2, limit: 0.5 },
      diskGb: { used: 0.2, limit: 1 },
    },
  };
  const billed = bandServiceRows(resources, {
    kind: "read",
    totalCents: 1120,
    services: [{ serviceId: "app", name: "app", core: false, cents: 1120 }],
    otherCents: 0,
  });
  expect(billed.map(({ name, cents, usage }) => [name, cents, usage !== undefined])).toEqual([
    ["app", 1120, true],
  ]);
  const refused = bandServiceRows(resources, { kind: "unknown" });
  expect(refused.map(({ name, cents, usage }) => [name, cents, usage !== undefined])).toEqual([
    ["app", undefined, true],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | shown.has(service.serviceId) || service.cents === 0 → shown.has(service.serviceId)
it("SNL26: A place's core is a row of its band, after its services, only where it cost something; breaks: every band shows a free core, or a paid core's cost is missing from its band", () => {
  const resources: PlaceResources = {
    kind: "known",
    services: [
      {
        serviceId: "svc-api",
        hostname: "api",
        mark: "runtime",
        type: "Node.js 22",
        stopped: false,
        scaling: "1 container",
        usage: {
          containers: 1,
          cores: { used: 0.1, limit: 1 },
          memoryGb: { used: 0.2, limit: 1 },
          diskGb: { used: 1, limit: 5 },
        },
      },
    ],
    total: {
      containers: 1,
      cores: { used: 0.1, limit: 1 },
      memoryGb: { used: 0.2, limit: 1 },
      diskGb: { used: 1, limit: 5 },
    },
  };
  const spend = (coreCents: number) =>
    ({
      kind: "read",
      totalCents: 150 + coreCents,
      services: [
        { serviceId: "svc-api", name: "api", core: false, cents: 150 },
        { serviceId: "svc-core", name: "core", core: true, cents: coreCents },
      ],
      otherCents: 0,
    }) as const;
  const rows = (coreCents: number) =>
    bandServiceRows(resources, spend(coreCents)).map(({ serviceId, cents }) => [serviceId, cents]);
  expect(rows(0)).toEqual([["svc-api", 150]]);
  expect(rows(1000)).toEqual([
    ["svc-api", 150],
    ["svc-core", 1000],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | service.core ? "core" : "storage", → "core",
it("SNL29: A billed service the topology meters nothing for, other than the core, is a row of its band under the storage mark, and what no listed service holds is one Other row; breaks: a paid bucket reads as the project's core", () => {
  const usage = {
    containers: 1,
    cores: { used: 0.1, limit: 1 },
    memoryGb: { used: 0.2, limit: 1 },
    diskGb: { used: 1, limit: 5 },
  };
  const resources: PlaceResources = {
    kind: "known",
    services: [
      {
        serviceId: "svc-api",
        hostname: "api",
        mark: "runtime",
        type: "Node.js 22",
        stopped: false,
        scaling: "1 container",
        usage,
      },
    ],
    total: usage,
  };
  const rows = bandServiceRows(resources, {
    kind: "read",
    totalCents: 225,
    services: [
      { serviceId: "svc-api", name: "api", core: false, cents: 150 },
      { serviceId: "svc-core", name: "core", core: true, cents: 20 },
      { serviceId: "svc-files", name: "files", core: false, cents: 50 },
    ],
    otherCents: 5,
  });
  expect(rows.map(({ name, mark, cents }) => [name, mark, cents])).toEqual([
    ["api", "runtime", 150],
    ["core", "core", 20],
    ["files", "storage", 50],
    ["Other", "core", 5],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | rows.find(({ id, page }) => id === key && page !== undefined); → rows.find(({ id, page }) => id === key && page === undefined);
it("SNL32: A link that knows only a place's HQ environment opens that place's page, and its Addresses page on its Zerops project, at the place's own key, and a key that names no place with a page opens none; breaks: the menu's place link or a tile's \"Add an address\" lands on \"This place is not here\", or a Git Stage with no page opens one", () => {
  const rows = [
    { id: "env-production", page: "zerops-production" },
    { id: "env-git-stage", page: undefined },
  ] as unknown as ReadonlyArray<PlaceRowRead>;
  expect(placeRowOf(rows, "env-production").page).toBe("zerops-production");
  expect(placeRowOf(rows, "zerops-production").page).toBe("zerops-production");
  expect(placeRowOf(rows, "env-git-stage").row).toBeUndefined();
  expect(placeSubPage("known", rows, "env-production")).toMatchObject({
    kind: "known",
    projectId: "zerops-production",
  });
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | listed.has(stop.serviceId) → !listed.has(stop.serviceId)
it("SNL-TIERSTOP: A service HQ stopped because the place's setup no longer has it is said on its own row of the place's services, with why and whether it may be deleted, and one the list holds no row for gets a row; breaks: the stopped service is listed twice, or one whose use was not read is never offered for deletion", () => {
  const row = (name: string): BandServiceRow => ({
    serviceId: `svc-${name}`,
    name,
    mark: "runtime",
    kind: `${name} · Node.js 22`,
    stopped: false,
    scaling: "1 container",
    usage: undefined,
    cents: 30,
  });
  const rows = withTierStops(
    [row("app"), row("worker")],
    [
      {
        hostname: "worker",
        serviceId: "svc-worker",
        why: "No longer in the setup",
        deletable: true,
      },
      {
        hostname: "mailer",
        serviceId: "svc-mailer",
        why: "Rolled back to v0.1.1",
        deletable: false,
      },
    ],
  );
  expect(
    rows.map(({ name, stopped, cents, tierStop }) => [name, stopped, cents, tierStop]),
  ).toEqual([
    ["app", false, 30, undefined],
    ["worker", true, 30, { why: "No longer in the setup", deletable: true }],
    ["mailer", true, undefined, { why: "Rolled back to v0.1.1", deletable: false }],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (row.single !== true || row.scaling === undefined) return row; → if (row.scaling === undefined) return row;
it("SNL-CONTAINERS-WHY: Production's page says why beside a service that runs one container because its setup says so, and only the number of one that runs several, was set to one by a person or has no such line; breaks: nobody learns why the app runs one container, or a service on several reads a reason for one", () => {
  const row = (name: string, scaling: string, single: boolean): BandServiceRow => ({
    serviceId: `svc-${name}`,
    name,
    mark: "runtime",
    kind: undefined,
    stopped: false,
    scaling,
    single,
    usage: undefined,
    cents: undefined,
  });
  const because = "it keeps uploads on its own disk";
  const rows = [
    row("files", "1 container", true),
    row("moving", "1 of 1–4 containers", false),
    row("app", "1 container", true),
    row("old", "1 container", true),
    row("swapping", "2 containers", true),
  ];
  const said = [
    { service: "swapping", containers: "one", because },
    { service: "files", containers: "one", because },
    { service: "moving", containers: "one", because },
    { service: "app", containers: "several" },
  ];
  expect(withContainersWhy(rows, said).map(({ why }) => why)).toEqual([
    "1 container, because it keeps uploads on its own disk.",
    undefined,
    undefined,
    undefined,
    "1 container, because it keeps uploads on its own disk.",
  ]);
  expect(withContainersWhy(rows, undefined)).toEqual(rows);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | const failed = tone === "failed" && !over; → const failed = tone !== "ok" && !over;
// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (tone === "busy") → if (tone === "busy" && !rollback)
it("SNL-RELEASEROW: A release going out, or one whose end nobody knows, is not in red in Production's list, a failed one is until a newer one is live, and a roll back says it happened only once it is live; breaks: every release reads as a failure while it goes out, and a failed roll back reads as done", () => {
  const says = (release: Partial<Parameters<typeof releaseRunSays>[0]>) =>
    releaseRunSays(
      { verdict: "approved", standing: "live", word: "Live", line: "", ...release } as Parameters<
        typeof releaseRunSays
      >[0],
      { held: "1 change", by: "Anna" },
    );
  const failure = { last: true, over: false, failed: [], why: null };
  const over = { ...failure, over: true } as never;
  expect(says({ standing: "rolling", word: "Releasing" })).toEqual({
    words: "Releasing",
    failed: false,
  });
  expect(says({ standing: "not_known", word: "Deploy status unknown" }).failed).toBe(false);
  expect(says({ standing: "failed", word: "Deploy failed", failure: failure as never })).toEqual({
    words: "Deploy failed",
    failed: true,
  });
  expect(says({ standing: "failed", word: "Deploy failed", failure: over })).toEqual({
    words: "Didn't go live",
    failed: false,
  });
  expect(says({}).words).toBe("1 change");
  const back = { rollbackOf: "v1.0.3" };
  expect(says(back).words).toBe("Rolled back to v1.0.3 by Anna");
  expect(says({ ...back, standing: "rolling", word: "Rolling back" }).words).toBe(
    "Rolling back to v1.0.3 by Anna",
  );
  expect(says({ ...back, standing: "failed", word: "Deploy failed" })).toEqual({
    words: "Roll back to v1.0.3 by Anna · Deploy failed",
    failed: true,
  });
});
