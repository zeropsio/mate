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
  kind: "production",
  name: undefined,
  addresses: [{ service: "web", url: "https://sprig.example" }],
  version: { key: "v1.8.0", title: "v1.8.0", at },
};
const stage: PreviewPlace = {
  kind: "stage",
  name: undefined,
  addresses: [{ service: "web", url: "https://stage.sprig.example" }],
  version: { key: "0ca11ab", title: "Add a guestbook", at },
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
    sites: wren.sites.map((site) => ({
      ...site,
      url: site.url?.replace("sprig.example", "finch.sprig.example"),
    })),
  };
  const targets = previewTargets({ places: [stage, production], mates: [wren, finch] });
  expect(targets.map(({ place, name, host }) => [place, name, host])).toEqual([
    ["production", undefined, "sprig.example"],
    ["stage", undefined, "stage.sprig.example"],
    ["preview", "Wren", "preview.sprig.example"],
    ["preview", "Finch", "preview.finch.sprig.example"],
    ["draft", "Wren", "draft.sprig.example"],
    ["draft", "Finch", "draft.finch.sprig.example"],
  ]);
  expect(targets[0]?.words).toEqual(["Production", "v1.8.0", "08:03"]);
  expect(targets[1]?.words).toEqual(["Stage", "Add a guestbook", "merged 08:03"]);
  expect(targets[2]?.words).toEqual([
    "Preview",
    sitesStandingLiterals.version.change.acceptedVersion.title,
    "version 3",
    "accepted 08:03",
  ]);
  expect(targets[4]?.words).toEqual(["Draft", "An extra page", "#8", "temporary"]);
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | return targets.find((target) => target.host === at); → return targets.find((target) => target.host === at) ?? targets[0];
it("PW2: The preview window refuses an explicit hostname outside the application's known addresses.", () => {
  const targets = previewTargets({ places: [production], mates: [] });
  for (const at of ["sprig.example.other.test", "https://sprig.example", "", ["sprig.example"]]) {
    expect(previewWindowView(targets, previewAddressSearch({ at }).at, "ready").kind).toBe(
      "unknown-host",
    );
  }
  expect(targetAt(targets, undefined)?.host).toBe("sprig.example");
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | search: { at: host } → search: { at: groupId }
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
