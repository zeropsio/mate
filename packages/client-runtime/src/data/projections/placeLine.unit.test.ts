import { serviceStatusOf, type ServiceStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import { applicationPlaceFacts, unknownWords } from "./place/placeLine.ts";

const version = (label: string) => ({
  name: label,
  commit: undefined,
  sha: undefined,
  taggedBy: undefined,
  label,
});

const NO_MAIN = { head: undefined, hasCode: undefined, notLive: 0, notLiveAtLeast: false };

const SERVING = {
  status: "ACTIVE" as const,
  services: {
    deployedAt: undefined,
    statuses: [{ hostname: "app", status: "ACTIVE" as const, runtime: true }],
  },
};

const deploying = {
  id: "prod",
  name: "Production",
  state: "deploying",
  version: version("v2"),
  activeWhileDeploying: { kind: "running", activatedAt: null, version: version("v1") },
  served: version("v1"),
  source: "release",
  addresses: [],
} satisfies GroupFlowStop;

const deployingLine = (releasesRead: "unread" | "answered" | "refused") =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploying", stop: deploying, line: "" },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead, releases: [] },
    releaseFailed: false,
    untold: [],
  });

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | production.stop.served?.label → production.stop.version?.label
it("PJ293: A place shows the version it serves, also while a build runs; breaks: Production reads the version being built as the one it serves", () => {
  expect(deployingLine("answered").production?.version).toBe("v1");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | read?.releasesRead !== "answered" → read?.releasesRead === "unread"
it("PJ294: A place says only what the platform says until HQ answered its releases, also when HQ refused the read; breaks: a refused read is drawn as an answer with no failure and no roll back", () => {
  expect(deployingLine("refused").releases.kind).toBe("waiting");
  expect(deployingLine("answered").releases.kind).toBe("answered");
});

const failedDeploy = {
  id: "prod",
  name: "Production",
  state: "failed",
  version: version("v0.1.1"),
  served: version("v0.1.1"),
  source: "release",
  addresses: [],
} satisfies GroupFlowStop;

const failedDeployChip = (releaseFailed: boolean) =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploy-failed", stop: failedDeploy, line: "", candidate: undefined },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed,
    untold: [],
  }).production?.state;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (input.releaseFailed) return chipOf("prod", "failed", → if (input.releaseFailed || production.kind === "deploy-failed") return chipOf("prod", "failed",
it("PJ295: Production's chip says failed only where HQ says its last release ended without landing, as Overview reads it; breaks: a production whose last release landed wears an amber failed chip in the menu because a platform deploy on it failed, while Overview says nothing failed", () => {
  expect([failedDeployChip(false), failedDeployChip(true)]).toEqual(["ok", "failed"]);
});

const productionRuntime = (status: ServiceStatus) =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploy-failed", stop: failedDeploy, line: "", candidate: undefined },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => ({
      status: "ACTIVE",
      services: { deployedAt: undefined, statuses: [{ hostname: "app", status, runtime: true }] },
    }),
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed: false,
    untold: [],
  }).production;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | status === "ACTIVE" || status === "SERVICE_ACTIVE" → status !== "STOPPED"
it("PJ-RUNTIMESTATE: Production reads healthy only while the runtime serving it is ACTIVE; one the platform is deleting, creating, has nothing deployed on or names in a word Mate does not know reads unknown with that word; breaks: a Production runtime being deleted outside Mate wears a green healthy chip, or no chip says why its state is unknown", () => {
  const read = (status: string) => {
    const chip = productionRuntime(serviceStatusOf(status));
    return [chip?.state, unknownWords(chip?.platform)];
  };
  expect(["ACTIVE", "DELETING", "READY_TO_DEPLOY", "HIBERNATING"].map(read)).toEqual([
    ["ok", "unknown"],
    ["unknown", "unknown · app Deleting"],
    ["unknown", "unknown · app Ready to deploy"],
    ["unknown", "unknown · app HIBERNATING"],
  ]);
});
