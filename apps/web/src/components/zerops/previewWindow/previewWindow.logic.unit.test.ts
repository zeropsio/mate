import {
  sitesCopyLiterals,
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { environmentIdFromPathname } from "../../../routes/-environmentRoute";
import { mateSitesRows } from "../SidebarProjectSites.logic";
import {
  previewAddressSearch,
  previewTargets,
  previewWindowLocation,
  previewWindowView,
  targetAt,
  type PreviewMate,
  type PreviewPlace,
} from "./previewWindow.logic";

const at = new Date(2026, 11, 1, 8, 3).toISOString();
const production: PreviewPlace = {
  role: "production",
  name: undefined,
  addresses: [{ service: "web", url: "https://sprig.example" }],
  release: "v1.8.0",
  at,
  versionKey: "v1.8.0",
};
const stage: PreviewPlace = {
  role: "stage",
  name: undefined,
  addresses: [{ service: "web", url: "https://stage.sprig.example" }],
  title: "Add a guestbook",
  at,
  versionKey: "0ca11ab",
};

function mate(): PreviewMate {
  const { preview, change } = sitesStandingLiterals.version;
  const accepted = { ...change.acceptedVersion, acceptedAt: at };
  const rows = mateSitesRows({
    projectId: change.mateProjectId,
    name: "Wren",
    owner: undefined,
    routes: [
      {
        service: "web",
        url: "https://preview.sprig.example",
        host: "preview.sprig.example",
        port: 443,
      },
    ],
    hostnames: ["dev", "web"],
    controlPlane: undefined,
    pools: ["dev"],
    poolPairs: [{ pool: "dev", stages: [{ hostname: "web" }] }],
    leases: sitesCopyLiterals.running,
    repositories: [sitesDraftLiterals.repo],
    yourApp: {
      preview: [preview],
      changes: [{ ...change, acceptedVersion: accepted }],
      history: [sitesDraftLiterals.change],
    },
  });
  return {
    name: "Wren",
    sites: (rows?.services ?? []).filter((row) => row.kind === "draft" || row.kind === "preview"),
    deployments: new Map(),
  };
}

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | for (const kind of ["production", "stage"] as const) { → for (const kind of ["stage", "production"] as const) {
it("PW1: The preview window lists Production, Stage, each Preview and each running Draft in that order with the version evidence for each address.", () => {
  const wren = mate();
  const finch: PreviewMate = {
    ...wren,
    name: "Finch",
    sites: wren.sites
      .filter((site) => site.kind === "preview")
      .map((site) => ({ ...site, url: site.url?.replace("sprig.example", "finch.sprig.example") })),
  };
  const targets = previewTargets({ places: [stage, production], mates: [wren, finch] });
  expect(targets.map(({ place, label, host }) => [place, label, host])).toEqual([
    ["production", "Production v1.8.0", "sprig.example"],
    ["stage", "Stage", "stage.sprig.example"],
    ["preview", "Preview · Wren v3", "preview.sprig.example"],
    ["preview", "Preview · Finch v3", "preview.finch.sprig.example"],
    ["draft", "Draft #8", "draft.sprig.example"],
  ]);
  expect(targets[0]?.detail).toBe("Production · v1.8.0 · 08:03");
  expect(targets[1]?.detail).toBe("Stage · Add a guestbook · merged 08:03");
  expect(targets[2]?.detail).toBe(
    `Preview · ${sitesStandingLiterals.version.change.acceptedVersion.title} · version 3 · accepted 08:03`,
  );
  expect(targets[4]?.detail).toBe("Draft · An extra page · #8 · temporary");
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | target.host === at → at.startsWith(target.host)
it("PW2: The preview window refuses an explicit hostname outside the application's known addresses.", () => {
  const targets = previewTargets({ places: [production], mates: [] });
  for (const at of ["sprig.example.other.test", "https://sprig.example", "", ["sprig.example"]]) {
    expect(previewWindowView(targets, previewAddressSearch({ at }).at, "ready").kind).toBe(
      "unknown-host",
    );
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | { at: host } → { at: groupId }
it("PW3: Switching an address keeps the application on its preview window route and opens the selected target there.", () => {
  const targets = previewTargets({ places: [production, stage], mates: [] });
  const selection = previewWindowLocation("sprig", "stage.sprig.example");
  expect(selection.to).toBe("/view/$groupId");
  expect(selection.params.groupId).toBe("sprig");
  expect(
    environmentIdFromPathname(selection.to.replace("$groupId", selection.params.groupId)),
  ).toBeNull();
  expect(targetAt(targets, selection.search.at)?.url).toBe("https://stage.sprig.example");
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | isBrowsableUrl(url) ? new URL(url).hostname : undefined → URL.parse(url)?.hostname
it("PW4: A Stage appears in the preview window only when it has a public web address.", () => {
  for (const addresses of [[], [{ service: "web", url: "ftp://stage.sprig.example" }]]) {
    const targets = previewTargets({
      places: [{ ...stage, addresses }, production],
      mates: [mate()],
    });
    expect(targets.map(({ place }) => place)).toEqual(["production", "preview", "draft"]);
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | if (at === undefined) return targets[0]; → if (at === undefined) return targets.find((target) => target.place === "production");
it("PW5: Opening the preview window without an address selects Production when addressed and otherwise the first addressed place.", () => {
  const selection = previewWindowLocation("sprig");
  expect(selection.search).toEqual({});
  const wren = mate();
  const addressed = previewTargets({ places: [stage, production], mates: [wren] });
  expect(targetAt(addressed, selection.search.at)?.host).toBe("sprig.example");
  const noProductionAddress = previewTargets({
    places: [stage, { ...production, addresses: [] }],
    mates: [wren],
  });
  expect(targetAt(noProductionAddress, selection.search.at)?.host).toBe("stage.sprig.example");
  const noStopAddress = previewTargets({
    places: [
      { ...stage, addresses: [] },
      { ...production, addresses: [] },
    ],
    mates: [wren],
  });
  expect(targetAt(noStopAddress, selection.search.at)?.host).toBe("preview.sprig.example");
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | (labelCounts.get(tab.label) ?? 0) > 1 → (labelCounts.get(tab.label) ?? 0) > 2
it("PW6: Addresses with the same short tab label include their hostnames so people can distinguish them.", () => {
  const targets = previewTargets({
    places: [
      {
        ...production,
        addresses: [...production.addresses, { service: "api", url: "https://api.sprig.example" }],
      },
    ],
    mates: [],
  });
  expect(targets.map(({ label }) => label)).toEqual([
    "Production v1.8.0 · sprig.example",
    "Production v1.8.0 · api.sprig.example",
  ]);
});
