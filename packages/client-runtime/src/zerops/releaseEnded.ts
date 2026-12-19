/**
 * How an application's production releases ended, from the live release and the deploy receipts
 * that the flow still holds.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module releaseEnded
 */
import { type HqJob, jobFailed } from "./hq/environments.ts";
import { listWords } from "@t3tools/shared/listWords";
import type { LandedRelease } from "./changeHistory.ts";
import type { ReleaseEndedEvent } from "./projectFlow.ts";
import type { FlowReleaseRow } from "./release.ts";
import type { ReleaseFailure } from "./releaseFacts.ts";

/**
 * A release that had to create services in production before deploying, and did not: its `delta`
 * job there ended without going live. HQ then deploys nothing of that release.
 */
interface ReleaseCreationFailed {
  readonly tag: string;
  /** The services it was to create, by hostname; none from an HQ that does not name them. */
  readonly services: ReadonlyArray<string>;
  readonly endedAt: string | undefined;
}

/** The release creations that did not go through, among production's jobs as HQ lists them. */
export function releaseCreationsFailed(
  jobs: ReadonlyArray<Pick<HqJob, "kind" | "cause" | "ref" | "state" | "services" | "endedAt">>,
): ReadonlyArray<ReleaseCreationFailed> {
  return jobs.flatMap((job) =>
    job.kind === "delta" &&
    job.cause === "release" &&
    job.ref !== null &&
    (jobFailed(job) || job.state === "unresolved")
      ? [{ tag: job.ref, services: job.services ?? [], endedAt: job.endedAt ?? undefined }]
      : [],
  );
}

/** "db could not be created", "db and cache could not be created". */
function creationFailedWords(services: ReadonlyArray<string>): string {
  return services.length === 0
    ? "a service it needs could not be created"
    : `${listWords(services)} could not be created`;
}

/** A failure's cause in a clause, as far as the flow knows it. */
function causeOf(failure: ReleaseFailure): string | undefined {
  if (failure.kind === "deploy-failed" && failure.services.length > 0)
    return `${listWords(failure.services)} did not deploy`;
  // HQ's own sentence for a refusal or a stall, its first: said once, without its full stop.
  const words = failure.error?.split(/[;\n]/u)[0]?.trim().replace(/\.$/u, "");
  return words === undefined || words.length === 0 ? undefined : words;
}

/**
 * Release outcomes, oldest first. Retained successful deploys can prove that a previous release
 * went live when they cover every entry the release carried.
 */
export function releaseEndedEvents(input: {
  /** Newest first, as the flow lists them. */
  readonly releases: ReadonlyArray<FlowReleaseRow>;
  readonly failureOf: (release: FlowReleaseRow) => ReleaseFailure | undefined;
  readonly creations: ReadonlyArray<ReleaseCreationFailed>;
  /** The release-tagged deploys still in production's navigation history. */
  readonly jobs?:
    | ReadonlyArray<Pick<HqJob, "kind" | "cause" | "ref" | "service" | "sha" | "state" | "endedAt">>
    | undefined;
  /** Production's newest rollout: when the release it deploys ended there. */
  readonly rollout?: { readonly tag: string; readonly endedAt: string | null } | null | undefined;
}): ReadonlyArray<ReleaseEndedEvent> {
  const live = input.releases.find((release) => release.standing === "live");
  const rolloutEnd = (tag: string) =>
    input.rollout?.tag === tag ? (input.rollout.endedAt ?? undefined) : undefined;
  const landedByTag = new Map<string, Map<string, { readonly sha: string; readonly at: string }>>();
  for (const job of input.jobs ?? []) {
    if (
      job.kind !== "deploy" ||
      job.cause !== "release" ||
      job.state !== "live" ||
      job.ref === null ||
      job.service === null ||
      job.sha === null ||
      job.endedAt === null
    )
      continue;
    let landed = landedByTag.get(job.ref);
    if (landed === undefined) landedByTag.set(job.ref, (landed = new Map()));
    const prior = landed.get(job.service);
    if (prior === undefined || job.endedAt > prior.at) {
      landed.set(job.service, { sha: job.sha, at: job.endedAt });
    }
  }
  const events: Array<ReleaseEndedEvent> = [];
  for (const release of input.releases) {
    const { tag, taggedAt } = release;
    const creation = input.creations.find((entry) => entry.tag === tag);
    const failure = release.standing === "live" ? undefined : input.failureOf(release);
    const landed = landedByTag.get(tag);
    const older = live !== undefined && Date.parse(taggedAt) < Date.parse(live.taggedAt);
    // The latest end of its own live deploys, where they deployed every entry it lists.
    let deploysEnd: string | undefined;
    if (
      release.verdict === "approved" &&
      landed !== undefined &&
      release.entries.length > 0 &&
      release.entries.every(({ service, commit }) => landed.get(service)?.sha === commit)
    ) {
      for (const { service } of release.entries) {
        const at = landed.get(service)?.at;
        if (at !== undefined && (deploysEnd === undefined || at > deploysEnd)) deploysEnd = at;
      }
    }
    const historicalEnd =
      older && creation === undefined && failure === undefined ? deploysEnd : undefined;
    if (release.standing === "live" || historicalEnd !== undefined) {
      // Known only from its own rollout's end, else its own deploys' ends: never another
      // release's rollout, nor when HQ made it.
      const liveAt = historicalEnd ?? rolloutEnd(tag) ?? deploysEnd;
      events.push({
        key: `release-ended:${tag}:live`,
        tag,
        outcome: "live",
        taggedAt,
        endedAt: liveAt ?? taggedAt,
        ...(liveAt === undefined ? {} : { liveAt }),
        cause: undefined,
        stillRuns: undefined,
        ...(historicalEnd === undefined ? {} : { historical: true }),
        ...(release.rollbackOf === undefined ? {} : { rollbackOf: release.rollbackOf }),
      });
      continue;
    }
    if (creation === undefined && failure === undefined) continue;
    events.push({
      key: `release-ended:${tag}:failed`,
      tag,
      outcome: "failed",
      taggedAt,
      endedAt: creation?.endedAt ?? failure?.at ?? rolloutEnd(tag) ?? taggedAt,
      // What it could not create comes first: HQ refusing its deploys follows from it.
      cause:
        creation !== undefined
          ? creationFailedWords(creation.services)
          : failure === undefined
            ? undefined
            : causeOf(failure),
      // What ran when it failed is known only while production has not moved since.
      stillRuns:
        live !== undefined && Date.parse(live.taggedAt) < Date.parse(taggedAt)
          ? live.tag
          : undefined,
    });
  }
  // `toSorted` is not in Hermes, so the copy is explicit.
  return [...events].sort((left, right) => left.endedAt.localeCompare(right.endedAt));
}

/**
 * When release `tag` went live in Production, the one answer every surface that says so reads (a
 * live change's card, Production's row): its live outcome's known moment (`releaseEndedEvents`),
 * none where the flow knows none.
 */
export function releaseLiveAt(
  ended: ReadonlyArray<Pick<ReleaseEndedEvent, "tag" | "outcome" | "liveAt">>,
  tag: string | undefined,
): string | undefined {
  return tag === undefined
    ? undefined
    : ended.find((event) => event.tag === tag && event.outcome === "live")?.liveAt;
}

/**
 * The releases that landed in Production, oldest first, each with the changes it took live and a
 * roll back took out (`Release.history`) and when it went live (`releaseLiveAt`): the release
 * production runs and every approved one before it whose release did not fail. One newer than what
 * production runs is still on its way, and has moved nothing yet.
 */
export function landedReleases(
  /** Newest first, as the flow lists them. */
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "history">>,
  ended: ReadonlyArray<Pick<ReleaseEndedEvent, "tag" | "outcome" | "liveAt">>,
): ReadonlyArray<LandedRelease> {
  const liveAt = releases.findIndex((release) => release.standing === "live");
  if (liveAt < 0) return [];
  const failed = new Set(ended.flatMap(({ tag, outcome }) => (outcome === "failed" ? [tag] : [])));
  return releases
    .slice(liveAt)
    .filter(
      ({ tag, verdict, standing }) =>
        verdict === "approved" && standing !== "deploy-failed" && !failed.has(tag),
    )
    .map(({ tag, history }) => {
      const at = releaseLiveAt(ended, tag);
      return {
        tag,
        ...(at === undefined ? {} : { at }),
        took: history?.changes.map(({ number }) => number) ?? [],
        removed: history?.removed?.map(({ number }) => number) ?? [],
      };
    })
    .reverse();
}
