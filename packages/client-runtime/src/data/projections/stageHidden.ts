import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { applicationLadder } from "../../zerops/applicationLadder.ts";
import { changeOnStage, type StageLandings } from "../../zerops/stageMarks.ts";
import { knownStructure } from "../families/hqNavigation.ts";
import type { ProjectionReads } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { stageServicesGone } from "./placedServices.ts";

type StageWork = Pick<HqWorkVerdict, "ask" | "busy" | "failed" | "state"> & {
  readonly stands: { readonly stage: boolean } | null;
};

/** Whether HQ holds a Stage of the application the reader may not see. */
export const stageHidden = (read: ProjectionReads, appId: string): boolean =>
  knownStructure(read, appId)?.hiddenEnvironments?.some(({ tier }) => tier === "stage") === true;

/** What the Stages the reader may see say of a change, by its own deploys there. */
interface SeenStage {
  readonly runs: boolean;
  readonly moving: boolean;
  readonly failed: boolean;
}

const NOTHING_SEEN: SeenStage = { runs: false, moving: false, failed: false };

type AppKey = { readonly orgId: string; readonly appId: string };

/** The application's environments the reader sees, each Stage with its removed services. */
function environmentsSeen(read: ProjectionReads, key: AppKey) {
  const told = read.derived(appEnvironments, key);
  const gone = read.derived(stageServicesGone, key);
  return {
    ...told,
    environments: told.environments?.map((environment) => ({
      ...environment,
      gone: gone[environment.id],
    })),
  };
}

/** What the visible Stages following `main` say of these landings; a failure only while current. */
function seenStage(
  read: ProjectionReads,
  key: AppKey,
  change: StageLandings | undefined,
): SeenStage {
  if (change === undefined) return NOTHING_SEEN;
  const { mainStages } = applicationLadder(environmentsSeen(read, key));
  const now = changeOnStage(change, mainStages, "current")?.kind;
  return {
    runs: changeOnStage(change, mainStages)?.kind === "live",
    moving: now === "waiting" || now === "building",
    failed: now === "failed",
  };
}

/**
 * A Work that says of Stage only what the reader's own Stages say too, for a reader who may not see
 * one: HQ writes one answer for all the application's Stages, the hidden one with them.
 */
export function withoutStage<Work extends StageWork>(
  work: Work,
  seen: SeenStage = NOTHING_SEEN,
): Work {
  // HQ asks a fix of merged work for its Stage alone.
  const asksStage =
    work.ask?.kind === "fix" &&
    (work.state === "merged" || work.failed?.includes("stage") === true);
  return {
    ...work,
    stands: work.stands === null ? null : { ...work.stands, stage: work.stands.stage && seen.runs },
    ...(work.busy === undefined
      ? {}
      : { busy: work.busy.filter((build) => build !== "stage" || seen.moving) }),
    ...(work.failed === undefined
      ? {}
      : { failed: work.failed.filter((build) => build !== "stage" || seen.failed) }),
    ...(asksStage && !seen.failed ? { ask: null } : {}),
  };
}

/**
 * Whether these landings ran on a Stage only in services Zerops answers are gone. A Stage on Git
 * tells no services, so beside one HQ's word stands.
 */
function onlyOnGone(read: ProjectionReads, key: AppKey, change: StageLandings): boolean {
  const { environments = [] } = environmentsSeen(read, key);
  if (environments.some(({ tier, target }) => tier === "stage" && target.kind === "git"))
    return false;
  const told = environments.map((environment) => ({ ...environment, gone: undefined }));
  return (
    changeOnStage(change, told)?.kind === "live" &&
    changeOnStage(change, environments) === undefined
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
 * HQ's Work with its Stage said as the reader may read it: nothing of a Stage hidden from them
 * (`withoutStage`), and not on Stage where its services there are gone, which HQ is not told.
 * `changes` are the Work's numbers, or the change itself.
 */
export function workAsSeen<Work extends StageWork>(
  read: ProjectionReads,
  key: AppKey,
  work: Work,
  changes: ReadonlyArray<number> | StageLandings,
): Work {
  const hidden = stageHidden(read, key.appId);
  if (!hidden && work.stands?.stage !== true) return work;
  if (!hidden && Object.keys(read.derived(stageServicesGone, key)).length === 0) return work;
  const landings = "repos" in changes ? changes : landingsOf(read, key, changes);
  if (hidden) return withoutStage(work, seenStage(read, key, landings));
  return work.stands === null || landings === undefined || !onlyOnGone(read, key, landings)
    ? work
    : { ...work, stands: { ...work.stands, stage: false } };
}

/** A change whose Work says of Stage what the reader may read (`workAsSeen`). */
export const changeAsSeen = (read: ProjectionReads, key: AppKey, change: HqChange): HqChange =>
  change.work === undefined
    ? change
    : { ...change, work: workAsSeen(read, key, change.work, change) };
