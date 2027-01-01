/**
 * What an event's own answer says of the deploys it asked for (`@t3tools/shared/hqDeploys`), in a
 * person's words: HQ submits them in the request — a merge, a release, a Run again, an Add service
 * — so the surface that pressed it says at once where each stands, by environment, before HQ's
 * stream brings the jobs to their rows.
 *
 * @module hq/deployAnswer
 */
import type { HqDeployAnswer, HqDeployOutcome } from "@t3tools/shared/hqDeploys";
import { listWords } from "@t3tools/shared/listWords";

import { formatStorageBytes } from "../gitBrowse/home.ts";
import { shortCommit } from "../versionName.ts";
import { deployStand, deployVerdictOf } from "./deployEnd.ts";
import type { HqJob } from "./environments.ts";
import { deployLogTarget, type DeployLogTarget } from "./deployLog.ts";

type DeployObservation = ReturnType<typeof deployVerdictOf> &
  Pick<
    HqDeployOutcome,
    "evidence" | "appVersionId" | "verifiedVersionId" | "steps" | "sourceArchiveBytes" | "services"
  >;

/** The operation's next actor/action, shared by the answer and its durable service row. */
export function deployFollowText(
  job: Pick<HqDeployOutcome, "state" | "evidence" | "says">,
): string | undefined {
  if (job.says?.line) return job.says.line;
  if (job.state === "unknown") {
    return "How this deploy stands could not be read by this version of Mate. Reload to update it.";
  }
  if (job.state !== "unresolved") return undefined;
  const actor = job.evidence?.nextActor;
  const next =
    actor === "hq"
      ? "Its status is being checked."
      : actor === "none" || actor === "unknown"
        ? "Check it in Platform."
        : "Check it in Platform, or run it again.";
  return `It isn't known how this deploy ended. ${next}`;
}

/** One job of the answer, said. */
export interface DeployAnswerJob extends Omit<DeployObservation, "services"> {
  /** Its compressed source's size, only once HQ measured it: many a job ends without. */
  readonly sourceArchive?: string | undefined;
  readonly jobId: string | null;
  readonly deployLog: DeployLogTarget | undefined;
  readonly state: HqDeployOutcome["state"];
  readonly service: string | null;
  /** The commit and outcome, for a row that already names the service. */
  readonly line: string;
  /**
   * Its outcome alone, for a review's Where row that names the service: where it stands, no
   * commit — the run's release panel read "app f1b66ee building"; the commit is its log's.
   */
  readonly standing: string;
  readonly text: string;
}

/** One environment's jobs of the answer, in the order HQ answered them. */
interface DeployAnswerEnvironment {
  readonly environment: string;
  readonly jobs: ReadonlyArray<DeployAnswerJob>;
}

/** An answer said: each environment's jobs, and what HQ left out, in its words. */
interface DeployAnswerSaid {
  readonly environments: ReadonlyArray<DeployAnswerEnvironment>;
  readonly note: string | undefined;
}

/** What a job deploys, as its line names it: a service at its commit, or the services it creates. */
const subjectOf = (outcome: HqDeployOutcome) =>
  outcome.kind === "delta"
    ? listWords(outcome.services ?? []) || "New services"
    : `${outcome.service ?? "A service"}${outcome.sha === null ? "" : ` ${shortCommit(outcome.sha)}`}`;

const jobText = (
  outcome: HqDeployOutcome,
  answer: HqDeployAnswer,
  subject = subjectOf(outcome),
): string => {
  const reason = outcome.reason?.trim() || undefined;
  const prefix = subject === "" ? "" : `${subject} `;
  switch (deployStand(outcome)) {
    case "moving": {
      if (outcome.state === "building")
        return outcome.kind === "delta" ? `${prefix}being added` : `${prefix}building`;
      if (outcome.state === "submitting") return `${prefix}on its way`;
      if (reason !== undefined) return `${prefix}queued: ${reason}`;
      if (outcome.behind === null) return `${prefix}queued`;
      const ahead = answer.jobs.find((other) => other.job === outcome.behind);
      if (ahead === undefined) return `${prefix}queued behind an earlier deploy`;
      const stand = deployStand(ahead);
      return stand === "moving" || stand === "unknown"
        ? `${prefix}queued behind ${subjectOf(ahead)}`
        : `${prefix}queued`;
    }
    case "live":
      return reason === undefined
        ? `${prefix}live`
        : `${subject === "" ? "" : `${subject}: `}${reason}`;
    case "failed":
      return reason === undefined ? `${prefix}failed` : `${prefix}failed: ${reason}`;
    case "refused":
      return reason === undefined ? `${prefix}refused` : `${prefix}refused: ${reason}`;
    case "unknown":
      return `${subject === "" ? "" : `${subject}: `}${deployFollowText(outcome)}`;
    case "skipped":
      return reason === undefined ? `${prefix}skipped` : `${prefix}skipped: ${reason}`;
    case "gave-way":
      return `${prefix}${reason ?? "superseded"}`;
  }
};

function deployJobSaid(outcome: HqDeployOutcome, answer: HqDeployAnswer): DeployAnswerJob {
  const line = outcome.says?.line || undefined;
  return {
    ...(outcome.sourceArchiveBytes == null
      ? {}
      : { sourceArchive: `Source archive: ${formatStorageBytes(outcome.sourceArchiveBytes)}` }),
    jobId: outcome.job,
    ...(outcome.evidence === undefined ? {} : { evidence: outcome.evidence }),
    ...(outcome.appVersionId === undefined ? {} : { appVersionId: outcome.appVersionId }),
    ...(outcome.verifiedVersionId === undefined
      ? {}
      : { verifiedVersionId: outcome.verifiedVersionId }),
    ...(outcome.steps === undefined ? {} : { steps: outcome.steps }),
    deployLog:
      outcome.job === null
        ? undefined
        : deployLogTarget({
            ...deployVerdictOf(outcome),
            id: outcome.job,
            kind: outcome.kind,
            processId: outcome.processId,
            appVersionId: outcome.appVersionId ?? null,
          }),
    state: outcome.state,
    service: outcome.service,
    line:
      line ??
      (outcome.service === null
        ? jobText(outcome, answer)
        : jobText(outcome, answer, outcome.sha === null ? "" : shortCommit(outcome.sha)).trim()),
    standing:
      line ??
      (outcome.service === null ? jobText(outcome, answer) : jobText(outcome, answer, "").trim()),
    text: line === undefined ? jobText(outcome, answer) : `${subjectOf(outcome)}: ${line}`,
  };
}

/**
 * HQ's note for an environment whose new services wait for a person's release: `<environment>:
 * production_effect_approval_required`. It is HQ's own word for a rule the review already says in
 * the person's (a production gets a service a recipe adds with its next release), so the part is
 * dropped from the note rather than shown as a code.
 */
const WAITS_FOR_RELEASE = /^[^;]*: production_effect_approval_required$/;

/** HQ's note without the parts the review says itself; `undefined` where nothing is left. */
export function deployNoteSaid(note: string | null | undefined): string | undefined {
  if (note === null || note === undefined) return undefined;
  const parts = note
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !WAITS_FOR_RELEASE.test(part));
  return parts.length === 0 ? undefined : parts.join("; ");
}

/** The answer by environment, in the order HQ named them. */
export function deployAnswerSaid(answer: HqDeployAnswer): DeployAnswerSaid {
  const environments = new Map<string, Array<DeployAnswerJob>>();
  for (const outcome of answer.jobs) {
    const jobs = environments.get(outcome.environment) ?? [];
    jobs.push(deployJobSaid(outcome, answer));
    environments.set(outcome.environment, jobs);
  }
  return {
    environments: [...environments].map(([environment, jobs]) => ({ environment, jobs })),
    note: deployNoteSaid(answer.note),
  };
}

/**
 * A streamed Zerops job without `steps` is history: HQ carries a job's evidence and steps only as its
 * service's newest job in its environment or while it has not ended (mate-hq spec/live.md, Environment
 * `jobs`). The answer's own progress is older still, so a history job shows none.
 */
function withoutProgress(outcome: HqDeployOutcome): HqDeployOutcome {
  const summary = { ...outcome };
  delete summary.evidence;
  delete summary.steps;
  return summary;
}

/**
 * The answer as HQ's stream has it since: each job it names, found by id among the streamed ones,
 * stands where HQ says it stands now. The answer is the request's one snapshot; HQ's jobs are the
 * truth, and a job the stream does not carry keeps what it was answered.
 */
export function deployAnswerFollowing(
  answer: HqDeployAnswer,
  streamed: ReadonlyMap<string, Pick<HqJob, "state" | "reason" | "processId"> & DeployObservation>,
): HqDeployAnswer {
  return {
    ...answer,
    jobs: answer.jobs.map((outcome) => {
      const job = outcome.job === null ? undefined : streamed.get(outcome.job);
      return job === undefined
        ? outcome
        : {
            ...(job.steps === undefined ? withoutProgress(outcome) : outcome),
            ...deployVerdictOf(job),
            state: job.state,
            reason: job.reason,
            processId: job.processId ?? outcome.processId,
            ...(job.evidence == null ? {} : { evidence: job.evidence }),
            ...(job.appVersionId == null ? {} : { appVersionId: job.appVersionId }),
            ...(job.verifiedVersionId == null ? {} : { verifiedVersionId: job.verifiedVersionId }),
            ...(job.steps === undefined ? {} : { steps: job.steps }),
            ...(job.sourceArchiveBytes === undefined
              ? {}
              : { sourceArchiveBytes: job.sourceArchiveBytes }),
            ...(job.services === undefined ? {} : { services: job.services }),
          };
    }),
  };
}
