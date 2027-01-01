/**
 * Where one merged change stands on the stages, from HQ's deploys: running there, deploying,
 * failed, or not known. A live deploy Zerops is not read as running only went there. A place's Stage standing and the release's marks are the Stage standing owner's
 * (`data/projections/stageStanding.ts`).
 *
 * Shas compare whole: never by a prefix.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module stageMarks
 */

import type { BuildState } from "./buildWords.ts";
import { deployStand, deployWhy } from "./hq/deployEnd.ts";
import {
  jobsByService,
  standingJobs,
  type HqDeliveryEnvironment,
  type HqJob,
} from "./hq/environments.ts";
import { runsLastLive, type ServiceRunFacts } from "./serviceRun.ts";
import { isWholeSha } from "./versionName.ts";

/** Whether two commits are the same one — by the whole sha, never a prefix (`resolveCommit` first). */
export function sameSha(left: string | undefined, right: string | undefined): boolean {
  return (
    left !== undefined &&
    right !== undefined &&
    isWholeSha(left) &&
    left.toLowerCase() === right.toLowerCase()
  );
}

export type ChangeStageState = (
  | Exclude<BuildState, { readonly kind: "stopped" }>
  | { readonly kind: "not-known" }
) & { readonly job: HqJob };

const SKIPPED_AFTER_FAILURE = "its deploy failed; Run again to retry";

const stagePriority = {
  live: 0,
  waiting: 1,
  building: 2,
  "not-known": 3,
  failed: 4,
} as const;

function stageJobState(
  latest: HqJob,
  part: string,
  jobs: ReadonlyArray<HqJob>,
): ChangeStageState | undefined {
  let job: HqJob | undefined = latest;
  for (let remaining = jobs.length; job !== undefined && remaining > 0; remaining--) {
    if (deployStand(job) !== "gave-way") break;
    const successor: HqJob["supersededBy"] = job.supersededBy;
    // An older replacement is a move back: it does not carry what this deploy did.
    job = jobs.slice(0, jobs.indexOf(job)).find(({ id }) => id === successor);
  }
  if (job === undefined) return undefined;

  const step = { part, phase: "build" } as const;
  switch (deployStand(job)) {
    case "gave-way":
      return undefined;
    case "moving":
      return job.state === "queued"
        ? { kind: "waiting", reason: { kind: "queued" }, job }
        : { kind: "building", step, job };
    case "live":
      return { kind: "live", job };
    case "failed":
    case "refused":
      return { kind: "failed", step, reason: deployWhy(job) ?? null, job };
    case "skipped":
      // HQ's older words carry the time in UTC; the surfaces that say when read `failedAt`.
      return {
        kind: "failed",
        step: { part },
        reason: job.failedAt === undefined ? (deployWhy(job) ?? null) : SKIPPED_AFTER_FAILURE,
        job,
      };
    case "unknown":
      return { kind: "not-known", job };
  }
}

/** A merged change's landings, one per repository it merged into (`HqChangeRepo.mergedSha`). */
export type StageLandings = {
  readonly repos: ReadonlyArray<{ readonly mergedSha?: string | null | undefined }>;
};

/** An environment's deploys, and what Zerops says each of its services runs, where it is read. */
export type StageEnvironment = Pick<HqDeliveryEnvironment, "tier" | "jobs"> & {
  readonly services?: ReadonlyArray<ServiceRunFacts & { readonly hostname: string }> | undefined;
  /** The services HQ deployed there that Zerops answers are gone; absent while it does not say. */
  readonly gone?: ReadonlyArray<string> | undefined;
};

/**
 * The newest matching deploy per Stage service supplies the change's standing. A surface
 * that shows ongoing work can restrict the answer to the current deploy on each service.
 */
export function changeOnStage(
  change: StageLandings,
  environments: ReadonlyArray<StageEnvironment> | undefined,
  scope: "all" | "current" | "current-merge" = "all",
): ChangeStageState | undefined {
  // Each repository's landing: a Stage deploy of any of them is the change's.
  const shas = change.repos.flatMap(({ mergedSha }) => (mergedSha == null ? [] : [mergedSha]));
  if (shas.length === 0 || environments === undefined) return undefined;
  let standing: ChangeStageState | undefined;
  const carrying: ServiceRunFacts[] = [];
  for (const environment of environments) {
    if (environment.tier !== "stage") continue;
    const deploys = environment.jobs.filter((job): job is HqJob => job.kind === "deploy");
    const jobs = deploys.filter((job) =>
      shas.some((sha) => sameSha(job.sha ?? undefined, sha) || sameSha(job.ref ?? undefined, sha)),
    );
    const current = scope === "all" ? undefined : standingJobs({ jobs: deploys });
    const services = jobsByService({ jobs: deploys });
    for (const [part, { latest }] of jobsByService({ jobs })) {
      const state = stageJobState(latest, part, deploys);
      if (state === undefined) continue;
      // A removed service runs nothing; its failure still stands, for one that was never created.
      if (
        (state.kind === "live" || state.kind === "not-known") &&
        environment.gone?.includes(part) === true
      )
        continue;
      // A newer deploy that went live answers for the service in place of an end nobody saw.
      const live = services.get(part)?.live;
      if (
        state.kind === "not-known" &&
        live != null &&
        deploys.indexOf(live) < deploys.indexOf(state.job)
      )
        continue;
      if (current !== undefined && current.get(part)?.deploy?.latest.id !== state.job.id) continue;
      if (
        scope === "current-merge" &&
        state.job.cause !== "merge" &&
        state.job.cause !== "run_again" &&
        state.job.cause !== "update"
      )
        continue;
      carrying.push(...(environment.services ?? []).filter(({ hostname }) => hostname === part));
      if (standing === undefined || stagePriority[state.kind] > stagePriority[standing.kind]) {
        standing = state;
      }
    }
  }
  return standing?.kind === "live" && !runsLastLive(carrying)
    ? { ...standing, recorded: true }
    : standing;
}
