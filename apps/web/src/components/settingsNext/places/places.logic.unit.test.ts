// @vitest-environment happy-dom

import {
  placeStandingLine,
  productionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { legacyStateElement, stateElement } from "~/design/mount";
import { ProjectHome } from "~/design/project-home.flow";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import places from "~/design/settings-places.flow";
import { useBrowserOverApp } from "~/zerops/browserOverApp";
import { usePlaceSheet } from "~/zerops/placeSheet";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import type { PlaceResources } from "@t3tools/client-runtime/data/projections/place";

import {
  placeFirstAddresses,
  placeSubPage,
  bandServiceRows,
  placesOffers,
  settingsPlaceRow,
} from "./places.logic";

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

  const staged = placeStandingLine(
    { kind: "stage", addresses: [], standing: { kind: "setup" } },
    reader,
  );
  const stage = { ...production, kind: "stage", words: ["Not deployed yet"] } as const;
  expect(settingsPlaceRow(stage, { projectId: undefined, standing: staged }).text).toBe(
    staged?.text,
  );
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | return { addStage: structure && stageAvailable === true }; → return { addStage: stageAvailable === true };
it("SNL2: Places offers Stage setup only to people who can change the project structure.", () => {
  expect(placesOffers({ structure: true, stageAvailable: true })).toEqual({ addStage: true });
  expect(placesOffers({ structure: false, stageAvailable: true })).toEqual({ addStage: false });
  expect(placesOffers({ structure: true, stageAvailable: false })).toEqual({ addStage: false });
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

// witness: apps/web/src/components/settingsNext/places/PlacesSection.tsx | onClick={() => openAddStage(groupId)} → onClick={() => openPutLive(groupId)}
it("SNL30: Add a Stage asks for that project's Stage sheet over Places, and Places stays open behind it; breaks: the press opens Put it live, another project's sheet, or leaves Places", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const { props, evidence, route } = projectHomeFixtures["places-wizzard"];
    await act(() => {
      root.render(legacyStateElement(createElement(ProjectHome, props), evidence, route));
    });
    const placesTab = container.querySelector("[data-settings-places]");
    expect(placesTab).not.toBeNull();
    const addStage = container.querySelector<HTMLButtonElement>(
      "[data-settings-stage-slot] button",
    );
    expect(addStage).not.toBeNull();
    await act(() => addStage?.click());

    expect(usePlaceSheet.getState().asked).toEqual({ groupId: props.groupId, place: "stage" });
    expect(container.querySelector("[data-settings-places]")).toBe(placesTab);
  } finally {
    usePlaceSheet.getState().close();
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/settingsNext/places/PlacesView.tsx | onClick={() => openBrowserOverApp(groupId, site)} → onClick={() => openBrowserOverApp(groupId)}
it("SNL7: A Stage's version opens that Stage in the browser over the app, in this window.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(places, "harbor-failing")));
    const version = container.querySelector<HTMLButtonElement>(
      '[data-settings-place="stage"] button[data-settings-place-standing]',
    );
    await act(() => version?.click());
    expect(useBrowserOverApp.getState().shown).toEqual({
      groupId: "places-example",
      url: "https://web-harbor-stage.zerops.app",
    });
  } finally {
    useBrowserOverApp.getState().close();
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | canOpenDomains && domainNeedsRecords(domain) → canOpenDomains && !domainNeedsRecords(domain)
it("SNL8: A pending domain opens its records on the place's Addresses page, while a live domain opens its site.", () => {
  const domain = (host: string, face: "live" | "dns") => ({
    address: {
      service: "web",
      serviceId: "web",
      port: 80,
      url: `https://${host}`,
      host,
      ownDomain: true,
      state: face === "live" ? ("live" as const) : ("pending" as const),
      answers: "serves" as const,
      open: face === "live",
    },
    domain: { domainName: host, url: `https://${host}`, face },
  });
  const live = domain("shop.example", "live");
  const pending = domain("www.shop.example", "dns");
  const read = (...domains: ReadonlyArray<typeof live>) =>
    ({
      state: "ready",
      addresses: domains.map(({ address }) => address),
      domains: domains.map(({ domain }) => domain),
    }) as unknown as PlaceAddresses;
  const row = settingsPlaceRow(production, { projectId: "production" });
  expect(
    [read(live, pending), read(pending)].map(
      (each) => placeFirstAddresses(row, each, true).first?.door,
    ),
  ).toEqual([
    { kind: "site", url: "https://shop.example" },
    { kind: "dns", host: "www.shop.example" },
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | ? placeServes && address.open → ? placeServes
it("SNL9: A place's live address opens its site only while its service answers, as the navigation opens it; breaks: Settings opens the site of a stopped service that answers nothing", () => {
  const row = settingsPlaceRow(production, { projectId: "production" });
  const live = (service: string, answers: AppAddress["answers"]) => ({
    service,
    serviceId: service,
    port: 80,
    url: `https://${service}.example`,
    host: `${service}.example`,
    ownDomain: true,
    state: "live" as const,
    answers,
    // A place's live address is open while its service does not say it serves nothing (`isOpen`).
    open: answers === "serves" || answers === "unknown",
  });
  const read = (...addresses: ReadonlyArray<ReturnType<typeof live>>) =>
    ({ state: "ready", addresses, domains: [] }) as unknown as PlaceAddresses;
  expect(
    [read(live("web", "serves"), live("api", "stopped")), read(live("api", "stopped"))].map(
      (each) => {
        const first = placeFirstAddresses(row, each, false).first;
        return [first?.host, first?.door];
      },
    ),
  ).toEqual([
    ["web.example", { kind: "site", url: "https://web.example" }],
    ["api.example", undefined],
  ]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | count: rows.length, → count: 1,
it("SNL10: A place's band names its first address with its own domains first and counts every address its Addresses page holds.", () => {
  const address = (host: string, ownDomain: boolean) => ({
    service: "app",
    serviceId: "app",
    port: 80,
    url: `https://${host}`,
    host,
    ownDomain,
    state: "live" as const,
  });
  const own = address("shop.example", true);
  const read = {
    state: "ready",
    domains: [{ domainName: own.host, url: own.url, face: "live" }],
    addresses: [own, address("a.zerops.app", false), address("b.zerops.app", false)],
  } as unknown as PlaceAddresses;
  const { first, count } = placeFirstAddresses(
    settingsPlaceRow(production, { projectId: "production" }),
    read,
    true,
  );
  expect([first?.host, count]).toEqual(["shop.example", 3]);
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | const working = rows.find(({ door }) => door?.kind === "site"); → const working = rows[0];
it("SNL31: Production's working address on the Overview is the first address routed live whose service answers, never a domain waiting for its DNS records nor a live address whose service does not answer.", () => {
  const address = (
    host: string,
    service: string,
    state: "live" | "pending",
    answers: AppAddress["answers"],
  ) => ({
    service,
    serviceId: service,
    port: 80,
    url: `https://${host}`,
    host,
    ownDomain: state === "pending",
    state,
    answers,
    open: state === "live" && answers === "serves",
  });
  const read = (web: AppAddress["answers"]) =>
    ({
      state: "ready",
      domains: [{ domainName: "shop.example", url: "https://shop.example", face: "dns" }],
      addresses: [
        address("shop.example", "web", "pending", web),
        address("api.zerops.app", "api", "live", "stopped"),
        address("web.zerops.app", "web", "live", web),
      ],
    }) as unknown as PlaceAddresses;
  const row = settingsPlaceRow(production, { projectId: "production" });
  expect([
    placeFirstAddresses(row, read("serves"), true).working,
    placeFirstAddresses(row, read("stopped"), true).working,
  ]).toEqual([{ host: "web.zerops.app", url: "https://web.zerops.app" }, undefined]);
});

// HQ mints its environment ids apart from the Zerops project ids (`gen_random_uuid()`).
const listed = [
  settingsPlaceRow(
    { ...production, projectId: "hq-env-production" },
    { projectId: "zerops-prod", answer: { key: "zerops-prod", source: undefined } },
  ),
  settingsPlaceRow(
    { ...production, kind: "stage", name: "stage", projectId: "hq-env-git-stage" },
    { projectId: undefined, answer: { key: "hq-env-git-stage", source: undefined } },
  ),
];

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (read === "reading" && row === undefined) return { kind: "reading" } as const; → if (row === undefined) return { kind: "reading" } as const;
it("SNL12: A place's Addresses or Vault page waits only while the places are read, says when they could not be read, and says the place is not here once they are read without it; breaks: a link to a hidden or deleted place reads forever", () => {
  expect(placeSubPage("reading", [], "zerops-prod").kind).toBe("reading");
  expect(placeSubPage("unavailable", [], "zerops-prod").kind).toBe("unavailable");
  expect(placeSubPage("known", listed, "zerops-deleted").kind).toBe("missing");
  expect(placeSubPage("known", listed, "hq-env-git-stage").kind).toBe("missing");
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

// witness: apps/web/src/components/settingsNext/places/PlaceAddressLine.tsx | {count > 1 ? → {count > 9 ?
it("SNL17: A Stage's or Production's band reads its version, then one address, its own domain first, with all its addresses counted and its Vault on that line, then its services; breaks: a band lists every address, counts only those it shows, or drops its Vault or its services", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const band = (kind: string) => {
    const element = container.querySelector(`[data-settings-place-band="${kind}"]`);
    return {
      version: element?.querySelector('[data-settings-place-standing] [data-slot="row-title"]')
        ?.textContent,
      address: element?.querySelector("[data-place-address]")?.textContent,
      addresses: element?.querySelector("[data-place-addresses]")?.textContent,
      vault: element?.querySelector('[data-place-vault][href*="sub=vault"]') !== null,
      services: [...(element?.querySelectorAll("[data-place-service]") ?? [])].map((row) =>
        row.getAttribute("data-place-service"),
      ),
    };
  };
  expect(band("production")).toEqual({
    version: "v2.3.9",
    address: "harbor.example",
    addresses: "All 4 addresses",
    vault: true,
    services: ["harbor-web", "harbor-api", "harbor-core"],
  });
  expect(band("stage")).toMatchObject({
    version: "main · 9c1e2a4",
    vault: true,
    services: ["harbor-stage-web"],
  });
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | cents: costs.get(service.serviceId), → cents: costs.get(service.serviceId) ?? 0,
it("SNL18: Every place's band heads its 30 days' cost and each of its services ends with its own; a viewer Zerops refuses billing to sees no cost and no zero, while the services and their meters stay; breaks: a viewer without billing reads $0.00 beside every service, or a band names no cost", () => {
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
      services: [...(production?.querySelectorAll("[data-place-service]") ?? [])].map((row) => [
        row.getAttribute("data-place-service"),
        usd(row.querySelector("[data-place-service-spend]")) ?? null,
        row.querySelectorAll('[role="meter"]').length,
      ]),
    };
  };
  expect(read("harbor-failing")).toEqual({
    heads: ["$6.69", "$0.45", "$12.40"],
    services: [
      ["harbor-web", "$8.12", 3],
      ["harbor-api", "$4.06", 3],
      ["harbor-core", "$0.22", 0],
    ],
  });
  expect(read("harbor-no-billing")).toEqual({
    heads: [undefined, undefined, undefined],
    services: [
      ["harbor-web", null, 3],
      ["harbor-api", null, 3],
    ],
  });
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | <PlaceHostResources /> → null
it("SNL19: A Git Stage's band is one row of its standing and where it delivers, and a row says its Git host runs it, not Zerops; breaks: the Git Stage stands as a repository row without its standing, or nothing says what runs it", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "git-stage"));
  const band = container.querySelector('[data-settings-place-band="stage"]');
  const standing = [
    ...(band?.querySelectorAll('[data-settings-place-standing] [data-slot="row-title"]') ?? []),
  ].map((title) => title.textContent);
  expect(standing).toEqual(["CI passed."]);
  expect(band?.querySelector("[data-place-resources-host]")).not.toBeNull();
  expect(band?.querySelector("[data-place-service]")).toBeNull();
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | reach: readers?.failed ?? readers?.repositories[repo], → reach: undefined,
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

// witness: apps/web/src/components/settingsNext/places/PlacesView.tsx | <Text className="whitespace-nowrap px-2" data-place-spend="" variant="meta"> → <Text className="whitespace-nowrap px-2" data-place-spend="" render={<a href="/usage" />} variant="meta">
it("SNL24: A band's head is its mark, its name, its 30 days' cost and its one outward link; breaks: a band's head offers a second door beside its place on Zerops", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const head = (kind: string) =>
    container.querySelector(`[data-settings-place-band="${kind}"] [data-slot="section-header"]`);
  const doors = (kind: string) =>
    [...(head(kind)?.querySelectorAll("a") ?? [])].map((link) => link.getAttribute("target"));
  expect([doors("dev"), doors("stage"), doors("production")]).toEqual([[], ["_blank"], ["_blank"]]);
  expect(head("production")?.querySelector("[data-place-spend]")).not.toBeNull();
});

// witness: apps/web/src/components/settingsNext/ResourceMeters.tsx | <Meter className="w-full" label={figures} tone={meter.tone} value={meter.fraction} /> → <Meter className="w-full" label={figures} tone={meter.tone} value={meter.fraction} />{figures}
it("SNL25: A Stage's or Production's service is one row of its mark, name, scaling, three bare meters under one CPU, RAM and Disk head per band and its cost; its numbers wait in the meters' tooltips and the whole row opens the service on Zerops; breaks: a row prints its numbers again, a band repeats the head per service, or a row opens nothing", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(stateElement(places, "harbor-failing"));
  const production = container.querySelector('[data-settings-place-band="production"]');
  const web = production?.querySelector('[data-place-service="harbor-web"]');
  expect(production?.querySelectorAll("[data-place-services-head]").length).toBe(1);
  expect(web?.tagName).toBe("A");
  expect(web?.getAttribute("href")).toContain("harbor-web");
  expect(web?.querySelector('[role="meter"][aria-label="RAM 0.46 of 0.5 GB"]')).not.toBeNull();
  expect(web?.textContent).not.toContain("0.46");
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
