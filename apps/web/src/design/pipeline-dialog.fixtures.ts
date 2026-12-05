import type { PipelineValue } from "@t3tools/client-runtime/data";
import { ZeropsUserId } from "@t3tools/contracts";

import type { EvidenceFixture, FlowEvidence } from "./mount";

const orgId = "pipeline-fixture";
const versionId = "fixture-build";
const start = "2026-12-01T10:00:00Z";
const finish = "2026-12-01T10:01:12Z";
const build = { pipelineStart: start, startDate: "2026-12-01T10:00:10Z" };

const viewer: FlowEvidence["viewer"] = {
  user: { id: ZeropsUserId.make("pipeline-viewer"), email: "viewer@example.test" },
  activeOrganization: {
    id: orgId,
    name: "Acme",
    membershipId: "pipeline-member",
    roleCode: "BASIC_USER",
    canCreateProjects: false,
  },
};

function fixture(
  appVersion?: PipelineValue["appVersion"] & { readonly status: string },
): EvidenceFixture<Record<string, never>> {
  return {
    kind: "evidence",
    props: {},
    route: { path: "/pipeline-preview", entry: `/pipeline-preview?pipeline=${versionId}` },
    evidence: {
      viewer,
      account: {
        orgId,
        commits:
          appVersion === undefined
            ? []
            : [
                {
                  kind: "baseline-commit",
                  scope: `zerops:${orgId}:pipeline:${versionId}`,
                  generation: 0,
                  via: "zerops-read",
                  members: [versionId],
                  rows: [
                    {
                      family: "pipeline",
                      id: versionId,
                      value: {
                        id: versionId,
                        organizationId: orgId,
                        projectId: "pipeline-project",
                        serviceId: "pipeline-service",
                        status: appVersion.status,
                        created: start,
                        source: "CLI",
                        startedBy: null,
                        git: null,
                        appVersion,
                      },
                      revision: { kind: "zerops", version: 1 },
                    },
                  ],
                },
                {
                  kind: "baseline-commit",
                  scope: `zerops:${orgId}:pipeline-config:${versionId}`,
                  generation: 0,
                  via: "zerops-read",
                  members: [versionId],
                  rows: [
                    {
                      family: "pipelineConfig",
                      id: versionId,
                      value: {
                        name: "Web build",
                        config: "zerops:\n  - setup: web\n    build:\n      base: nodejs@22\n",
                        setup: "web",
                      },
                      revision: { kind: "zerops", version: 1 },
                    },
                  ],
                },
              ],
      },
    },
  };
}

export const pipelineDialogFixtures = {
  reading: fixture(),
  finished: fixture({
    status: "ACTIVE",
    build: { ...build, endDate: "2026-12-01T10:00:55Z", pipelineFinish: finish },
    activationDate: finish,
  }),
  failed: fixture({
    status: "BUILD_FAILED",
    build: { ...build, pipelineFailed: "2026-12-01T10:10:05Z" },
  }),
};
