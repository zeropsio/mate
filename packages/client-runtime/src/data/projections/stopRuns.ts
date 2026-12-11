/**
 * What a stop runs, service by service: its project's services listing joined with the account's
 * running work, the active versions' sources and the services' own rows. It names its demand from
 * what it reads: each version a service runs that the active versions, though answered, do not
 * hold (and one the platform does not have, so its refusal stays to be said), and, read in detail,
 * the project's process history, which names the versions a roll back runs again; and always its
 * project's active versions, which the organization's navigation does not read.
 *
 * @module data/projections/stopRuns
 */
import type { DetailDemand } from "../demand.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { projectServices } from "./services.ts";
import { serviceRuns, type ServiceRuns } from "./serviceRuns.ts";
import { stopWork } from "./stopWork.ts";
import { versionSource } from "./versionSource.ts";
import { PROJECT_VERSIONS } from "../families/version.ts";
import { projectKeyOf, type ProjectRef } from "../../zerops/data/types.ts";
import {
  listedVersions,
  stopServices,
  unnamedVersions,
  type DeploymentServices,
  type StopService,
} from "../../zerops/flow/deployment.ts";
import type { Shown } from "../../zerops/knowledge/known.ts";
import type { VersionSource, ZeropsServiceDeployedVersion } from "../../zerops/serviceVersion.ts";

/** One stop, read in summary or in `detail` (its process history held). */
export interface StopKey {
  readonly orgId: string;
  readonly project: ProjectRef;
  readonly detail: boolean;
}

const UNREAD: Shown<never> = { state: "unread", waitingFor: null };

/** What a service's own row says it runs, as a stop reads it. */
export function shownRuns(runs: ServiceRuns): Shown<ZeropsServiceDeployedVersion> {
  if (runs === "unread") return UNREAD;
  if (runs === "absent")
    return {
      state: "failed",
      failure: {
        kind: "refused",
        code: "serviceStackNotFound",
        words: "The service is not there.",
      },
      atMs: 0,
      attempt: 1,
      retryAtMs: null,
    };
  return {
    state: "known",
    value: runs,
    asOf: { ordinal: 0, atMs: 0 },
    coverage: "complete",
    freshness: { kind: "live" },
  };
}

const listingOf = (read: ProjectionReads, { orgId, project }: StopKey): DeploymentServices => ({
  project,
  ...projectServices.derive(read, { orgId, projectId: project.projectId }),
});

/**
 * A version is read by id while the active versions, though answered, do not hold it, and once
 * read where the platform does not have it, so its refusal stays to be said.
 */
export const readById = (source: VersionSource): boolean =>
  source.kind === "awaited" || source.kind === "not-listed";

/**
 * `place.version`'s source · the stop's project services, running work and versions; holds the
 * versions to read by id and, in detail, the process history · what each runtime service of the
 * stop runs, by hostname; unread while its listing is.
 */
export const stopRuns: Projection<StopKey, Shown<ReadonlyArray<StopService>>> = {
  name: "stopRuns",
  keyOf: ({ orgId, project, detail }) =>
    `${orgId}/${projectKeyOf(project)}/${detail ? "detail" : "summary"}`,
  derive: (read, key) => {
    const { orgId, project, detail } = key;
    const listing = listingOf(read, key);
    const listed = listedVersions(listing);
    const work = stopWork.derive(read, {
      orgId,
      projectId: project.projectId,
      serviceIds: listed.map(({ serviceId }) => serviceId),
    });
    return stopServices(
      {
        services: listing,
        work,
        versions: new Map(
          listed.flatMap(({ versionId }) =>
            versionId === null
              ? []
              : [
                  [
                    versionId,
                    versionSource.derive(read, { orgId, projectId: project.projectId, versionId }),
                  ] as const,
                ],
          ),
        ),
        stated: new Map(
          unnamedVersions(listing, work.names).map(({ service, versionId }) => [
            versionId,
            shownRuns(serviceRuns.derive(read, { orgId, serviceId: service.serviceId })),
          ]),
        ),
        detail,
      },
      0,
    );
  },
  equals: sameValue,
  demand: (read, key) => {
    const ids = new Set(
      listedVersions(listingOf(read, key)).flatMap(({ versionId }) =>
        versionId !== null &&
        readById(
          versionSource.derive(read, {
            orgId: key.orgId,
            projectId: key.project.projectId,
            versionId,
          }),
        )
          ? [versionId]
          : [],
      ),
    );
    const reads: Array<DetailDemand> = [
      // Its project's active versions: what each of its services runs, and their sources.
      { family: "version", listing: PROJECT_VERSIONS, ownerId: key.project.projectId },
      ...[...ids].map((ownerId) => ({ family: "version" as const, listing: "version", ownerId })),
    ];
    if (key.detail)
      reads.push({ family: "process", listing: "history", ownerId: key.project.projectId });
    return reads;
  },
};
