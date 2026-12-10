/**
 * Release and rollback — decided here, made in HQ as the person (SPEC §3.2d; main C01–C37).
 *
 * A release is HQ's record of one tag `v{x.y.z}` on the recipe repository's `main`, listing the
 * whole commit each production service runs from then on (`@t3tools/shared/hqRelease`). HQ makes
 * it of what the offer showed, approved at birth, and production follows the newest approved one.
 *
 * ## What the button shows before it is pressed
 *
 * Per service, the commit its repository's `main` holds against what production runs — read from
 * the sha in the deployed **version's name**, never from a branch head. A service whose two shas
 * already match is not a change; the release still lists it, because a release lists what
 * production should run, not what is new.
 *
 * ## What a release lists: what is merged (D28)
 *
 * Each repository's `main`, always — never what a stage happens to be running. A project may have
 * no stage at all; one that has a stage has it as a place that runs `main` too, not as a gate the
 * release waits behind (the owner, 2026-09-18: "I hope that even with stage prod release is not
 * tied to stage in any way").
 *
 * ## Who may
 *
 * HQ's rule (SPEC §3.3a): Basic user or above on production, and only where there is one. HQ
 * streams its decision beside the application (`can`'s `release`), and the button is offered by
 * it; HQ asks it again at the press, and a refusal that arrives anyway is shown in HQ's words.
 *
 * ## Rollback
 *
 * A new release listing an earlier release's entries, under the next name: a name is never
 * reused, so going back is going forward to the same contents — which is also the only form that
 * leaves a record of when it happened.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module release
 */

import type { HqRepoRemote, RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { compareReleaseTags, type Release, type ReleaseRollout } from "@t3tools/shared/hqRelease";

import type { HqEnvironmentTarget } from "@t3tools/shared/hqEnvironment";
import type { HqGitReleasePreflight, HqReleaseTarget } from "@t3tools/shared/hqRelease";
import type { HqNavigationRollout } from "@t3tools/shared/hqStream";
import { agoWords } from "@t3tools/shared/timeWords";
import type { GitDelivery } from "./gitDelivery.ts";
import type { HqJob } from "./hq/environments.ts";

import type { ReleaseDeployFailure } from "./groupDeploys.ts";
import type { EnvironmentRow } from "./groupRows.ts";
import { sameCommit } from "./versionName.ts";

/** The seven characters a person reads a commit by. */
export function shortCommit(sha: string): string {
  return sha.slice(0, 7);
}

/** One service's commit in a release. */
export interface ReleaseEntry {
  readonly service: string;
  /** The full 40-hex sha; nothing shorter is a release line. */
  readonly commit: string;
}

/** A whole commit sha: 40 hex, or 64 in a SHA-256 repository (`versionName.ts`). */
const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/iu;

/** Whether a tag name is one of ours. */
export function isReleaseTag(tag: string): boolean {
  return /^v\d+\.\d+\.\d+$/u.test(tag);
}

/** One row of what *Release* shows before it is pressed. */
export interface ReleaseComparison {
  readonly service: string;
  /** The sha that would be released, short; `undefined` when the basis has none. */
  readonly candidate: string | undefined;
  /** The sha production runs, short; `undefined` when it runs nothing. */
  readonly production: string | undefined;
  /** Whether this release would move the service at all. */
  readonly changed: boolean;
}

/**
 * Per service, what would be released against what production runs.
 *
 * The candidate is each repository's `main` (`releaseCandidate`), production's side the sha in a
 * deployed version's name; a service whose `main` holds nothing has no candidate and is not
 * released — there is no commit to list, and a release listing a guess is one HQ deploys.
 */
export function compareForRelease(input: {
  /** `{service: full sha}` each repository's default branch holds. */
  readonly candidate: ReadonlyMap<string, string>;
  /** `{service: sha}` from production's version names, whole or short (`deployedCommit`). */
  readonly production: ReadonlyMap<string, string>;
}): ReadonlyArray<ReleaseComparison> {
  const services = [...new Set([...input.candidate.keys(), ...input.production.keys()])].sort(
    (left, right) => left.localeCompare(right, "en"),
  );
  return services.map((service) => {
    const candidate = input.candidate.get(service);
    const production = input.production.get(service);
    return {
      service,
      candidate: candidate === undefined ? undefined : candidate.slice(0, 7),
      production: production === undefined ? undefined : production.slice(0, 7),
      changed: candidate !== undefined && !sameCommit(production, candidate),
    };
  });
}

/** The HQ roster as the Git candidate lists it, including repositories it cannot send. */
export interface GitReleaseRepository {
  readonly repository: string;
  readonly sha: string | null;
  readonly remote: HqRepoRemote | null | undefined;
  readonly included: boolean;
  readonly reason: string | undefined;
}

/** Review consumes the attachment-bound standing and HQ rights supplied by the data layer. */
export interface GitReleaseReviewFacts {
  readonly attachment: HqReleaseTarget & {
    readonly target: Extract<HqEnvironmentTarget, { readonly kind: "git" }>;
  };
  readonly delivery: GitDelivery | undefined;
  readonly replaceTokenPermission: ReleaseGate | undefined;
  readonly repositories: ReadonlyArray<GitReleaseRepository> | undefined;
  /** HQ's ready preflight of every listed repository (`readyGitPreflight`): what a release sends. */
  readonly preflight?: ReadonlyArray<HqGitReleasePreflight> | undefined;
  /** Why the review's own preflight run got no answer from HQ, while it has none. */
  readonly check?: string | undefined;
}

/** What a Git release says until HQ's preflight vouches for what it lists. */
export const GIT_PREFLIGHT_PENDING = "Checking the remote branch…";

/**
 * HQ's preflight of a Git release, once it vouches for exactly what the release lists: a ready
 * review of each entry's repository at its commit, against the attachment's branch and the remote
 * HQ holds now. None until every entry has one; HQ checks each again at the press. The reviews of a
 * release of chosen merges (`cut`, the answer to a preflight that named its selection) are of the
 * commits HQ cut, which only HQ derives, so their commit is not the entry's.
 */
export function readyGitPreflight(input: {
  readonly entries: ReadonlyArray<ReleaseEntry>;
  readonly branch: string;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly reviews: Readonly<Record<string, HqGitReleasePreflight>> | undefined;
  readonly cut?: true;
}): ReadonlyArray<HqGitReleasePreflight> | undefined {
  if (input.entries.length === 0) return undefined;
  const ready: HqGitReleasePreflight[] = [];
  for (const { service, commit } of input.entries) {
    const review = input.reviews?.[service];
    const remote = input.repos?.find((repo) => repo.name === service)?.remote;
    if (
      review === undefined ||
      remote == null ||
      review.verdict !== "ready" ||
      (input.cut === undefined && review.sha !== commit) ||
      review.ref !== `refs/heads/${input.branch}` ||
      review.remote.url !== remote.url ||
      review.remote.repositoryId !== remote.repositoryId ||
      // The same credential's instant: HQ's repositories trim it, its preflight keeps microseconds.
      remote.keptAt === null ||
      review.remote.keptAt === null ||
      Date.parse(review.remote.keptAt) !== Date.parse(remote.keptAt)
    )
      return undefined;
    ready.push(review);
  }
  return ready;
}

/**
 * What a release would list, from the application's repositories as HQ answers them (C01): each
 * production runtime at its repository's `main` — a runtime whose repository has nothing on `main`
 * yet lists nothing — and the recipe repository's `main`, which the release tags; `undefined` where
 * it has none.
 */
export function releaseCandidate(
  input: (
    | {
        /** The repository each production runtime builds from, by hostname (`AppRecipe`). */
        readonly productionRepositories: ReadonlyMap<string, string>;
        readonly target?: Extract<HqEnvironmentTarget, { readonly kind: "zerops" }> | undefined;
      }
    | {
        readonly target: Extract<HqEnvironmentTarget, { readonly kind: "git" }>;
        readonly productionRepositories?: never;
      }
  ) & {
    readonly repos: ReadonlyArray<RepoListEntry>;
  },
): {
  readonly candidate: ReadonlyMap<string, string>;
  readonly groupHead: string | undefined;
  readonly repositories?: ReadonlyArray<GitReleaseRepository>;
} {
  const heads = new Map(
    input.repos.flatMap((repo) => (repo.mainHead === null ? [] : [[repo.name, repo.mainHead]])),
  );
  if (input.target?.kind === "git") {
    const repositories = input.repos
      .filter((repo) => repo.name !== RECIPE_REPO)
      .map((repo): GitReleaseRepository => ({
        repository: repo.name,
        sha: repo.mainHead,
        remote: repo.remote,
        included: repo.remote != null && repo.mainHead !== null,
        reason:
          repo.remote == null
            ? "No remote is connected."
            : repo.mainHead === null
              ? "No commit on main."
              : undefined,
      }));
    return {
      candidate: new Map(
        repositories.flatMap((repo) =>
          repo.included && repo.sha !== null ? [[repo.repository, repo.sha] as const] : [],
        ),
      ),
      groupHead: heads.get(RECIPE_REPO),
      repositories,
    };
  }
  const candidate = new Map(
    [...(input.productionRepositories ?? [])].flatMap(([hostname, repo]) => {
      const head = heads.get(repo);
      return head === undefined ? [] : [[hostname, head] as const];
    }),
  );
  return { candidate, groupHead: heads.get(RECIPE_REPO) };
}

/** What a release would list: every service the basis has a commit for. */
export function releaseEntries(
  candidate: ReadonlyMap<string, string>,
): ReadonlyArray<ReleaseEntry> {
  return [...candidate.entries()]
    .filter(([, commit]) => FULL_SHA.test(commit))
    .map(([service, commit]) => ({ service, commit: commit.toLowerCase() }));
}

export type ReleaseGate =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason: string;
      /** Set where HQ's own rule said no — not where it could not be asked. */
      readonly refusedBy?: "hq";
    };

/** Nothing is on `main` to release — a group whose Mates have landed nothing. */
export const RELEASE_NOTHING_MERGED = "Nothing is merged to release.";
/**
 * Production already runs every commit `main` holds, so the release would list
 * production's own state back to it and HQ would redeploy what is live. A
 * release still lists an unchanged service (that is what a release is); one
 * where *nothing* moved is not a release.
 */
export const RELEASE_NOTHING_NEW_ON_MAIN = "Production already runs what is merged.";
/** The owner's nothing-to-release verdict, in its existing words, for every review surface. */
export function releaseNothingReason(gate: ReleaseGate | undefined): string | undefined {
  if (gate === undefined || gate.allowed) return undefined;
  return gate.reason === RELEASE_NOTHING_MERGED || gate.reason === RELEASE_NOTHING_NEW_ON_MAIN
    ? gate.reason
    : undefined;
}
/** A release is a production's: an application with none has nothing to release to. */
export const RELEASE_NO_PRODUCTION = "There is no production to release to.";
/** Who may release is not known yet: HQ's rule has nothing to be asked over. */
export const RELEASE_CHECKING = "Checking what can be released…";
/** A release tagged and not yet running: another tag now would be a second release of it. */
export function releaseInFlightReason(tag: string): string {
  return `Releasing ${tag}…`;
}

/** How HQ judged a release, at its birth: approved, or refused (`Release.state`). */
export type ReleaseVerdict = Release["state"];

/** The newest release, for {@link releaseInFlight}. */
interface ReleaseAttempt {
  readonly tag: string;
  readonly verdict: ReleaseVerdict;
}

/**
 * Where HQ's deploy of the newest release to production stands, by what HQ streams of it in each
 * production environment (`HqEnvironment.release`, one per production): on its way until every
 * production's word on it says it ended; ended then — landed where every one says all of it went
 * live. A release HQ ended with no rollout of its own (made before rollouts were, or recorded from
 * git) is ended. Nothing where HQ says nothing of this release — a production naming another, or
 * none, an HQ that tells no release's end, no production at all — and nothing for a release HQ
 * refused, which deploys nothing: what HQ has not said is never on its way. HQ follows
 * each build to its end, so nothing here waits on a clock.
 */
function releaseDeploy(input: {
  readonly newest: ReleaseAttempt | undefined;
  /** Each production environment's newest release; `undefined` where HQ tells none. */
  readonly rollouts: ReadonlyArray<ReleaseRollout | null | undefined>;
}):
  | {
      readonly tag: string;
      readonly ended: boolean;
      /** Whether all of it went live; `undefined` where a Core does not say. */
      readonly landed: boolean | undefined;
    }
  | undefined {
  const { newest } = input;
  if (newest === undefined || newest.verdict === "refused") return undefined;
  const its = input.rollouts.filter(
    (rollout): rollout is ReleaseRollout => rollout != null && rollout.tag === newest.tag,
  );
  if (its.length === 0) return undefined;
  return {
    tag: newest.tag,
    ended: its.every((rollout) => rollout.ended),
    landed: its.some((rollout) => rollout.landed === undefined)
      ? undefined
      : its.every((rollout) => rollout.landed === true),
  };
}

/** The release tag on its way to production (`releaseDeploy`), or `undefined`. */
export function releaseInFlight(input: Parameters<typeof releaseDeploy>[0]): string | undefined {
  const deploy = releaseDeploy(input);
  return deploy === undefined || deploy.ended ? undefined : deploy.tag;
}

/**
 * The newest release HQ ended landed — all of it live, by HQ's word — while production's own
 * services do not yet say they run it, or `undefined`: still on its way to the person, so
 * production's line keeps saying it releases instead of what it ran before (at 8x CPU it read
 * "Not released yet" for a frame between Releasing and Running). Evidence alone ends it: every
 * production runs each commit it lists. A production running something HQ's releases never
 * listed, or a hand-named deploy, says so itself; a release that lists nothing, or one HQ ended
 * without saying it landed, is never held, since nothing could confirm it.
 */
export function releaseLanding(input: {
  readonly newest: (ReleaseAttempt & Pick<FlowRelease, "entries">) | undefined;
  readonly rollouts: ReadonlyArray<ReleaseRollout | null | undefined>;
  /** HQ's earlier releases: what production may still run until it catches up. */
  readonly earlier: ReadonlyArray<Pick<FlowRelease, "entries">>;
  /**
   * What each production's services run, `{hostname: sha}` (`deployedCommit`): `null` for a name
   * that is not a commit, absent where the service runs nothing.
   */
  readonly productions: ReadonlyArray<ReadonlyMap<string, string | null>>;
}): string | undefined {
  const { newest } = input;
  const deploy = releaseDeploy(input);
  if (newest === undefined || deploy?.ended !== true || deploy.landed !== true) return undefined;
  if (newest.entries.length === 0) return undefined;
  let behind = false;
  for (const running of input.productions)
    for (const entry of newest.entries) {
      if (!running.has(entry.service)) {
        behind = true;
        continue;
      }
      const commit = running.get(entry.service) ?? undefined;
      if (sameCommit(commit, entry.commit)) continue;
      const before = input.earlier.some((release) =>
        release.entries.some(
          (listed) => listed.service === entry.service && sameCommit(commit, listed.commit),
        ),
      );
      if (!before) return undefined;
      behind = true;
    }
  return behind ? newest.tag : undefined;
}

/** The newest release HQ ended without all of it going live, and HQ's words for why. */
export interface ReleaseStall {
  readonly tag: string;
  /** When HQ ended its last job of it (`ReleaseRollout.endedAt`); `undefined` where unsaid. */
  readonly at: string | undefined;
  /**
   * HQ's words, each once: its rollout's note, each service it left out ("api: …", never one it
   * stopped on purpose), each release job it skipped or superseded. None where HQ could not tell —
   * a job it ended `unresolved` — or said nothing: the deploy's outcome is unknown.
   */
  readonly reasons: ReadonlyArray<string>;
}

/**
 * The newest release, once HQ ended its deploy to production saying some of it did not go live
 * (`releaseDeploy`), with HQ's words for why; `undefined` otherwise: one that landed waits for
 * production's own word that it runs it, and one a Core says nothing of landing of is never
 * called stalled.
 */
export function releaseStalled(
  input: Parameters<typeof releaseDeploy>[0] & {
    /** HQ's notes on the application's recent rollouts (`HqNavigationRollout`), by rollout id. */
    readonly notes: ReadonlyArray<HqNavigationRollout> | undefined;
    /** Each production service's newest job (`ReleaseDeploys.jobs`). */
    readonly jobs: ReadonlyArray<HqJob>;
  },
): ReleaseStall | undefined {
  const deploy = releaseDeploy(input);
  if (deploy?.ended !== true || deploy.landed !== false) return undefined;
  const its = input.rollouts.filter(
    (rollout): rollout is ReleaseRollout => rollout != null && rollout.tag === deploy.tag,
  );
  const reasons = new Set<string>();
  for (const rollout of its) {
    const note = input.notes?.find((entry) => entry.id === rollout.id)?.note?.trim();
    if (note !== undefined && note.length > 0) reasons.add(note);
  }
  const waitedOn = new Set(its.flatMap((rollout) => rollout.leftOut.map((left) => left.job)));
  for (const job of input.jobs) {
    const reason = job.reason?.trim();
    const released = (job.cause === "release" && job.ref === deploy.tag) || waitedOn.has(job.id);
    if (
      released &&
      job.service !== null &&
      (job.state === "skipped" || job.state === "superseded") &&
      reason !== undefined &&
      reason.length > 0
    )
      reasons.add(`${job.service}: ${reason}`);
  }
  for (const left of its.flatMap((rollout) => rollout.leftOut))
    if (left.stopped === undefined && left.job === null)
      reasons.add(`${left.service}: ${left.reason}`);
  const at = its
    .map((rollout) => rollout.endedAt)
    .filter((ended): ended is string => ended !== null)
    .reduce<string | undefined>(
      (latest, ended) => (latest === undefined || ended > latest ? ended : latest),
      undefined,
    );
  return { tag: deploy.tag, at, reasons: [...reasons] };
}

/** The one word beside a release's dot (R5). */
export function releaseWord(verdict: ReleaseVerdict): string {
  return verdict === "approved" ? "Approved" : "Refused";
}

/** A release as HQ records it, as the flow lists it: approved or refused, and when it was made. */
export function flowReleaseOf(release: Release): FlowRelease {
  const entries = release.entries.map(({ service, sha }) => ({ service, commit: sha }));
  return {
    ...(release.problems === undefined ? {} : { problems: release.problems }),
    tag: release.tag,
    verdict: release.state,
    detail: release.reason ?? undefined,
    line: entries.map((entry) => `${entry.service} ${shortCommit(entry.commit)}`).join(" · "),
    entries,
    taggedAt: release.at,
    by: release.by,
    ...(release.history === undefined ? {} : { history: release.history }),
    ...(release.rollbackOf === null ? {} : { rollbackOf: release.rollbackOf }),
  };
}

/** One release of the application, as HQ judged it. */
export interface FlowRelease {
  readonly problems?: Release["problems"] | undefined;
  readonly history?: Release["history"];
  readonly tag: string;
  readonly verdict: ReleaseVerdict;
  /** Why HQ refused it, when it did. */
  readonly detail: string | undefined;
  /** `api 3f9c1b2 · web 77ab0e1` — what it lists, short. */
  readonly line: string;
  /** What it lists, whole commits. */
  readonly entries: ReadonlyArray<ReleaseEntry>;
  /** When HQ made it. */
  readonly taggedAt: string;
  /** Who asked for it: their Zerops user id, as HQ records it; absent on a release not from HQ. */
  readonly by?: string | undefined;
  /** The release it rolls production back to, where it is a roll back. */
  readonly rollbackOf?: string | undefined;
}

export interface FlowReleaseRow extends FlowRelease {
  /**
   * Where it stands against production: it runs there, or its deploy failed. `undefined` while
   * neither is known: the row says HQ's verdict.
   */
  readonly standing: "live" | "deploy-failed" | undefined;
  /** The word beside the dot — Live, Deploy failed, else HQ's Approved or Refused. */
  readonly word: string;
  /** Whether *Roll back to this* is offered. */
  readonly rollBack: boolean;
  /** Each commit, with its service, whose production deploy failed; on a Deploy failed row only. */
  readonly failedEntries: ReadonlyArray<ReleaseEntry>;
}

const NO_ENTRIES: ReadonlyArray<ReleaseEntry> = [];

/** A release as far as telling what runs it needs. */
type ReleaseListing = Pick<FlowRelease, "tag" | "entries" | "verdict">;

/**
 * The release `running` runs: the newest every commit of which it runs, commit to commit
 * (`sameCommit`), or `undefined`. A refused release never deployed, and one that lists nothing
 * names nothing it could run. `running` is `{hostname: sha}`, whole or short (`deployedCommit`).
 *
 * Over production, it is the release that reads Live. The newest, because a roll-back is a new
 * release of an earlier one's entries, and two releases then list the same commits; only the
 * later one is what production was last moved to.
 *
 * Over one stop's services, it is the release the stop is named by. A release lists every
 * service, and one that moved only some of them leaves the others running a commit an earlier tag
 * named first: Beviro's production ran medusa's commit from v0.1.9 through v0.1.13, and read
 * v0.1.9 because medusa was its first labelled service.
 */
export function releaseRunBy(
  releases: ReadonlyArray<ReleaseListing>,
  running: ReadonlyMap<string, string>,
): string | undefined {
  return releases.find((release) => release.verdict !== "refused" && runsAll(release, running))
    ?.tag;
}

/** Whether `running` runs every commit the release lists; one that lists nothing names nothing. */
function runsAll(release: Pick<FlowRelease, "entries">, running: ReadonlyMap<string, string>) {
  return (
    release.entries.length > 0 &&
    release.entries.every((entry) => sameCommit(running.get(entry.service), entry.commit))
  );
}

/**
 * The stop's row named by `tag` ({@link releaseRunBy}): its version's name and label, and the
 * line that spells them.
 *
 * The version keeps the first labelled service's commit (`sha`, `commit`) — the rule the row was
 * built by, and a commit the release lists too. That commit is what `sameVersion` compares against
 * the platform's answer, so the release name rides on the row only while the platform names the
 * same deploy. Its tagger is dropped: it tagged the release that service was last deployed by,
 * which may be an older one than the tag the stop is now named by.
 */
export function nameStopByRelease<Row extends EnvironmentRow>(row: Row, tag: string): Row {
  return {
    ...row,
    version: { ...row.version, name: tag, label: tag, taggedBy: undefined },
    line: `${row.source} · ${tag}`,
  };
}

/**
 * Each commit the release lists, and production does not run, whose production deploy failed as
 * that release's (`ReleaseDeployFailure`: its rollout's job, or one it left a service out for);
 * none where none did. Another release's failure of the same commit is that release's.
 */
function deployFailed(
  release: FlowRelease,
  production: ReadonlyMap<string, string>,
  failed: ReadonlyArray<ReleaseDeployFailure>,
): ReadonlyArray<ReleaseEntry> {
  return release.entries.filter(
    (entry) =>
      !sameCommit(production.get(entry.service), entry.commit) &&
      failed.some(
        (failure) =>
          failure.tag === release.tag &&
          failure.service === entry.service &&
          (sameCommit(failure.sha, entry.commit) || sameCommit(entry.commit, failure.sha)),
      ),
  );
}

/** A version production ran or runs, as the Board's Live lane offers it to pick. */
export interface LiveVersion {
  readonly tag: string;
  /** Production runs it now. */
  readonly live: boolean;
  /** When it was released, in words (`taggedAt`, the one time HQ keeps): its tooltip. */
  readonly when: string;
  /** When it was released (`taggedAt`). */
  readonly at: string;
}

/**
 * The versions the Board's Live lane offers, newest first: the one production runs and every
 * approved release before it, each with when it was released. A release newer
 * than production's is on its way, not live, and one HQ refused or whose deploy failed never
 * ran there: none of them is offered. Where nothing says which one production runs, every approved release is.
 */
export function liveVersions(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "taggedAt">>,
  nowMs: number,
): ReadonlyArray<LiveVersion> {
  const ran = releases.filter(
    (release) => release.verdict !== "refused" && release.standing !== "deploy-failed",
  );
  const live = ran.findIndex((release) => release.standing === "live");
  return ran.slice(Math.max(0, live)).map((release) => {
    const runs = release.standing === "live";
    const ago = agoWords(release.taggedAt, nowMs, { style: "sentence" });
    const released = ago === undefined ? "released earlier" : `released ${ago}`;
    return {
      tag: release.tag,
      live: runs,
      when: runs ? `Production runs it, ${released}` : `R${released.slice(1)}`,
      at: release.taggedAt,
    };
  });
}

const sinceDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/**
 * Live's line beside its heading while no version is picked: the version Production runs and the
 * day it was released ("v0.4.2 since Nov 1"); `null` while nothing says which version runs.
 */
export function liveSince(versions: ReadonlyArray<LiveVersion>): string | null {
  const runs = versions.find((version) => version.live);
  if (runs === undefined) return null;
  const at = Date.parse(runs.at);
  return Number.isNaN(at) ? runs.tag : `${runs.tag} since ${sinceDay.format(at)}`;
}

/**
 * A release's row, given its place in the newest-first list and what production runs.
 *
 * `deploys.live` says whether this is the release {@link releaseRunBy} names over production — the caller decides,
 * since only the newest of the releases that match reads Live. The live release offers no roll
 * back: going back to it would be a tag that changes nothing — nor does an older tag listing the
 * same commits, which a roll-back leaves behind (the live one's entries, released again). Nor does
 * the newest, which is what production was last moved to; a release HQ refused was never
 * deployed, so there is nothing to go back to.
 */
export function releaseRow(
  release: FlowRelease,
  index: number,
  deploys: {
    /** `{service: sha}` production runs, whole or short (`deployedCommit`). */
    readonly production: ReadonlyMap<string, string>;
    /** The production deploys that failed, each as a release's (`ReleaseDeploys.failed`). */
    readonly failed: ReadonlyArray<ReleaseDeployFailure>;
    readonly live: boolean;
  },
): FlowReleaseRow {
  const line =
    release.verdict === "refused" && release.detail !== undefined ? release.detail : release.line;
  if (deploys.live && release.verdict !== "refused")
    return {
      ...release,
      line,
      standing: "live",
      word: "Live",
      rollBack: false,
      failedEntries: NO_ENTRIES,
    };
  const failedEntries =
    release.verdict === "refused"
      ? NO_ENTRIES
      : deployFailed(release, deploys.production, deploys.failed);
  if (failedEntries.length > 0)
    return {
      ...release,
      line,
      standing: "deploy-failed",
      word: "Deploy failed",
      rollBack: false,
      failedEntries,
    };
  return {
    ...release,
    failedEntries: NO_ENTRIES,
    line,
    standing: undefined,
    word: releaseWord(release.verdict),
    rollBack: index > 0 && release.verdict === "approved" && !runsAll(release, deploys.production),
  };
}

/**
 * The release a Roll back takes production to: the newest one older than the release it runs that
 * may be rolled back to. None while nothing says which release production runs.
 */
export function rollBackTarget(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing" | "rollBack">>,
): string | undefined {
  return rollBackTags(releases)[0];
}

/**
 * Every release a Roll back may take production to, newest first: the ones older than the release
 * it runs that may be rolled back to. None while nothing says which release production runs.
 */
export function rollBackTags(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing" | "rollBack">>,
): ReadonlyArray<string> {
  const live = releases.findIndex((release) => release.standing === "live");
  if (live === -1) return [];
  return releases.slice(live + 1).flatMap((release) => (release.rollBack ? [release.tag] : []));
}

/** Whether two releases list the same commits, service by service. */
function sameEntries(left: ReleaseListing, right: ReleaseListing): boolean {
  const commits = (release: ReleaseListing) =>
    release.entries
      .map(({ service, commit }) => `${service}=${commit.toLowerCase()}`)
      .sort()
      .join(",");
  return left.entries.length > 0 && commits(left) === commits(right);
}

/**
 * The release a roll back went back to: a roll back is a new tag listing an earlier release's
 * commits (`rollBack`), so a release listing exactly an earlier one's — the one that first shipped
 * them, HQ refused none — is that one again. What it carried, compared from the release before it,
 * goes back and lists nothing, so its row says this instead. `undefined` for any other release, and
 * for one listing what the release just before it listed: nothing went back.
 */
export function rolledBackTo(
  release: ReleaseListing,
  releases: ReadonlyArray<ReleaseListing>,
): string | undefined {
  const earlier = releases
    .filter(
      (entry) => entry.verdict !== "refused" && compareReleaseTags(entry.tag, release.tag) < 0,
    )
    .sort((left, right) => compareReleaseTags(left.tag, right.tag));
  const previous = earlier.at(-1);
  if (previous === undefined || sameEntries(previous, release)) return undefined;
  return earlier.find((entry) => sameEntries(entry, release))?.tag;
}
