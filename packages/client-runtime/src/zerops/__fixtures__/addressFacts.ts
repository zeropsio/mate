import {
  ZeropsClassicCopy,
  ZeropsLease,
  ZeropsServiceSnapshot,
  type ZeropsMateCopies,
} from "@t3tools/contracts";
import { OverviewPreview } from "@t3tools/shared/mateLink";
import * as Schema from "effect/Schema";

import { serviceFamily } from "../../data/families/service.ts";
import type { ZeropsProject } from "../api/project.ts";
import type { Known } from "../knowledge/known.ts";
import type { ServiceValue } from "../projectServices.ts";
import { derivePublicRoutes } from "../publicRoutes.ts";

const decodeLease = Schema.decodeSync(
  Schema.Struct({ ...ZeropsLease.fields, branch: Schema.String }),
);
const decodeClassic = Schema.decodeSync(
  Schema.Struct({ ...ZeropsClassicCopy.fields, branch: Schema.String }),
);
const decodePreview = Schema.decodeSync(OverviewPreview);
const decodeSnapshots = Schema.decodeSync(Schema.Array(ZeropsServiceSnapshot));

const readService = (row: ServiceValue) => {
  const service = serviceFamily.zerops?.decode(row);
  if (service == null) throw new Error(`Could not decode recorded service ${row.id}`);
  return service.value;
};

/** Local store bookkeeping for copies already read from the owner. */
export const knownCopies = (value: ZeropsMateCopies): Known<ZeropsMateCopies> => ({
  state: "known",
  value,
  asOf: { ordinal: 1, atMs: 1 },
  coverage: "complete",
  freshness: { kind: "live" },
});

const readCopies = "SELECT state_json FROM zerops_mate_copies WHERE id = 1";
const readStatus = 'cat -- "${ZCP_STATUS_FILE:-$HOME/.zcp/state/mate-status.json}"';
const readRoutes = "GET /project/{id} and GET /project/{id}/service-stack?limit=500";

export const draft10Read = {
  $provenance: {
    producer: "zcp via Mate copies",
    schema: "ZeropsLease",
    target: "Production Mate, Draft #10",
    recordedAt: "2026-12-01",
    command: readCopies,
    steps: [
      "Take the held lease that published the Draft #10 address from the incident capture.",
      "Replace the pool, branch and subdomain identities. Keep the two ports and the supervisor reading.",
    ],
  },
  value: decodeLease({
    alias: "webpool-9",
    pool: "webpool",
    branch: "draft-10",
    state: "held",
    unverified: false,
    devServersReadAt: "2026-12-01T20:06:45.361709508Z",
    devServers: [
      {
        name: "webpool",
        port: 3999,
        status: "starting",
        url: "https://webpool-fixture-4002.prg1.zerops.app",
        readAt: "2026-12-01T20:06:45.361709508Z",
      },
    ],
  }),
};

const classicProject = {
  id: "sprig-classic",
  name: "Sprig classic dev",
  status: "ACTIVE",
  publicZone: "classic-fixture.prg1-zerops.zone",
  zeropsSubdomainHost: "classic-fixture",
} satisfies ZeropsProject;
const classicRuntime = readService({
  id: "classic-dev-service",
  projectId: "sprig-classic",
  name: "webdev",
  status: "ACTIVE",
  subdomainAccess: true,
  mode: null,
  base: "ubuntu/nodejs@22",
  ports: [
    { port: 3000, protocol: "tcp", scheme: "http" },
    { port: 3001, protocol: "tcp", scheme: "http" },
  ],
  activeAppVersion: { id: "deploy-classic-dev", source: "CLI", status: "ACTIVE" },
});

export const classicDevRead = {
  $provenance: {
    producer: "zcp and Zerops service listing",
    schema: "ZeropsClassicCopy and Zerops service row",
    target: "Production Mate with a classic Node dev service and two HTTP routes",
    recordedAt: "2026-12-01",
    command: `${readStatus}; ${readRoutes}`,
    steps: [
      "Read copies.devServices over the project VPN. Keep the checkout and supervisor fields.",
      "Read the same project and service with a Zerops account to get its routed ports.",
      "Replace the project, service, branch, version and host identities consistently.",
    ],
  },
  project: classicProject,
  runtime: classicRuntime,
  routes: derivePublicRoutes(classicProject, [classicRuntime]),
  value: decodeClassic({
    hostname: "webdev",
    branch: "guestbook",
    branchReadAt: "2026-12-01T17:08:10.674245335Z",
    devServersReadAt: "2026-12-01T17:08:10.72981522Z",
    devServers: [
      {
        name: "webdev",
        port: 3000,
        url: "https://webdev-classic-fixture-3000.prg1.zerops.app",
        status: "running",
        readAt: "2026-12-01T17:08:10.72981522Z",
        lastExit: { signal: "SIGTERM", at: "2026-11-29T20:11:29.300000818Z" },
      },
    ],
  }),
};

export const pooledDraftRead = {
  $provenance: {
    producer: "zcp via Mate copies",
    schema: "ZeropsLease",
    target: "Production test Mate with a Bun dev pool",
    recordedAt: "2026-12-01",
    command: readCopies,
    steps: [
      "Read the retained Mate copies in SQLite read-only mode over the project VPN.",
      "Take the held lease forwarding port 4003 and replace its repository, branch and host identities.",
    ],
  },
  value: decodeLease({
    alias: "webpool-12",
    pool: "webpool",
    branch: "edit-the-guestbook",
    repo: "https://hq.example/git/team/sprig/web.git",
    acquiredAt: "2026-12-01T10:36:01.32450653Z",
    containerHostname: "lease-container-12",
    state: "held",
    unverified: false,
    copyState: "running",
    copyStateAt: "2026-12-01T17:02:42.911979113Z",
    devServersReadAt: "2026-12-01T17:02:42.911648229Z",
    part: "web-preview",
    stage: "web",
    devServers: [
      {
        name: "web",
        port: 3000,
        status: "running",
        url: "https://webpool-preview-fixture-4003.prg1.zerops.app",
        readAt: "2026-12-01T17:02:42.911648229Z",
      },
    ],
  }),
};

const previewProject = {
  id: "sprig-wren",
  name: "Sprig Preview",
  status: "ACTIVE",
  publicZone: "preview-fixture.prg1-zerops.zone",
  zeropsSubdomainHost: "preview-fixture",
} satisfies ZeropsProject;
const previewRuntime = readService({
  id: "preview-stage-service",
  projectId: "sprig-wren",
  name: "web",
  status: "ACTIVE",
  subdomainAccess: true,
  mode: null,
  base: "alpine/bun@1.4",
  ports: [{ port: 3000, protocol: "tcp", scheme: "http" }],
  activeAppVersion: { id: "deploy-preview", source: "CLI", status: "ACTIVE" },
});

export const previewStageRead = {
  $provenance: {
    producer: "zcp, Mate copies and Zerops service listing",
    schema: "OverviewPreview, ZeropsServiceSnapshot and Zerops service row",
    target: "The stage paired with the production test Mate's Bun pool",
    recordedAt: "2026-12-01",
    command: `${readStatus}; ${readCopies}; ${readRoutes}`,
    steps: [
      "Read the preview section from zcp's status file and the two service snapshots in retained Mate copies.",
      "Read the same project's stage service. Its active version id equals the one zcp reports for Preview.",
      "Replace the project, repository, service, version and host identities consistently.",
    ],
  },
  project: previewProject,
  runtime: previewRuntime,
  route: derivePublicRoutes(previewProject, [previewRuntime])[0]!,
  placement: decodePreview([{ repo: "web", part: "web", appVersionId: "deploy-preview" }])[0]!,
  snapshots: decodeSnapshots([
    {
      hostname: "webpool",
      typeVersion: "swarm@1",
      runtimeClass: "pool",
      status: "ACTIVE",
      bootstrapped: true,
      deployed: true,
      gitPushState: "configured",
      stages: [{ hostname: "web", setup: "web-preview", part: "web-preview" }],
      setupName: "webpool",
    },
    {
      hostname: "web",
      typeVersion: "alpine/bun@1.4",
      runtimeClass: "dynamic",
      status: "ACTIVE",
      bootstrapped: true,
      deployed: true,
      mode: "stage",
      gitPushState: "configured",
      setupName: "web-preview",
    },
  ]),
};

const stageProject = {
  id: "sprig-stage",
  name: "Sprig Stage",
  status: "ACTIVE",
  publicZone: "stage-fixture.prg1-zerops.zone",
  zeropsSubdomainHost: "stage-fixture",
} satisfies ZeropsProject;
const stageRuntime = readService({
  id: "stage-service",
  projectId: "sprig-stage",
  name: "web",
  status: "ACTIVE",
  subdomainAccess: true,
  mode: null,
  base: "alpine/nodejs@24",
  ports: [{ port: 3000, protocol: "tcp", scheme: "http" }],
  activeAppVersion: { id: "deploy-stage", source: "CLI", status: "ACTIVE" },
});
const productionProject = {
  id: "sprig-production",
  name: "Sprig Production",
  status: "ACTIVE",
  publicZone: "production-fixture.prg1-zerops.zone",
  zeropsSubdomainHost: "production-fixture",
} satisfies ZeropsProject;
const productionRuntime = readService({
  id: "production-service",
  projectId: "sprig-production",
  name: "web",
  status: "ACTIVE",
  subdomainAccess: true,
  mode: null,
  base: "alpine/nodejs@24",
  ports: [{ port: 3000, protocol: "tcp", scheme: "http" }],
  activeAppVersion: { id: "deploy-production", source: "CLI", status: "ACTIVE" },
});

export const runtimeRead = {
  $provenance: {
    producer: "Zerops service listing",
    schema: "Zerops service row",
    target: "An application's Stage and Production projects on Zerops",
    recordedAt: "2026-12-01",
    command: readRoutes,
    steps: [
      "Read both projects and their deployed service rows with a Zerops account.",
      "Replace the project, service, version and host identities. Keep the active versions, lifecycle states and ports.",
    ],
  },
  stage: {
    project: stageProject,
    runtime: stageRuntime,
    routes: derivePublicRoutes(stageProject, [stageRuntime]),
  },
  production: {
    project: productionProject,
    runtime: productionRuntime,
    routes: derivePublicRoutes(productionProject, [productionRuntime]),
  },
};
