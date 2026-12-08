// @vitest-environment happy-dom

import { placeLine, productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import { draftModeRows, type DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { legacyStateElement, stateElement } from "~/design/mount";
import { ProjectHome } from "~/design/project-home.flow";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import places from "~/design/settings-places.flow";
import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { PlaceAddresses, ProjectTopologySnapshot } from "@t3tools/client-runtime/data";
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";

import {
  devServices,
  placeFirstAddresses,
  placeBands,
  placeOf,
  placeSubPage,
  placesDraftRead,
  placeResources,
  placesOffers,
  settingsPlaceRow,
} from "./places.logic";
import { resourceLine } from "../resources.logic";
import { PlaceResourceRows } from "./PlaceInformation";

const reader = { kind: "settings", canAdd: false } as const;

const production: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: "production",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | standing?.text ?? line.words.join(" · ") → line.words.join(" · ")
it("SNL1: Settings renders Production and Stage standing in the place owner's words.", () => {
  const recovering = productionStanding({
    chip: { state: "down" },
    inFlight: "v1.3.0",
    progress: "step 1 of 2",
  });
  expect(
    settingsPlaceRow(production, { projectId: "zerops-production", standing: recovering }),
  ).toMatchObject({ text: recovering.text, reason: recovering.byline });

  const staged = placeLine({ kind: "stage", addresses: [], standing: { kind: "setup" } }, reader);
  const stage = { ...production, kind: "stage", words: ["Not deployed yet"] } as const;
  expect(settingsPlaceRow(stage, { projectId: undefined, standing: staged }).text).toBe(
    staged?.text,
  );
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | addStage: structure && stageAvailable === true → addStage: stageAvailable === true
it("SNL2: Places offers Stage setup and Draft settings changes only to people who can change the project structure.", () => {
  const drafts: DraftModeRows = { rows: [], newWorkStart: "ask", switch: undefined };

  expect(placesOffers({ structure: true, stageAvailable: true, drafts })).toEqual({
    addStage: true,
    changeDrafts: true,
  });
  expect(placesOffers({ structure: false, stageAvailable: true, drafts })).toEqual({
    addStage: false,
    changeDrafts: false,
  });
  expect(placesOffers({ structure: true, stageAvailable: false })).toEqual({
    addStage: false,
    changeDrafts: false,
  });
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | href: git.links.length === 1 ? git.links[0]?.href : undefined, → href: git.links.length === 1 ? git.links[0]?.repository : undefined,
it("SNL3: A Git Stage opens its confirmed destination branch from its standing row.", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "git-stage"));
  const stage = container.querySelector('[data-settings-place-row="stage"]');
  expect(stage?.querySelector("a[data-settings-place-standing]")?.getAttribute("href")).toBe(
    "https://github.com/example/weather/tree/weather-stage",
  );
  expect(stage?.querySelector("[data-settings-addresses]")).toBeNull();
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (settled || rows !== undefined) → if (rows !== undefined)
it("SNL4: Draft settings wait for their first read, show when settings are unavailable, and name the chosen mode when it is known.", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.waiting;
  const rows = draftModeRows(draftMode, automaticSteps);

  expect(placesDraftRead({ rows: undefined, settled: false })).toEqual({ kind: "reading" });
  expect(placesDraftRead({ rows: undefined, settled: true })).toEqual({ kind: "unavailable" });
  expect(placesDraftRead({ rows, settled: true })).toMatchObject({
    kind: "known",
    mode: "straight-to-main",
  });
});

// witness: apps/web/src/components/settingsNext/places/PlacesSection.tsx | onClick={() => setStageOpen(true)} → onClick={() => setStageOpen(false)}
it("SNL6: Add a Stage opens that project's Stage setup over Places and closing it leaves Places open.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const { props, evidence } = projectHomeFixtures["places-wizzard"];
    await act(() => {
      root.render(legacyStateElement(createElement(ProjectHome, props), evidence));
    });
    const placesTab = container.querySelector("[data-settings-places]");
    expect(placesTab).not.toBeNull();
    const addStage = container.querySelector<HTMLButtonElement>(
      "[data-settings-stage-slot] button",
    );
    expect(addStage).toBeDefined();
    await act(() => addStage?.click());

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector("h2")?.textContent).toBe("Add a stage to Wizzard");
    expect(container.querySelector("[data-settings-places]")).toBe(placesTab);
    await act(() =>
      dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click(),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector("[data-settings-places]")).toBe(placesTab);
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/settingsNext/places/PlacesView.tsx | previewWindowLocation(groupId, host) → previewWindowLocation(groupId)
it("SNL7: A Stage's version opens that Stage in the preview window.", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const link = container.querySelector(
    '[data-settings-place="stage"] a[data-settings-place-standing]',
  );
  expect(link?.getAttribute("href")).toBe(
    "/view/places-example?from=application&at=web-harbor-stage.zerops.app",
  );
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | canOpenDomains && domainNeedsRecords(domain) → canOpenDomains && !domainNeedsRecords(domain)
it("SNL8: A pending domain opens its records on the place's Addresses page, while a live domain opens its site.", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const addresses = '[data-settings-place="production"] [data-settings-addresses]';
  const records = [
    ...container.querySelectorAll(`${addresses} a[href*="domain="] [data-slot="row-title"]`),
  ];
  expect(records.map((row) => row.textContent)).toContain("www.harbor.example");
  expect(container.querySelector(`${addresses} a[href="https://harbor.example"]`)).not.toBeNull();
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | ? answering.includes(address.service) → ? true
it("SNL9: A place's live address opens its site only while its service answers, as the navigation opens it; breaks: Settings opens the site of a stopped service that answers nothing", () => {
  const door = (part: string, answers: AppAddress["answers"]): AppAddress => ({
    key: part,
    host: `${part}.example`,
    url: `https://${part}.example`,
    place: "production",
    kind: "production",
    part,
    answers,
    tab: "Production",
    line: [],
    versionKey: undefined,
  });
  const row = settingsPlaceRow(
    { ...production, addresses: [door("web", "serves"), door("api", "stopped")] },
    { projectId: "production" },
  );
  expect(row.answering).toEqual(["web"]);
  const live = (service: string) => ({
    service,
    serviceId: service,
    port: 80,
    url: `https://${service}.example`,
    host: `${service}.example`,
    ownDomain: true,
    state: "live" as const,
  });
  const read = { state: "ready", addresses: [live("web"), live("api")], domains: [] };
  expect(
    placeFirstAddresses(row, read as unknown as PlaceAddresses, false).shown.map(
      ({ host, door }) => [host, door],
    ),
  ).toEqual([
    ["web.example", { kind: "site", url: "https://web.example" }],
    ["api.example", undefined],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | offerDomain: opens && read?.state === "ready" && read.domains.length === 0, → offerDomain: read?.state === "ready" && read.domains.length === 0,
it("SNL10: A place's Overview block lists its first two addresses with its own domains first, counts the rest, and offers putting it on a domain only once its addresses are read without one and only to a reader whose role reads the project.", () => {
  const address = (host: string, ownDomain: boolean) => ({
    service: "app",
    serviceId: "app",
    port: 80,
    url: `https://${host}`,
    host,
    ownDomain,
    state: "live" as const,
  });
  const zerops = [address("a.zerops.app", false), address("b.zerops.app", false)];
  const place = settingsPlaceRow(production, { projectId: "production" });
  const read = (state: "ready" | "reading", own: ReadonlyArray<ReturnType<typeof address>>) =>
    ({
      state,
      domains: own.map(({ host, url }) => ({ domainName: host, url, face: "live" })),
      addresses: [...own, ...zerops],
    }) as unknown as Parameters<typeof placeFirstAddresses>[1];
  const withDomain = placeFirstAddresses(
    place,
    read("ready", [address("shop.example", true)]),
    true,
  );
  expect([
    withDomain.shown.map(({ host }) => host),
    withDomain.more,
    withDomain.offerDomain,
  ]).toEqual([["shop.example", "a.zerops.app"], 1, false]);
  const bare = placeFirstAddresses(place, read("ready", []), true);
  expect([bare.shown.length, bare.more, bare.offerDomain]).toEqual([2, 0, true]);
  expect(placeFirstAddresses(place, read("reading", []), true).offerDomain).toBe(false);
  expect(placeFirstAddresses(place, undefined, true).offerDomain).toBe(false);
  expect(placeFirstAddresses(place, read("ready", []), false).offerDomain).toBe(false);
});

// HQ mints its environment ids apart from the Zerops project ids (`gen_random_uuid()`).
const listed = [
  settingsPlaceRow({ ...production, projectId: "hq-env-production" }, { projectId: "zerops-prod" }),
  settingsPlaceRow(
    { ...production, kind: "stage", name: "stage", projectId: "hq-env-git-stage" },
    { projectId: undefined },
  ),
];

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | rows.find((row) => placeKey(row) === place) → rows.find((row) => row.id === place)
it("SNL11: A place and its Addresses and Vault pages open from its Zerops project, the id every door that opens them knows, while HQ's environment id differs; breaks: on production every place's Addresses and Vault page reads forever", () => {
  const [prod, gitStage] = listed;
  expect(placeOf(listed, "zerops-prod")).toBe(prod);
  expect(placeOf(listed, "hq-env-git-stage")).toBe(gitStage);
  expect(placeSubPage("known", listed, "zerops-prod")).toEqual({
    kind: "known",
    row: prod,
    projectId: "zerops-prod",
  });
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (read === "reading" && row === undefined) return { kind: "reading" } as const; → if (row === undefined) return { kind: "reading" } as const;
it("SNL12: A place's Addresses or Vault page waits only while the places are read, says when they could not be read, and says the place is not here once they are read without it; breaks: a link to a hidden or deleted place reads forever", () => {
  expect(placeSubPage("reading", [], "zerops-prod").kind).toBe("reading");
  expect(placeSubPage("unavailable", [], "zerops-prod").kind).toBe("unavailable");
  expect(placeSubPage("known", listed, "zerops-deleted").kind).toBe("missing");
  expect(placeSubPage("known", listed, "hq-env-git-stage").kind).toBe("missing");
});

const service = (serviceId: string, hostname: string): ZeropsTopologyService => ({
  serviceId,
  hostname,
  type: "nodejs@22",
  status: "ACTIVE",
  group: "runtimes",
  transient: false,
  routes: [],
  ports: [],
});
const topology = (
  services: ReadonlyArray<ZeropsTopologyService>,
  usageRead: boolean,
  error?: string,
): ProjectTopologySnapshot => ({
  view: { project: { id: "zerops-prod", name: "shop-prod" }, services, warnings: [], usageRead },
  liveness: "live",
  lastReadAt: undefined,
  error,
});

// witness: apps/web/src/components/settingsNext/resources.logic.ts | used: a.used + b.used, → used: b.used,
it("SNL13: A place with two services shows each one's CPU, RAM and Disk used over its limit and the place's totals; breaks: a place card drops a service or the Overview shows one service's use as the place's", () => {
  const api = {
    ...service("svc-api", "api"),
    usage: {
      containers: 2,
      cores: { used: 0.05, limit: 0.1 },
      memoryGb: { used: 1.25, limit: 4 },
      diskGb: { used: 3, limit: 10 },
    },
  };
  const db = {
    ...service("svc-db", "db"),
    group: "data" as const,
    usage: {
      containers: 1,
      cores: { used: 0.1, limit: 0.2 },
      memoryGb: { used: 0.1, limit: 0.125 },
      diskGb: { used: 7, limit: 20 },
    },
  };
  const bucket = { ...service("svc-files", "files"), group: "infrastructure" as const };
  const resources = placeResources(topology([api, db, bucket], true));
  expect(resources?.kind).toBe("known");
  if (resources?.kind !== "known") return;
  expect(resources.services.map(({ hostname }) => hostname)).toEqual(["api", "db"]);
  const card = renderToStaticMarkup(createElement(PlaceResourceRows, { resources }));
  expect(card).toContain("svc-api");
  expect(card).toContain("svc-db");
  expect(card).toContain("1.25");
  expect(card).toContain(" / 20 GB");
  expect(card).toContain(" / 0.125 GB");
  expect(resourceLine(resources.total)).toBe(
    "CPU 0.15 / 0.3 · RAM 1.35 / 4.125 GB · Disk 10 / 30 GB",
  );
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (snapshot.error !== undefined) return undefined; → if (snapshot.error === undefined) return undefined;
it("SNL14: A place's resources hold their room while they are read and stand absent, not as zeros, where the project is not read or its resources could not be read; breaks: a place the reader cannot read shows zero use", () => {
  const services = [service("svc-api", "api")];
  expect(placeResources(topology(services, false))).toEqual({
    kind: "waiting",
    services: [{ serviceId: "svc-api", hostname: "api" }],
  });
  expect(placeResources(topology(services, false, "Zerops refused the stats."))).toBeUndefined();
  expect(placeResources(topology(services, true))).toBeUndefined();
  expect(
    placeResources({
      view: undefined,
      liveness: undefined,
      lastReadAt: undefined,
      error: undefined,
    }),
  ).toBeUndefined();
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | address: repository.replace(/^https?:\/\//u, ""), → address: repo,
it("SNL15: A Stage delivered to a Git branch reads on Places as that branch and the address it is pushed to, never as a row of the project's repository that feeds it; breaks: the Stage shows the repository's name where Overview and the pill show its branch", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "git-stage"));
  const line =
    container.querySelector('[data-settings-place-row="stage"] [data-slot="row-line"]')
      ?.textContent ?? "";
  expect(line).toContain("weather-stage");
  expect(line).toContain("github.com/example/weather");
  expect(line).not.toMatch(/\bissues\b/u);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | const BAND_ORDER = ["dev", "stage", "stage-slot", "production"] as const; → const BAND_ORDER = ["dev", "production", "stage", "stage-slot"] as const;
it("SNL16: Places draws Dev first, then each Stage and the offer of another, then Production, in the order work moves; breaks: Production stands above the Stage that feeds it", () => {
  const listed = [
    { kind: "production", id: "production" },
    { kind: "stage", id: "stage" },
    { kind: "stage", id: "stage-eu" },
  ] as const;
  const order = (stageSlot: boolean) =>
    placeBands(listed, stageSlot).map((band) => (band.kind === "place" ? band.row.id : band.kind));
  expect(order(true)).toEqual(["dev", "stage", "stage-eu", "stage-slot", "production"]);
  expect(order(false)).toEqual(["dev", "stage", "stage-eu", "production"]);
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | resources === undefined ? undefined : ( → resources !== undefined ? undefined : (
it("SNL17: Every place's band holds what runs there, its first two addresses with the rest counted, Domains and ports and its Vault in one column, and its services' resources in the other; breaks: a band drops its resources or lists every address", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const band = (kind: string) => {
    const element = container.querySelector(`[data-settings-place-band="${kind}"]`);
    const titles = (column: string) => [
      ...(element?.querySelectorAll(`[${column}] [data-slot="row-title"]`) ?? []),
    ];
    return {
      start: titles("data-place-band-start").map((title) => title.textContent),
      addresses: titles("data-place-band-start").filter((title) =>
        title.closest("[data-settings-addresses]"),
      ),
      vault: element?.querySelector('[data-place-band-start] a[href*="sub=vault"]'),
      end: [...(element?.querySelectorAll("[data-place-band-end] [data-place-resources]") ?? [])],
    };
  };
  const production = band("production");
  expect(production.start[0]).toBe("v2.3.9");
  expect(production.addresses.map((title) => title.textContent)).toEqual([
    "harbor.example",
    "www.harbor.example",
    "+2 more",
    "Domains and ports",
  ]);
  expect(production.vault).not.toBeNull();
  expect(production.end.map((row) => row.getAttribute("data-place-resources"))).toEqual([
    "harbor-web",
    "harbor-api",
  ]);
  const stage = band("stage");
  expect(stage.start[0]).toBe("main · 9c1e2a4");
  expect(stage.end.map((row) => row.getAttribute("data-place-resources"))).toEqual([
    "harbor-stage-web",
  ]);
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | const usd = costs?.get(service.serviceId); → const usd = costs?.get(service.serviceId) ?? 0;
it("SNL18: Every place's band heads its 30 days' cost and each of its services ends with its own, under the list's period; a viewer Zerops refuses billing to sees no cost, no period and no zero, while the services and their meters stay; breaks: a viewer without billing reads $0.00 beside every service, or a band names no cost", () => {
  const read = (state: "harbor-failing" | "harbor-no-billing") => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(stateElement(places, state));
    const band = (kind: string) => container.querySelector(`[data-settings-place-band="${kind}"]`);
    const usd = (element: Element | null | undefined) =>
      element?.textContent?.match(/\$[\d.,]+/u)?.[0];
    const production = band("production");
    return {
      heads: ["dev", "stage", "production"].map((kind) =>
        usd(band(kind)?.querySelector("[data-place-spend]")),
      ),
      services: [...(production?.querySelectorAll("[data-place-resources]") ?? [])].map((row) => [
        row.getAttribute("data-place-resources"),
        usd(row.querySelector("[data-place-service-spend]")) ?? null,
        row.querySelectorAll("[data-resource-meters]").length,
      ]),
      period: production?.querySelectorAll(
        '[data-place-band-end] [data-slot="section-header"] [data-variant="label"]',
      ).length,
    };
  };
  expect(read("harbor-failing")).toEqual({
    heads: ["$6.69", "$0.45", "$12.40"],
    services: [
      ["harbor-web", "$8.12", 1],
      ["harbor-api", "$4.06", 1],
    ],
    period: 1,
  });
  expect(read("harbor-no-billing")).toEqual({
    heads: [undefined, undefined, undefined],
    services: [
      ["harbor-web", null, 1],
      ["harbor-api", null, 1],
    ],
    period: 0,
  });
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | <PlaceHostResources /> → null
it("SNL19: A Git Stage's band is one row of its standing and where it delivers, and its resources column says its Git host runs it, not Zerops; breaks: the Git Stage stands as a repository row without its standing, or its resources column stands empty as if nothing ran it", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "git-stage"));
  const band = container.querySelector('[data-settings-place-band="stage"]');
  const start = [
    ...(band?.querySelectorAll('[data-place-band-start] [data-slot="row-title"]') ?? []),
  ].map((title) => title.textContent);
  expect(start).toEqual(["CI passed."]);
  expect(band?.querySelector("[data-place-band-end] [data-place-resources-host]")).not.toBeNull();
  expect(band?.querySelector("[data-place-resources]")).toBeNull();
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | reach: gitRepositoryReach(access, repo), → reach: undefined,
it("SNL20: A Git Stage that delivers to several repositories says who can read each one and opens each one's branch from its address; breaks: a Stage pushed to two repositories drops their readers and links", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "git-stage-repositories"));
  const stage = container.querySelector('[data-settings-place-row="stage"]');
  const line = stage?.querySelector('[data-settings-place-standing] [data-slot="row-line"]');
  // Each address is followed by who can read that repository.
  const readers = [...(line?.textContent ?? "").matchAll(/\(([^)]+)\)/gu)].map(
    ([, words]) => words,
  );
  expect([...(line?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual([
    "https://github.com/example/weather/tree/weather-stage",
    "https://github.com/example/forecast/tree/weather-stage",
  ]);
  expect(stage?.querySelector("a[data-settings-place-standing]")).toBeNull();
  expect(readers).toHaveLength(2);
  expect(new Set(readers).size).toBe(2);
});

const theosProject = (usageRead: boolean, extra: Partial<ProjectTopologySnapshot> = {}) => {
  const running = (containers: number) => ({
    containers,
    cores: { used: 0.1, limit: 1 },
    memoryGb: { used: 0.2, limit: 0.5 },
    diskGb: { used: 0.1, limit: 1 },
  });
  return {
    ...topology(
      [
        { ...service("svc-db", "db"), type: "postgresql@16", group: "data" },
        {
          ...service("svc-stage", "appstage"),
          scaling: { containers: { min: 1, max: 10 } },
          usage: running(1),
        },
        {
          ...service("svc-zcp", "zcp"),
          type: "zcp@1",
          group: "infrastructure",
          usage: running(1),
        },
        {
          ...service("svc-pool", "apppool"),
          type: "swarm@1",
          group: "infrastructure",
          scaling: { containers: { min: 0, max: 3 } },
          usage: running(3),
        },
        { ...service("svc-api", "api"), scaling: { containers: { min: 1, max: 1 } } },
      ],
      usageRead,
    ),
    ...extra,
  } satisfies ProjectTopologySnapshot;
};

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | return listed.toSorted((left, right) => left.rank - right.rank).map(({ service }) => service); → return listed.map(({ service }) => service);
it("SNL21: A Mate's block in Dev lists its own project's services in the application's order, its computer, its Draft pools, its Previews, then the rest, its parts named Mate computer, Draft pool and Preview, told apart by their part where it has several, the rest by hostname, each with how it scales; breaks: the Preview stands above the Mate computer, or two Previews read alike", () => {
  const listed = devServices(theosProject(true));
  expect(listed?.map(({ name, scaling }) => [name, scaling])).toEqual([
    ["Mate computer", "1 container"],
    ["Draft pool", "3 of 0\u20133"],
    ["Preview", "1 of 1\u201310"],
    ["db", undefined],
    ["api", "1 container"],
  ]);
  const twoParts = devServices(
    topology(
      [
        { ...service("svc-zcp", "zcp"), type: "zcp@1", group: "infrastructure" },
        { ...service("svc-webpool", "webpool"), type: "swarm@1", group: "infrastructure" },
        { ...service("svc-apipool", "apipool"), type: "swarm@1", group: "infrastructure" },
        service("svc-webstage", "webstage"),
        service("svc-apistage", "apistage"),
      ],
      true,
    ),
  );
  expect(twoParts?.map(({ name }) => name)).toEqual([
    "Mate computer",
    "Draft pool \u00b7 web",
    "Draft pool \u00b7 api",
    "Preview \u00b7 web",
    "Preview \u00b7 api",
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | resources?.kind === "waiting" → resources?.kind !== "known"
it("SNL22: A service of a Mate's project whose use was not read shows no meters, never zeros; breaks: a Mate whose project's stats were refused shows empty meters for every service", () => {
  const refused = devServices(theosProject(false, { error: "Zerops refused the stats." }));
  expect(refused?.map(({ usage }) => usage)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  const read = devServices(theosProject(true));
  expect(
    read?.map(({ row, usage }) => [
      row.hostname,
      typeof usage === "object" ? usage.containers : usage,
    ]),
  ).toEqual([
    ["zcp", 1],
    ["apppool", 3],
    ["appstage", 1],
    ["db", undefined],
    ["api", undefined],
  ]);
  expect(devServices(theosProject(false))?.[0]?.usage).toBe("waiting");
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (view === undefined || snapshot.servicesFailure !== undefined) return undefined; → if (view === undefined) return undefined;
it("SNL23: A Mate whose project cannot be read lists no services in Dev; breaks: a refused project still lists the services held from an earlier read", () => {
  expect(
    devServices({
      view: undefined,
      liveness: undefined,
      lastReadAt: undefined,
      error: undefined,
    }),
  ).toBeUndefined();
  expect(
    devServices(
      theosProject(true, {
        error: "Zerops refused the services list.",
        servicesFailure: "Zerops refused the services list.",
      }),
    ),
  ).toBeUndefined();
});
