/**
 * A release's steps in production, the one derivation every surface of a release reads: the
 * release sheet's process block, the app bar's Release slot and a merged change's "Goes out in"
 * line. Each step is a service the release creates, a deploy per service, then production
 * answering; each stands as HQ's newest job of it there stands. The meter counts the press and
 * every step before production answers.
 */
import type { HqNavigationJob } from "@t3tools/shared/hqStream";

/** One step a release runs in production: a service it creates, a deploy, production answering. */
export type ReleaseStepFact =
  | {
      readonly id: string;
      readonly kind: "create" | "deploy";
      readonly service: string;
      readonly state: "queued" | "running" | "done" | "failed";
      readonly tookMs?: number | undefined;
      readonly reason?: string | undefined;
    }
  | {
      readonly id: string;
      readonly kind: "live";
      /** Where production answers, without its scheme; none where it is not known. */
      readonly host?: string | undefined;
      readonly at?: string | undefined;
    };

/** One job HQ runs in production for a release, as its step reads it. */
export interface ReleaseJob {
  readonly kind: HqNavigationJob["kind"];
  /** The service a deploy deploys; none for a creation. */
  readonly service: string | null;
  /** The services a creation creates. */
  readonly services?: ReadonlyArray<string> | undefined;
  readonly state: HqNavigationJob["state"];
  readonly at?: string | undefined;
  readonly endedAt?: string | null | undefined;
  readonly reason?: string | null | undefined;
}

/** Jobs that never run: HQ chose not to submit one, or a newer one took its place. */
const NOT_RUN = new Set<HqNavigationJob["state"]>(["skipped", "superseded"]);

/** Of production's jobs, newest first, the ones the release of `tag` asked for and that run. */
export function releaseJobsOf<Job extends ReleaseJob & Pick<HqNavigationJob, "cause" | "ref">>(
  jobs: ReadonlyArray<Job>,
  tag: string | null,
): ReadonlyArray<Job> {
  if (tag === null) return [];
  return jobs.filter(
    (job) => job.cause === "release" && job.ref === tag && !NOT_RUN.has(job.state),
  );
}

export interface ReleaseStepsInput {
  /** The release's own jobs in production, newest first (`releaseJobsOf`). */
  readonly jobs: ReadonlyArray<ReleaseJob>;
  /** Before the press: what HQ's plan creates and deploys, in its order. */
  readonly planned?:
    | { readonly creates: ReadonlyArray<string>; readonly deploys: ReadonlyArray<string> }
    | undefined;
  /** Production runs it: every step is done. */
  readonly live: boolean;
  /** Where production answers, without its scheme. */
  readonly host?: string | undefined;
  /** When production began running it. */
  readonly liveAt?: string | undefined;
  /** The time it is read at: a running step's time is how long it has run. */
  readonly nowMs?: number | undefined;
}

type StepState = "queued" | "running" | "done" | "failed";

function stateOf(job: ReleaseJob | undefined, live: boolean): StepState {
  if (live || job?.state === "live") return "done";
  switch (job?.state) {
    case "submitting":
    case "building":
      return "running";
    case "failed":
    case "refused":
    case "unresolved":
      return "failed";
    default:
      return "queued";
  }
}

const msBetween = (from: string | undefined, to: number): number | undefined => {
  if (from === undefined) return undefined;
  const start = Date.parse(from);
  return Number.isNaN(start) ? undefined : Math.max(0, to - start);
};

/** How long a step took, or has run so far; nothing for one not started. */
function tookOf(
  job: ReleaseJob | undefined,
  state: StepState,
  nowMs: number | undefined,
): number | undefined {
  if (job === undefined || state === "queued") return undefined;
  if (state === "running") return nowMs === undefined ? undefined : msBetween(job.at, nowMs);
  if (job.endedAt == null) return undefined;
  const ended = Date.parse(job.endedAt);
  return Number.isNaN(ended) ? undefined : msBetween(job.at, ended);
}

/** Names in order, each once: the plan's first, then any a job names that it does not. */
const inOrder = (first: ReadonlyArray<string>, then: ReadonlyArray<string>) => [
  ...new Set([...first, ...then]),
];

export function releaseStepFacts(input: ReleaseStepsInput): ReadonlyArray<ReleaseStepFact> {
  const { jobs, live, nowMs } = input;
  const creation = jobs.find((job) => job.kind === "delta");
  const deploys = jobs.filter(
    (job): job is ReleaseJob & { readonly service: string } =>
      job.kind === "deploy" && job.service !== null,
  );
  const created = inOrder(input.planned?.creates ?? [], creation?.services ?? []);
  const deployed = inOrder(
    input.planned?.deploys ?? [],
    deploys.map((job) => job.service),
  );
  const step = (
    kind: "create" | "deploy",
    service: string,
    job: ReleaseJob | undefined,
  ): ReleaseStepFact => {
    const state = stateOf(job, live);
    const tookMs = tookOf(job, state, nowMs);
    const reason = state === "failed" ? job?.reason?.trim() || undefined : undefined;
    return {
      id: `${kind} ${service}`,
      kind,
      service,
      state,
      ...(tookMs === undefined ? {} : { tookMs }),
      ...(reason === undefined ? {} : { reason }),
    };
  };
  return [
    ...created.map((service) => step("create", service, creation)),
    // A job seen for a service is the release's newest there: jobs come newest first.
    ...deployed.map((service) =>
      step(
        "deploy",
        service,
        deploys.find((job) => job.service === service),
      ),
    ),
    {
      id: "live",
      kind: "live",
      ...(input.host === undefined ? {} : { host: input.host }),
      ...(live && input.liveAt !== undefined ? { at: input.liveAt } : {}),
    },
  ];
}

/**
 * How far a release on its way is: of its press and every step before production answers, how
 * many are done; `null` while it has no step of its own to count.
 */
export function releaseMeter(
  steps: ReadonlyArray<ReleaseStepFact>,
): { readonly done: number; readonly total: number } | null {
  const own = steps.filter((step) => step.kind !== "live");
  if (own.length === 0) return null;
  return {
    done: 1 + own.filter((step) => step.state === "done").length,
    total: 1 + own.length,
  };
}

/** How far the release of `tag` on its way is, from production's jobs alone (`releaseMeter`). */
export function releaseMeterOf<Job extends ReleaseJob & Pick<HqNavigationJob, "cause" | "ref">>(
  jobs: ReadonlyArray<Job>,
  tag: string | null,
): { readonly done: number; readonly total: number } | null {
  return releaseMeter(releaseStepFacts({ jobs: releaseJobsOf(jobs, tag), live: false }));
}
