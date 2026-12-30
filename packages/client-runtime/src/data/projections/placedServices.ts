/**
 * What Zerops says each service of a placed project runs, where the reader reads it: read beside
 * HQ's deploys by `serviceRun`, for a flow and for a change's placement alike.
 *
 * @module data/projections/placedServices
 */
import {
  standingJobs,
  type HqDeliveryEnvironment,
  type HqJob,
} from "../../zerops/hq/environments.ts";
import { summarizeEnvironmentServices } from "../../zerops/environmentSummary.ts";
import type { StageEnvironment } from "../../zerops/stageMarks.ts";
import type { ProjectionReads } from "../store.ts";
import { serviceRuns } from "./serviceRuns.ts";
import { projectServices } from "./services.ts";

/** A project's services that take a deploy, by name. */
export const deployableServices = (read: ProjectionReads, orgId: string, projectId: string) =>
  summarizeEnvironmentServices(read.derived(projectServices, { orgId, projectId }).services ?? [])
    .deployable;

/** The version Zerops says a service runs, `null` for none; `undefined` while it is not read. */
export function activeVersionOf(
  read: ProjectionReads,
  orgId: string,
  serviceId: string,
): { readonly id: string | null; readonly name: string | undefined } | undefined {
  const runs = read.derived(serviceRuns, { orgId, serviceId });
  if (typeof runs === "string") return undefined;
  // The version an import leaves carries no code: the service runs nothing.
  if (runs.source === "NONE") return { id: null, name: undefined };
  return { id: runs.activeId, name: runs.name ?? undefined };
}

/** Each Stage with what its services run, so a change's receipt there is not taken for what runs. */
export const withStageServices = <Placed extends HqDeliveryEnvironment>(
  read: ProjectionReads,
  orgId: string,
  environments: ReadonlyArray<Placed>,
): ReadonlyArray<Placed & Pick<StageEnvironment, "services">> =>
  environments.map((environment) => {
    if (environment.tier !== "stage" || environment.target.kind !== "zerops") return environment;
    const deploys = standingJobs({
      jobs: environment.jobs.filter((job): job is HqJob => job.kind === "deploy"),
    });
    return {
      ...environment,
      services: deployableServices(read, orgId, environment.target.projectId).map(
        ({ serviceId, hostname }) => {
          const active = activeVersionOf(read, orgId, serviceId);
          return {
            hostname,
            deploy: deploys.get(hostname)?.deploy,
            activeVersionId: active?.id,
            appVersionName: active?.name,
          };
        },
      ),
    };
  });
