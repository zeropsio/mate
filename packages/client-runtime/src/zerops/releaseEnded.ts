/**
 * How an application's production releases ended, by where HQ says each stands
 * (`FlowRelease.standing`).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module releaseEnded
 */
import { listWords } from "@t3tools/shared/listWords";
import type { LandedRelease } from "./changeHistory.ts";
import type { ReleaseEndedEvent } from "./projectFlow.ts";
import { recordedLive, releaseWentLive, type FlowReleaseRow } from "./release.ts";
import { releaseFailure, type ReleaseFailure } from "./releaseFacts.ts";
import { otherVersions } from "./serviceRun.ts";

/** A failure's cause in a clause, as far as the flow knows it. */
function causeOf(failure: ReleaseFailure): string | undefined {
  if (failure.git === undefined && failure.kind === "deploy-failed" && failure.services.length > 0)
    return `${listWords(failure.services)} did not deploy`;
  // HQ's own sentence for a refusal or a stall, its first: said once, without its full stop.
  const words = failure.error?.split(/[;\n]/u)[0]?.trim().replace(/\.$/u, "");
  return words === undefined || words.length === 0 ? undefined : words;
}

/**
 * Release outcomes, oldest first. One on its way has none yet, nor has one HQ can't tell the end
 * of: neither went live nor failed.
 */
export function releaseEndedEvents(
  /** Newest first, as the flow lists them. */
  releases: ReadonlyArray<FlowReleaseRow>,
  /** Production's services as Zerops runs them: a version put there by hand is none of a release's. */
  services: Parameters<typeof otherVersions>[0],
): ReadonlyArray<ReleaseEndedEvent> {
  const byHand = new Set(otherVersions(services).map(({ service }) => service));
  const live = releases.find(recordedLive);
  const liveIndex = live === undefined ? -1 : releases.indexOf(live);
  const events: Array<ReleaseEndedEvent> = [];
  for (const [index, release] of releases.entries()) {
    const { tag, taggedAt, standing, standingAt } = release;
    if (releaseWentLive(standing)) {
      events.push({
        key: `release-ended:${tag}:live`,
        tag,
        outcome: "live",
        taggedAt,
        endedAt: standingAt ?? taggedAt,
        ...(standingAt === undefined ? {} : { liveAt: standingAt }),
        cause: undefined,
        stillRuns: undefined,
        ...(standing === "live" ? {} : { historical: true }),
        ...(release.rollbackOf === undefined ? {} : { rollbackOf: release.rollbackOf }),
        ...(release.pushed === true ? { pushed: true } : {}),
      });
      continue;
    }
    const failure = releaseFailure(release);
    if (failure === undefined || failure.kind === "not-known") continue;
    const ran = (release.running ?? []).map(({ service }) => service);
    const runs = ran.filter((service) => !byHand.has(service));
    const missing = release.failure?.uncreated?.services ?? [];
    events.push({
      key: `release-ended:${tag}:failed`,
      tag,
      outcome: "failed",
      taggedAt,
      endedAt: failure.at ?? taggedAt,
      // What it could not create comes first: HQ refusing its deploys follows from it.
      cause: missing.length > 0 ? `${listWords(missing)} could not be created` : causeOf(failure),
      ...(failure.git === undefined ? {} : { git: failure.git }),
      // What ran when it failed is known only while production has not moved since.
      stillRuns: liveIndex > index && live?.pushed !== true ? live?.tag : undefined,
      ...(release.parts.length === 0 ||
      release.pushed === true ||
      (ran.length === 0 && release.parts.some(({ word }) => word === "not_known")) ||
      // What a person put there may be the same commit: neither that it runs nor that none does.
      (ran.length > 0 && runs.length === 0)
        ? {}
        : { runsOfIt: runs }),
    });
  }
  return events.toSorted((left, right) => left.endedAt.localeCompare(right.endedAt));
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
 * roll back took out (`Release.history`) and when it went live: the one production runs and every
 * one it ran before.
 */
export function landedReleases(
  /** Newest first, as the flow lists them. */
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing" | "standingAt" | "history">>,
): ReadonlyArray<LandedRelease> {
  return releases
    .filter(({ standing }) => releaseWentLive(standing))
    .map(({ tag, history, standingAt }) => ({
      tag,
      ...(standingAt === undefined ? {} : { at: standingAt }),
      took: history?.changes.map(({ number }) => number) ?? [],
      removed: history?.removed?.map(({ number }) => number) ?? [],
    }))
    .reverse();
}
