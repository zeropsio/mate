import type { HqChange } from "@t3tools/shared/hqChanges";

import { changeOnStage, type StageLandings } from "../../zerops/stageMarks.ts";
import type { ProjectionReads } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { placedServicesGone } from "./placedServices.ts";

type StageWork = { readonly stands: { readonly stage: boolean } | null };

type AppKey = { readonly orgId: string; readonly appId: string };

/**
 * Whether these landings ran on a Stage only in services Zerops answers are gone. A Stage on Git
 * tells no services, so beside one HQ's word stands.
 */
function onlyOnGone(read: ProjectionReads, key: AppKey, change: StageLandings): boolean {
  const { environments = [] } = read.derived(appEnvironments, key);
  if (environments.some(({ tier, target }) => tier === "stage" && target.kind === "git"))
    return false;
  const gone = read.derived(placedServicesGone, key);
  const present = environments.map((environment) => ({
    ...environment,
    gone: gone[environment.id],
  }));
  return (
    changeOnStage(change, environments)?.kind === "live" &&
    changeOnStage(change, present) === undefined
  );
}

/** The changes these numbers name, their landings read from the application's detail. */
function landingsOf(
  read: ProjectionReads,
  { appId }: AppKey,
  numbers: ReadonlyArray<number>,
): StageLandings | undefined {
  const detail = read.fact("hqAppDetail", `${appId}/changes`);
  if (detail.kind !== "known" || detail.value.kind !== "changes") return undefined;
  const listed = detail.value.value.filter(({ number }) => numbers.includes(number));
  return { repos: listed.flatMap(({ repos }) => repos) };
}

/**
 * HQ's Work, off Stage where the services that ran it there are gone, which HQ is not told. HQ
 * already leaves out a Stage the reader may not see. `changes` are the Work's numbers, or the
 * change itself.
 */
export function workWithoutGone<Work extends StageWork>(
  read: ProjectionReads,
  key: AppKey,
  work: Work,
  changes: ReadonlyArray<number> | StageLandings,
): Work {
  if (work.stands?.stage !== true) return work;
  if (Object.keys(read.derived(placedServicesGone, key)).length === 0) return work;
  const landings = "repos" in changes ? changes : landingsOf(read, key, changes);
  return landings === undefined || !onlyOnGone(read, key, landings)
    ? work
    : { ...work, stands: { ...work.stands, stage: false } };
}

/** A change whose Work is off Stage where its services there are gone (`workWithoutGone`). */
export const changeWithoutGone = (read: ProjectionReads, key: AppKey, change: HqChange): HqChange =>
  change.work === undefined
    ? change
    : { ...change, work: workWithoutGone(read, key, change.work, change) };
