/**
 * A merge's or release's answer that handed planning over (`HqDeployAnswer.planned: false`): HQ
 * answered before it planned the event's rollout, and the leading HQ plans it later. Until HQ's
 * navigation shows that rollout's jobs — the event's own, by `cause` and `ref` within its
 * application — the surface that pressed it says it waits for planning, never that nothing will
 * deploy; once it shows them, the answer is those jobs, followed as if HQ had answered them. Once
 * navigation reads the answer's own rollout (`HqDeployAnswer.rollout`) planned while none of its
 * jobs shows, HQ planned it with none: the answer is HQ's note there. The note stays beside the jobs
 * once they show.
 *
 * @module hq/deployHandover
 */
import type { HqDeployAnswer, HqDeployOutcome } from "@t3tools/shared/hqDeploys";
import type { HqNavigationRollout } from "@t3tools/shared/hqStream";

import { deployVerdictOf } from "./deployEnd.ts";
import { deployNoteSaid } from "./deployAnswer.ts";
import type { HqJob } from "./environments.ts";

/** The event whose rollout an answer is of: a merge by its squash commit, a release by its tag. */
interface DeployRollout {
  readonly cause: "merge" | "release";
  readonly ref: string;
}

/** That event in its application: what a press's answer is followed by. */
export interface AppDeployRollout extends DeployRollout {
  readonly appId: string;
}

const WAITING_FOR_PLANNING = "Waiting for planning.";

const outcomeOf = (environment: string, job: HqJob): HqDeployOutcome => ({
  environment,
  ...deployVerdictOf(job),
  kind: job.kind,
  service: job.service,
  sha: job.sha,
  job: job.id,
  state: job.state,
  processId: job.processId,
  behind: null,
  reason: job.reason,
  appVersionId: job.appVersionId,
  ...(job.evidence === undefined ? {} : { evidence: job.evidence }),
  ...(job.verifiedVersionId === undefined ? {} : { verifiedVersionId: job.verifiedVersionId }),
  ...(job.steps === undefined ? {} : { steps: job.steps }),
  ...(job.sourceArchiveBytes === undefined ? {} : { sourceArchiveBytes: job.sourceArchiveBytes }),
  ...(job.services === undefined ? {} : { services: job.services }),
});

/** The answer's own rollout as the application's `rollouts` list it; `undefined` while they do not. */
const listedOf = (
  answer: HqDeployAnswer,
  rollouts: ReadonlyArray<HqNavigationRollout> | undefined,
) => (answer.rollout === undefined ? undefined : rollouts?.find(({ id }) => id === answer.rollout));

/**
 * The answer as the review says it: one not handed over as HQ answered it; a handed-over one as its
 * rollout's jobs in the application's `environments`, each environment's oldest first, with HQ's
 * note. While there are none: HQ's note once the application's `rollouts` read it planned, before
 * that a wait for planning, in HQ's words where it gives them.
 */
export function followHandedOver(
  answer: HqDeployAnswer,
  rollout: DeployRollout | undefined,
  environments: ReadonlyArray<{ readonly name: string; readonly jobs: ReadonlyArray<HqJob> }>,
  rollouts: ReadonlyArray<HqNavigationRollout> | undefined,
): HqDeployAnswer {
  if (answer.planned !== false) return answer;
  const jobs =
    rollout === undefined
      ? []
      : environments.flatMap(({ name, jobs }) =>
          jobs
            .filter(({ cause, ref }) => cause === rollout.cause && ref === rollout.ref)
            .reverse()
            .map((job) => outcomeOf(name, job)),
        );
  const listed = listedOf(answer, rollouts);
  if (jobs.length > 0) return { jobs, note: listed?.note ?? null };
  return listed?.planned === true
    ? { jobs: [], note: listed.note }
    : { jobs: [], note: listed?.note ?? WAITING_FOR_PLANNING, planned: false };
}

/**
 * The followed `answer` as `now` reads beside what was `kept` of it before: a job that left
 * navigation's window stays as it last stood, and so does HQ's note once `rollouts` no longer list
 * its rollout.
 */
export function keepHandedOver(
  answer: HqDeployAnswer,
  kept: HqDeployAnswer | undefined,
  now: HqDeployAnswer,
  rollouts: ReadonlyArray<HqNavigationRollout> | undefined,
): HqDeployAnswer {
  if (kept === undefined) return now;
  const standing = new Map(now.jobs.map((job) => [job.job, job]));
  const known = new Set(kept.jobs.map(({ job }) => job));
  const jobs = [
    ...kept.jobs.map((job) => standing.get(job.job) ?? job),
    ...now.jobs.filter(({ job }) => !known.has(job)),
  ];
  const { note, planned } =
    kept.planned === false || listedOf(answer, rollouts) !== undefined ? now : kept;
  return { jobs, note, ...(planned === undefined || jobs.length > 0 ? {} : { planned }) };
}

/**
 * What a Stage's Update says after HQ took it: its wait for planning, in HQ's words where it gives
 * them; then what HQ left out of it, until the application's next rollout but `others`, the ones
 * of other Stages' Updates. Its deploys stand in the Stage's own row; a rollout the application does
 * not list says nothing.
 */
export function updateSaid(
  answer: HqDeployAnswer | undefined,
  rollouts: ReadonlyArray<HqNavigationRollout> | undefined,
  others: ReadonlyArray<string> = [],
): string | undefined {
  const listed = answer === undefined ? undefined : listedOf(answer, rollouts);
  if (listed === undefined) return undefined;
  if (!listed.planned) return listed.note ?? WAITING_FOR_PLANNING;
  const newest = rollouts?.find(({ id }) => id === listed.id || !others.includes(id));
  return newest === listed ? deployNoteSaid(listed.note) : undefined;
}
