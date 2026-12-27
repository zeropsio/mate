// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type {
  PlaceAddresses,
  PlaceResources,
  PlaceRowRead,
} from "@t3tools/client-runtime/data/projections/place";
import { legacyStateElement, stateElement } from "~/design/mount";
import { ProjectHome } from "~/design/project-home.flow";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import place from "~/design/project-place.flow";
import { placeRowsFixtures } from "~/design/project-places.fixtures";
import { usePlaceSheet } from "~/zerops/placeSheet";

import {
  bandServiceRows,
  placeParts,
  placeRowOf,
  placeSubPage,
  withContainersWhy,
  withTierStops,
  type BandServiceRow,
} from "./places.logic";

/** Places of the kettle project as its owner sees them, with the press of `press` after. */
async function kettlePlaces(press: (container: HTMLElement) => Promise<void>) {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const { props, evidence, route } = projectHomeFixtures["places-kettle"];
    await act(() => {
      root.render(legacyStateElement(createElement(ProjectHome, props), evidence, route));
    });
    await press(container);
    return props.groupId;
  } finally {
    usePlaceSheet.getState().close();
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
}

// witness: apps/web/src/components/settingsNext/places/PlacesSection.tsx | onAdd={offers.addStage ? () => openAddStage(groupId) : undefined} → onAdd={!offers.addStage ? () => openAddStage(groupId) : undefined}
it("SNL2: Places offers Stage setup only to people who can change the project structure.", async () => {
  let offered = false;
  await kettlePlaces(async (container) => {
    offered = container.querySelector('[data-place-row="stage"] button') !== null;
  });
  expect(offered).toBe(true);
});

// witness: apps/web/src/components/settingsNext/places/PlacesSection.tsx | onAdd={offers.addStage ? () => openAddStage(groupId) : undefined} → onAdd={offers.addStage ? () => openAddStage("") : undefined}
it("SNL30: Add a Stage asks for that project's Stage sheet over Places, and Places stays open behind it; breaks: the press opens another project's sheet, or leaves Places", async () => {
  let asked: unknown;
  let stays = false;
  const groupId = await kettlePlaces(async (container) => {
    const placesTab = container.querySelector("[data-settings-places]");
    const addStage = container.querySelector<HTMLButtonElement>('[data-place-row="stage"] button');
    await act(() => addStage?.click());
    asked = usePlaceSheet.getState().asked;
    stays = placesTab !== null && container.querySelector("[data-settings-places]") === placesTab;
  });
  expect(asked).toEqual({ groupId, place: "stage" });
  expect(stays).toBe(true);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (read === "reading" && row === undefined) return { kind: "reading" } as const; → if (row === undefined) return { kind: "reading" } as const;
it("SNL12: A place's Addresses or Vault page waits only while the places are read and says the place is not here once they are read without it; breaks: a link to a hidden or deleted place reads forever", () => {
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

// witness: apps/web/src/components/settingsNext/ResourceMeters.tsx | <Meter className="w-full" label={figures} tone={meter.tone} value={meter.fraction} /> → <Meter className="w-full" label={figures} tone={meter.tone} value={meter.fraction} />{figures}
it("SNL25: A place's service is one row of its mark, name, scaling, three bare meters under one CPU, RAM and Disk head and its cost; its numbers wait in the meters' tooltips and the whole row opens the service on Zerops; breaks: a row prints its numbers again, the head repeats per service, or a row opens nothing", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(place, "nursery-place-production"));
  const app = container.querySelector('[data-place-service="app"]');
  expect(container.querySelectorAll("[data-place-services-head]").length).toBe(1);
  expect(app?.tagName).toBe("A");
  expect(app?.getAttribute("href")).toContain("app");
  expect(app?.querySelector('[role="meter"][aria-label="RAM 0.21 of 0.5 GB"]')).not.toBeNull();
  expect(app?.textContent).not.toContain("0.21");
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

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (address.state === "off") continue; → if (address.state === "pending") continue;
it("SNL-PARTS: A place's addresses stand by part, each part once with every address it answers at: a stopped part wears the stopped mark and word, an address says its own state only while it does not answer yet, and a part whose Zerops address is off lists no address; breaks: a part with six domains is six rows, a stopped part reads as running, or the host of an address that is off is offered as a link", () => {
  const address = (
    service: string,
    host: string,
    over: Partial<PlaceAddresses["addresses"][number]> = {},
  ): PlaceAddresses["addresses"][number] => ({
    service,
    serviceId: `svc-${service}`,
    port: 3000,
    url: `https://${host}`,
    host,
    ownDomain: false,
    state: "live",
    answers: "serves",
    open: true,
    ...over,
  });
  const waiting = { open: false, state: "pending", ownDomain: true } as const;
  const parts = placeParts({
    addresses: [
      address("app", "shop.example", { ownDomain: true }),
      address("app", "www.shop.example", waiting),
      address("app", "app-1.zerops.app"),
      address("worker", "worker-1.zerops.app", { answers: "stopped", open: false }),
      address("status", "status-1.zerops.app", { open: false, state: "pending" }),
      address("api", "api-1.zerops.app", { open: false, state: "off" }),
    ],
    domains: [
      { domainName: "shop.example", face: "live" },
      { domainName: "www.shop.example", face: "dns" },
    ] as unknown as PlaceAddresses["domains"],
  });
  expect(
    parts.map(({ name, mark, words, lines, off }) => [
      name,
      mark,
      words,
      lines.map(({ host, standing, waiting }) => [host, standing?.word, waiting !== undefined]),
      off,
    ]),
  ).toEqual([
    [
      "app",
      "running",
      undefined,
      [
        ["shop.example", undefined, false],
        ["www.shop.example", "Waiting for your DNS", true],
        ["app-1.zerops.app", undefined, false],
      ],
      false,
    ],
    ["worker", "stopped", "Stopped", [["worker-1.zerops.app", undefined, false]], false],
    ["status", "running", undefined, [["status-1.zerops.app", "Turning on", false]], false],
    ["api", "running", undefined, [], true],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | address.host.startsWith(`${domainName}/`) → false
it("SNL-PARTSPATH: An address on a path of a domain that waits for its records says so, and the domain lists its records once, at its first address; breaks: an API on /api of a new domain says only that it is being added, with no record to add anywhere", () => {
  const at = (service: string, host: string) => ({
    service,
    serviceId: `svc-${service}`,
    port: 3000,
    url: `https://${host}`,
    host,
    ownDomain: true,
    state: "pending" as const,
    answers: "serves" as const,
    open: false,
  });
  const domains = [
    { domainName: "shop.example", face: "dns" },
  ] as unknown as PlaceAddresses["domains"];
  const lines = (addresses: PlaceAddresses["addresses"]) =>
    placeParts({ addresses, domains }).flatMap((part) =>
      part.lines.map(({ host, standing, waiting }) => [
        host,
        standing?.word,
        waiting !== undefined,
      ]),
    );
  expect(lines([at("api", "shop.example/api")])).toEqual([
    ["shop.example/api", "Waiting for your DNS", true],
  ]);
  expect(lines([at("app", "shop.example"), at("api", "shop.example/api")])).toEqual([
    ["shop.example", "Waiting for your DNS", true],
    ["shop.example/api", "Waiting for your DNS", false],
  ]);
  expect(lines([at("other", "shop.example.org")])).toEqual([["shop.example.org", "Adding", false]]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | readers.includes(service) → readers.includes("")
it("SNL-PARTSLACK: On a Stage that misses a value, a service that reads it is marked so, and restarting once it was given, while its other services keep their mark; breaks: a green dot stands beside a web that answers 503", () => {
  const address = (service: string) => ({
    service,
    serviceId: `svc-${service}`,
    port: 3000,
    url: `https://${service}.zerops.app`,
    host: `${service}.zerops.app`,
    ownDomain: false,
    state: "live" as const,
    answers: "serves" as const,
    open: true,
  });
  const marks = (restarting: boolean) =>
    placeParts(
      { addresses: [address("web"), address("docs")], domains: [] },
      {
        missing: [
          {
            id: "shared:SMTP_KEY",
            key: "SMTP_KEY",
            scope: "shared",
            holder: null,
            readers: ["web"],
          },
        ],
        restarting,
      },
    ).map(({ mark, words }) => [mark, words]);
  expect(marks(false)).toEqual([
    ["unknown", "Missing a value"],
    ["running", undefined],
  ]);
  expect(marks(true)[0]).toEqual(["busy", "Restarting"]);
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
