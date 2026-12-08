import { expect, it } from "vite-plus/test";

import { applicationPlaceFacts } from "./system/useApplicationPlaces";

const version = (label: string) => ({
  name: label,
  commit: undefined,
  sha: undefined,
  taggedBy: undefined,
  label,
});

const prodStop = {
  id: "prod",
  name: "Production",
  state: "deploying" as const,
  version: version("v2"),
  activeWhileDeploying: { kind: "running" as const, activatedAt: null, version: version("v1") },
  served: version("v1"),
  source: "release",
  addresses: [],
};

const facts = (releasesRead: "unread" | "answered" | "refused") =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploying", stop: prodStop, line: "" },
      stages: [],
      creatingStages: [],
      main: { head: undefined, hasCode: undefined, notLive: 0, notLiveAtLeast: false },
    },
    itemOf: () => ({
      project: { id: "p-prod", name: "p-prod", status: "ACTIVE" },
      services: { statuses: [{ hostname: "app", status: "ACTIVE", runtime: true }] },
    }),
    environments: undefined,
    deployments: undefined,
    releases: { releasesRead, releases: [] },
    releaseFailed: false,
    untold: [],
  });

// witness: apps/web/src/components/zerops/SidebarProductionChip.logic.ts | production.stop.served?.label → production.stop.version?.label
it("MN542: A place shows the version it serves, also while a build runs; breaks: Production reads the version being built as the one it serves", () => {
  expect(facts("answered").chip?.version).toBe("v1");
});

// witness: apps/web/src/components/zerops/system/useApplicationPlaces.ts | read?.releasesRead !== "answered" → read?.releasesRead === "unread"
it("MN543: A place says only what the platform says until HQ answered its releases, also when HQ refused the read; breaks: a refused read is drawn as an answer with no failure and no roll back", () => {
  expect(facts("refused").releases.kind).toBe("waiting");
  expect(facts("answered").releases.kind).toBe("answered");
});
