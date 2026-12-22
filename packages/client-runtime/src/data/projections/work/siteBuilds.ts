/**
 * The builds behind a Mate's parts (`withBuilds`): a part its runs report says is on its way
 * carries the build the platform runs on its service now, so its tile shows how far it has got.
 */
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";

import { runningLines } from "../../../zerops/activity/runningNow.ts";
import {
  partBuilds,
  partsWithBuilds,
  withBuilds,
  type ChangePart,
  type ChangeSites,
  type PartBuild,
  type TurnPart,
} from "../../../zerops/changeSites.ts";
import { previewCheckUsualMs } from "../../../zerops/partLook.ts";
import type { DetailDemand } from "../../demand.ts";
import type { ProjectionReads } from "../../store.ts";
import { projectProcesses } from "../processes.ts";
import { projectServices, projectsServices } from "../services.ts";

/** Every part of a change's sites, those it changed and those beside them. */
const partsOfSites = (sites: ChangeSites | undefined): ReadonlyArray<ChangePart> => [
  ...(sites?.changed ?? []),
  ...(sites?.unchanged ?? []),
];

/** Some part is on its way and opens nothing yet: its build is worth reading. */
const builds = (parts: ReadonlyArray<ChangePart>): boolean =>
  parts.some((part) => part.mark === "busy" && part.address === undefined);

/** Where a Mate's parts run: its organization, its project, and what its runs report names there. */
interface PartsOf {
  readonly orgId: string;
  readonly mateProjectId: string;
  readonly runs: ReadonlyArray<HqRun> | undefined;
  /** Its application's changes, whose passed checks say how long such a build takes. */
  readonly changes: ReadonlyArray<Pick<HqChange, "previewBuild">> | undefined;
}

/** The builds the platform runs now on the Mate's project's services, by service. */
function buildsNow(
  read: ProjectionReads,
  { orgId, mateProjectId, runs, changes }: PartsOf,
): ReadonlyMap<string, PartBuild> {
  const place = { orgId, projectId: mateProjectId };
  const { running } = read.derived(projectProcesses, place);
  if (running.length === 0) return new Map();
  const { services } = read.derived(projectServices, place);
  const lines = runningLines({
    processes: running,
    services: new Map(services?.map(({ id, name }) => [id, name])),
  });
  return partBuilds(lines, (service) => {
    const repo = runs?.find(({ host }) => host === service)?.repo;
    return repo === undefined ? undefined : previewCheckUsualMs(changes, repo);
  });
}

export function sitesWithBuilds(
  read: ProjectionReads,
  sites: ChangeSites | undefined,
  of: PartsOf,
): ChangeSites | undefined {
  return builds(partsOfSites(sites)) ? withBuilds(sites, buildsNow(read, of)) : sites;
}

/** A turn's parts (`turnParts`), each that builds carrying its build as a change's part does. */
export function turnPartsWithBuilds(
  read: ProjectionReads,
  parts: ReadonlyArray<TurnPart>,
  of: PartsOf,
): ReadonlyArray<TurnPart> {
  return builds(parts) ? partsWithBuilds(parts, buildsNow(read, of)) : parts;
}

/** What names those builds' services: the Mate's project's services, held while a part builds. */
export const siteBuildsDemand = (
  read: ProjectionReads,
  parts: ReadonlyArray<ChangePart>,
  { orgId, mateProjectId }: Pick<PartsOf, "orgId" | "mateProjectId">,
): ReadonlyArray<DetailDemand> =>
  builds(parts)
    ? (projectsServices.demand?.(read, { orgId, projectIds: [mateProjectId] }) ?? [])
    : [];
