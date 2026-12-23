import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { sitesDraftLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";

import type { EvidenceFixture } from "./mount";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  stopServices,
  zeropsProject,
} from "./project-page.fixtures";

const appId = "sprig";
const stageId = "sprig-stage";
const mateId = "sprig-wren";
const at = "2026-11-25T10:00:00.000Z";
const previous = "1".repeat(40);
const mergedSha = "2".repeat(40);
const stageVersion = (sha: string) => ({
  name: undefined,
  branch: "main",
  commit: sha.slice(0, 7),
  sha,
  taggedBy: undefined,
  label: sha.slice(0, 7),
});

const sidebarStageChange = {
  ...sitesDraftLiterals.change,
  appId,
  mateProjectId: mateId,
  title: "Show notes by tag",
  state: "merged",
  standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  repos: sitesDraftLiterals.change.repos.map((entry) => ({
    ...entry,
    firstCodeMerge: false,
    mergedSha,
  })),
  mergedAt: at,
} satisfies HqChange;

const previousAt = "2026-11-25T09:00:00.000Z";
const sidebarStagePreviousChange = {
  ...sidebarStageChange,
  number: sidebarStageChange.number - 1,
  title: "Sort notes by date",
  repos: sidebarStageChange.repos.map((entry) => ({ ...entry, mergedSha: previous })),
  mergedAt: previousAt,
} satisfies HqChange;
const sidebarStageActive = {
  kind: "running",
  version: stageVersion(previous),
  activatedAt: previousAt,
} as const satisfies Deployment;
const sidebarStageBuilding = {
  kind: "deploying",
  version: stageVersion(mergedSha),
  previous: sidebarStageActive,
} as const satisfies Deployment;

const mergeJob = {
  id: "merge-web-2",
  kind: "deploy",
  service: "web",
  sha: null,
  cause: "merge",
  ref: mergedSha,
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at,
  endedAt: null,
  supersededBy: null,
  change: { number: sidebarStageChange.number, title: sidebarStageChange.title },
} satisfies Omit<HqNavigationJob, "state">;

const sidebarStageJobs = {
  building: { ...mergeJob, state: "building" },
  failed: {
    ...mergeJob,
    state: "failed",
    reason: "The build command exited with code 1.",
    endedAt: at,
  },
  live: {
    ...mergeJob,
    id: "merge-web-1",
    state: "live",
    sha: previous,
    ref: previous,
    appVersionId: "previous-web",
    change: { number: sidebarStagePreviousChange.number, title: sidebarStagePreviousChange.title },
    at: previousAt,
    endedAt: previousAt,
  },
} as const satisfies Record<string, HqNavigationJob>;

function fixture(job: HqNavigationJob): EvidenceFixture<Record<string, never>> {
  const deployment: Shown<Deployment> = {
    state: "known",
    asOf: { ordinal: 1, atMs: Date.parse(at) },
    coverage: "complete",
    freshness: { kind: "live" },
    value: job.state === "building" ? sidebarStageBuilding : sidebarStageActive,
  };
  const stage = {
    id: HqEnvironmentId.make(stageId),
    target: { kind: "zerops", projectId: ProjectId.make(stageId) },
    tier: "stage",
    name: "Stage",
    order: 1,
    sources: ["main"],
    keyHeld: true,
    keyInvalid: false,
    jobs: [job, sidebarStageJobs.live],
    release: null,
    birth: null,
  } satisfies HqNavigationEnvironment;
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: projectEvidence({
      apps: [projectApp(appId, "Sprig", { projectIds: [mateId, stageId], environments: [stage] })],
      placements: [matePlacement(appId, mateId, "Wren")],
      projects: [zeropsProject(mateId, "Wren", ["mate"]), zeropsProject(stageId, "Stage")],
      services: [
        {
          id: `${stageId}-web`,
          projectId: stageId,
          name: "web",
          base: "nodejs@22",
          status: "ACTIVE",
        },
      ],
      stopServices: { [stageId]: stopServices(stageId, deployment) },
      commits: [
        projectDetail(appId, [
          { kind: "changes", value: [sidebarStageChange, sidebarStagePreviousChange], unread: 0 },
        ]),
      ],
    }),
  };
}

const service = (name: string, base: string, status: "ACTIVE" | "READY_TO_DEPLOY") => ({
  id: `${mateId}-${name}`,
  projectId: mateId,
  name,
  base,
  status,
});

/** A new Mate with services its project came with that Zerops did not build: its worker, or two. */
function serviceFailed(
  name = "Wren",
  names: ReadonlyArray<string> = ["worker"],
  person?: Parameters<typeof matePlacement>[3],
): EvidenceFixture<Record<string, never>> {
  const placed = matePlacement(appId, mateId, name, person);
  const services = [
    {
      ...service("zcp", "zcp@1", "ACTIVE"),
      subdomainAccess: true,
      ports: [{ port: 8080, scheme: "http" }],
    },
    service("db", "postgresql@17", "ACTIVE"),
    ...names.map((failed) => service(failed, "nodejs@22", "READY_TO_DEPLOY")),
  ];
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: projectEvidence({
      apps: [projectApp(appId, "Sprig", { projectIds: [mateId] })],
      placements: [
        {
          ...placed,
          mate: {
            ...placed.mate,
            failedServices: names.map((failed, at) => ({
              name: failed,
              serviceId: `${mateId}-${failed}`,
              processId: `${failed}-build`,
              code: at === 0 ? "zeropsYamlSetupNotFound" : "buildFailed",
            })),
          },
        },
      ],
      projects: [
        {
          ...zeropsProject(mateId, name, ["mate"]),
          publicZone: "sprig.prg1-zerops.zone",
          zeropsSubdomainHost: "sprig",
        },
      ],
      services,
      commits: [
        projectFixtureBaseline(
          `zerops:${projectFixtureOrg}:project-services:${mateId}`,
          services.map((value) => ({
            family: "service",
            id: value.id,
            value,
            revision: { kind: "zerops", version: 1 },
          })),
        ),
      ],
    }),
  };
}

export const sidebarStageFixtures = {
  "service-failed": serviceFailed(),
  "services-failed": serviceFailed("Wren of the recipes and the newsletter", ["worker", "mailer"], {
    mine: false,
    entry: "watches",
    ownerUserId: "studio-colleague",
  }),
  deploying: fixture(sidebarStageJobs.building),
  failed: fixture(sidebarStageJobs.failed),
};
