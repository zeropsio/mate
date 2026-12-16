/**
 * The builds behind a Mate's parts (`withBuilds`): a part its runs report says is on its way
 * carries the build the platform runs on its service now, so its tile shows how far it has got.
 */
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";

import { runningLines } from "../../../zerops/activity/runningNow.ts";
import { partBuilds, withBuilds, type ChangeSites } from "../../../zerops/changeSites.ts";
import { previewCheckUsualMs } from "../../../zerops/partLook.ts";
import type { DetailDemand } from "../../demand.ts";
import type { ProjectionReads } from "../../store.ts";
import { projectProcesses } from "../processes.ts";
import { projectServices, projectsServices } from "../services.ts";

/** Some part is on its way and opens nothing yet: its build is worth reading. */
const builds = (sites: ChangeSites | undefined): boolean =>
  [...(sites?.changed ?? []), ...(sites?.unchanged ?? [])].some(
    (part) => part.mark === "busy" && part.address === undefined,
  );

/** Where a Mate's parts run: its organization, its project, and what its runs report names there. */
interface PartsOf {
  readonly orgId: string;
  readonly mateProjectId: string;
  readonly runs: ReadonlyArray<HqRun> | undefined;
  /** Its application's changes, whose passed checks say how long such a build takes. */
  readonly changes: ReadonlyArray<Pick<HqChange, "previewBuild">> | undefined;
}

export function sitesWithBuilds(
  read: ProjectionReads,
  sites: ChangeSites | undefined,
  { orgId, mateProjectId, runs, changes }: PartsOf,
): ChangeSites | undefined {
  if (!builds(sites)) return sites;
  const place = { orgId, projectId: mateProjectId };
  const { running } = read.derived(projectProcesses, place);
  if (running.length === 0) return sites;
  const { services } = read.derived(projectServices, place);
  const lines = runningLines({
    processes: running,
    services: new Map(services?.map(({ id, name }) => [id, name])),
  });
  return withBuilds(
    sites,
    partBuilds(lines, (service) => {
      const repo = runs?.find(({ host }) => host === service)?.repo;
      return repo === undefined ? undefined : previewCheckUsualMs(changes, repo);
    }),
  );
}

/** What names those builds' services: the Mate's project's services, held while a part builds. */
export const siteBuildsDemand = (
  read: ProjectionReads,
  sites: ChangeSites | undefined,
  { orgId, mateProjectId }: Pick<PartsOf, "orgId" | "mateProjectId">,
): ReadonlyArray<DetailDemand> =>
  builds(sites)
    ? (projectsServices.demand?.(read, { orgId, projectIds: [mateProjectId] }) ?? [])
    : [];
