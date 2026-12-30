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
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type {
  Release,
  ReleaseEffect,
  HqReleaseStanding,
  ReleaseStandingPart,
  ServiceContainers,
} from "@t3tools/shared/hqRelease";

import type { HqEnvironmentTarget } from "@t3tools/shared/hqEnvironment";
import type { HqGitReleasePreflight, HqReleaseTarget } from "@t3tools/shared/hqRelease";
import { agoWords } from "@t3tools/shared/timeWords";
import type { GitDelivery } from "./gitDelivery.ts";
import { RELEASE_GATE_WORDS } from "./hq/refusals.ts";
import type { EnvironmentRow } from "./groupRows.ts";
import { PLACE_STATE_WORDS } from "./phaseWords.ts";
import { sameCommit, shortCommit } from "./versionName.ts";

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
 * HQ holds now. None until every entry has one; HQ checks each again at the press.
 */
export function readyGitPreflight(input: {
  readonly entries: ReadonlyArray<ReleaseEntry>;
  readonly branch: string;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly reviews: Readonly<Record<string, HqGitReleasePreflight>> | undefined;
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
      review.sha !== commit ||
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
 * A ready preflight (`readyGitPreflight`) as the review of a release named `tag`: none while a
 * repository's answer is of another tag, as when the person changed the version since it was asked,
 * since its tag push and the workflows it may start are that answer's.
 */
export function gitPreflightOfTag(
  preflight: ReadonlyArray<HqGitReleasePreflight> | undefined,
  tag: string | undefined,
): ReadonlyArray<HqGitReleasePreflight> | undefined {
  if (preflight === undefined || tag === undefined) return undefined;
  return preflight.every((review) => review.tag === undefined || review.tag.name === tag)
    ? preflight
    : undefined;
}

/** A Git release's tag pushes to GitHub, as its preflight answered them (`releaseTagsSaid`). */
export function gitTagPushes(
  preflight: ReadonlyArray<HqGitReleasePreflight> | undefined,
): ReadonlyArray<{
  readonly repo: string;
  readonly repository: string;
  readonly workflows: ReadonlyArray<string>;
}> {
  return (preflight ?? []).flatMap(({ repo, tag }) =>
    tag === undefined ? [] : [{ repo, repository: tag.repository, workflows: tag.workflows }],
  );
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
              ? "Nothing merged yet."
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

/**
 * Whether the release offered now carries what a stopped one did not: another service, or another
 * commit of one of its services. `false` while nothing is offered: releasing again is the same one.
 */
export function offersMoreThan(
  stopped: ReadonlyArray<ReleaseEntry>,
  offered: ReadonlyArray<ReleaseEntry>,
): boolean {
  return offered.some(({ service, commit }) => {
    const was = stopped.find((entry) => entry.service === service);
    return was === undefined || !sameCommit(was.commit, commit);
  });
}

export type ReleaseGate =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason: string;
      /**
       * Under {@link RELEASE_CHECKING}: the input the release is still read from, for the tab's
       * diagnostics (`release-waiting`); never a person's words.
       */
      readonly waitingOn?: string;
    };

/** Nothing is on `main` to release — a group whose Mates have landed nothing. */
export const RELEASE_NOTHING_MERGED = RELEASE_GATE_WORDS["nothing-merged"];
/**
 * Production already runs every commit `main` holds, so the release would list
 * production's own state back to it and HQ would redeploy what is live. A
 * release still lists an unchanged service (that is what a release is); one
 * where *nothing* moved is not a release.
 */
export const RELEASE_NOTHING_NEW_ON_MAIN = RELEASE_GATE_WORDS["nothing-new"];
/**
 * What is merged since the last release changes only recipe tiers other than Production's (a
 * `nothing-new` gate with the offer's `otherTiers`): nothing to release now. It doesn't say the next
 * release takes it along, because none carries a new value of a variable Production already holds.
 */
export const RELEASE_OTHER_TIERS =
  "What's merged since the last release changes nothing Production runs.";
/** The owner's nothing-to-release verdict, in its existing words, for every review surface. */
export function releaseNothingReason(gate: ReleaseGate | undefined): string | undefined {
  if (gate === undefined || gate.allowed) return undefined;
  return gate.reason === RELEASE_NOTHING_MERGED ||
    gate.reason === RELEASE_NOTHING_NEW_ON_MAIN ||
    gate.reason === RELEASE_OTHER_TIERS
    ? gate.reason
    : undefined;
}
/** A release is a production's: an application with none has nothing to release to. */
export const RELEASE_NO_PRODUCTION = RELEASE_GATE_WORDS["first-setup"];
/**
 * HQ records nothing some Production part runs (its offer's `fromRoot`): beside an open gate, what
 * nobody can tell and what a release takes.
 */
export const RELEASE_FROM_ROOT =
  "Mate can't tell which of these Production already has · a release takes everything merged";
/** Who may release is not known yet: HQ's rule has nothing to be asked over. */
export const RELEASE_CHECKING = "Checking what can be released…";
/** A release tagged and not yet running: another tag now would be a second release of it. */
export function releaseInFlightReason(tag: string): string {
  return `Releasing ${tag}…`;
}

/** How HQ judged a release, at its birth: approved, or refused (`Release.state`). */
type ReleaseVerdict = Release["state"];

/**
 * Where a release stands in production, in HQ's word (`Release.standing`). HQ alone decides it: a
 * word this build does not know, or none, is `not_known`.
 */
export type ReleaseStandingWord =
  | "waiting"
  | "rolling"
  | "live"
  | "was_live"
  | "failed"
  | "refused"
  | "not_known";

const STANDING_WORDS: ReadonlySet<string> = new Set<ReleaseStandingWord>([
  "waiting",
  "rolling",
  "live",
  "was_live",
  "failed",
  "refused",
  "not_known",
]);

/** HQ's word on where a release stands, as this build reads it. */
export function standingWordOf(
  standing: Pick<HqReleaseStanding, "word"> | undefined,
): ReleaseStandingWord {
  const word = standing?.word;
  return word !== undefined && STANDING_WORDS.has(word)
    ? (word as ReleaseStandingWord)
    : "not_known";
}

/** Whether a release still moves to production. */
export const releaseOpen = (standing: ReleaseStandingWord): boolean =>
  standing === "waiting" || standing === "rolling";

/** Whether production ran the release, whatever it runs now. */
export const releaseWentLive = (standing: ReleaseStandingWord): boolean =>
  standing === "live" || standing === "was_live";

/**
 * The moment a release is dated by and its clock counts from: when it went live, or when what runs
 * of it began; when it was made where it did not go live.
 */
export const releaseMoment = (
  release: Pick<FlowRelease, "standing" | "standingAt" | "taggedAt" | "onItsWay">,
): string =>
  release.onItsWay?.since ??
  (releaseWentLive(release.standing) || releaseOpen(release.standing)
    ? (release.standingAt ?? release.taggedAt)
    : release.taggedAt);

/** What a release's row says where HQ sent none of what did not go live. */
export const RELEASE_DIDNT_GO_LIVE = "Didn't go live";
/** What a release's row says where HQ can't tell how its deploy ended. */
export const RELEASE_STATUS_UNKNOWN = "Deploy status unknown";
/** The same of a release named, where a line says it. */
export const releaseUnknownWords = (tag: string | undefined): string =>
  tag === undefined ? RELEASE_STATUS_UNKNOWN : `${RELEASE_STATUS_UNKNOWN} for ${tag}`;

/** An effect with why its service runs one container, where its setup says so (`ServiceContainers`). */
export type FlowReleaseEffect = ReleaseEffect & { readonly because?: string | undefined };

/** A release's effects, a service's move to one container with the reason its setup gives. */
export const effectsWithReasons = (
  effects: ReadonlyArray<ReleaseEffect>,
  containers: ReadonlyArray<ServiceContainers> | undefined,
): ReadonlyArray<FlowReleaseEffect> =>
  effects.map((effect) => {
    const because =
      effect.line === "one"
        ? containers?.find(({ service }) => service === effect.service)?.because
        : undefined;
    return because === undefined ? effect : { ...effect, because };
  });

/** A release as HQ records it, as the flow lists it: approved or refused, and when it was made. */
export function flowReleaseOf(release: Release): FlowRelease {
  const standing = standingWordOf(release.standing);
  const entries = release.entries.map(({ service, sha }) => ({ service, commit: sha }));
  return {
    ...(release.problems === undefined ? {} : { problems: release.problems }),
    tag: release.tag,
    verdict: release.state,
    detail: release.failure?.word === "refused" ? (release.failure.why ?? undefined) : undefined,
    standing:
      release.became === undefined
        ? standing
        : release.became.word === "pushed"
          ? "live"
          : release.became.word === "not_sent"
            ? "refused"
            : standingWordOf(release.became),
    became: release.became,
    releaseTarget: release.releaseTarget,
    ...(release.target === "git" || release.became?.word === "pushed" ? { pushed: true } : {}),
    failure: release.failure,
    onItsWay: release.onItsWay,
    standingAt: release.became?.since ?? release.standing?.at ?? undefined,
    parts: release.standing?.parts ?? NO_PARTS,
    line: entries.map((entry) => `${entry.service} ${shortCommit(entry.commit)}`).join(" · "),
    entries,
    taggedAt: release.at,
    by: release.by,
    ...(release.history === undefined ? {} : { history: release.history }),
    effects: effectsWithReasons(release.effects, release.containers),
    tags: release.tags,
    ...(release.rollbackOf === null ? {} : { rollbackOf: release.rollbackOf }),
  };
}

const NO_PARTS: ReadonlyArray<ReleaseStandingPart> = [];

/** One release of the application, as HQ judged it. */
export interface FlowRelease {
  /** Where it stands in production, in HQ's word. */
  readonly standing: ReleaseStandingWord;
  /**
   * When it came to stand there: when it went live, when what still runs of it began, or when it
   * ended.
   */
  readonly standingAt?: string | undefined;
  readonly became?: Release["became"];
  readonly releaseTarget?: Release["releaseTarget"];
  readonly failure?: Release["failure"];
  readonly onItsWay?: Release["onItsWay"];
  /** Where each service it lists, creates or leaves out stands; none where HQ delivered nothing. */
  readonly parts: ReadonlyArray<ReleaseStandingPart>;
  readonly problems?: Release["problems"] | undefined;
  readonly history?: Release["history"];
  /** What it does to its production besides its deploys (`Release.effects`). */
  readonly effects: ReadonlyArray<FlowReleaseEffect>;
  /** Its tag in each code repository and whether GitHub has it (`Release.tags`). */
  readonly tags: Release["tags"];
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
  /** Its production is a Git repository: landing means pushed there, and what runs is not known. */
  readonly pushed?: true | undefined;
}

export interface FlowReleaseRow extends FlowRelease {
  /** The word beside the dot. */
  readonly word: string;
  /** Whether *Roll back to this* is offered. */
  readonly rollBack: boolean;
  /** Each commit, with its service, that did not go live: its part failed or HQ refused it. */
  readonly failedEntries: ReadonlyArray<ReleaseEntry>;
  /** Where not all of it went live, or HQ can't tell: each commit it lists that did. */
  readonly running?: ReadonlyArray<ReleaseEntry> | undefined;
  /** HQ recorded this delivery, but the current inventory does not confirm it. */
  readonly receipt?: { readonly label: string; readonly line: string };
}

export const recordedLive = (row: Pick<FlowReleaseRow, "standing" | "receipt">) =>
  row.standing === "live" || row.receipt !== undefined;

const NO_ENTRIES: ReadonlyArray<ReleaseEntry> = [];

export const releaseMoving = (release: FlowRelease): boolean =>
  release.onItsWay === undefined ? releaseOpen(release.standing) : release.onItsWay !== null;

/** A kept answer with an unknown end cannot give an older page a current failure. */
export function lastReleaseFailure(releases: ReadonlyArray<FlowReleaseRow>) {
  if (releases.some(releaseMoving)) return undefined;
  const newest = releases[0];
  if (newest?.failure === undefined && newest?.standing === "not_known") return undefined;
  return releases.find(({ failure }) => failure?.last === true && !failure.over);
}

/** The latest recorded delivery before the join, or the confirmed release on joined rows. */
export const liveRelease = <R extends Pick<FlowRelease, "standing">>(
  releases: ReadonlyArray<R>,
): R | undefined => releases.find((release) => release.standing === "live");

/**
 * The stop's row named by `tag`, the release that is live there: its version's name and label, and the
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

/** A version production ran or runs, as the Board's Live lane offers it to pick. */
export interface LiveVersion {
  readonly tag: string;
  /** Production runs it now. */
  readonly live: boolean;
  /** When it went live, in words: its tooltip. */
  readonly when: string;
  /** When it went live (`releaseMoment`). */
  readonly at: string;
}

/**
 * The versions the Board's Live lane offers, newest first: the one production runs and every one
 * it ran before, each with when it went live. A release on its way, and one that never went live,
 * are not offered.
 */
export function liveVersions(
  releases: ReadonlyArray<
    Pick<FlowReleaseRow, "tag" | "standing" | "standingAt" | "taggedAt" | "pushed">
  >,
  nowMs: number,
): ReadonlyArray<LiveVersion> {
  return releases
    .filter((release) => releaseWentLive(release.standing))
    .map((release) => {
      const runs = release.standing === "live" && release.pushed !== true;
      const at = releaseMoment(release);
      const ago = agoWords(at, nowMs, { style: "sentence" });
      const released = ago === undefined ? "released earlier" : `released ${ago}`;
      return {
        tag: release.tag,
        live: runs,
        when: runs ? `Production runs it, ${released}` : `R${released.slice(1)}`,
        at,
      };
    });
}

/** The commits a release lists whose parts stand at one of `words`. */
const entriesAt = (
  release: Pick<FlowRelease, "entries" | "parts">,
  ...words: ReadonlyArray<string>
): ReadonlyArray<ReleaseEntry> =>
  release.entries.filter(({ service }) =>
    release.parts.some((part) => part.service === service && words.includes(part.word)),
  );

const listsCommit = (entries: ReadonlyArray<ReleaseEntry>, entry: ReleaseEntry): boolean =>
  entries.some(
    ({ service, commit }) => service === entry.service && sameCommit(commit, entry.commit),
  );

/**
 * Whether production runs commits of a newer release beside the `live` one's: that release ended
 * with only some of its services live.
 */
export function runsNewerParts(
  /** Newest first. */
  releases: ReadonlyArray<Pick<FlowRelease, "standing" | "entries" | "parts">>,
): boolean {
  const at = releases.findIndex((release) => release.standing === "live");
  const live = releases[at];
  return (
    live !== undefined &&
    releases
      .slice(0, at)
      .some(
        (release) =>
          !releaseOpen(release.standing) &&
          entriesAt(release, "live").some((entry) => !listsCommit(live.entries, entry)),
      )
  );
}

/**
 * A release's row, given the release that is `live`, whether production runs parts of a newer
 * one beside it (`runsNewerParts`), and whether the release is `older` than the live one.
 *
 * A roll back is offered to a release that was live, to an older one nobody can tell the end of,
 * since a roll back deploys its commits anew, and to the live one while production runs such parts.
 * It is not offered where the live one already lists all its commits, as after a roll back to it:
 * it would change nothing.
 */
export function releaseRow(
  release: FlowRelease,
  live: Pick<FlowRelease, "entries"> | undefined,
  { mixed = false, older = false, current = false } = {},
): FlowReleaseRow {
  const unanswered =
    release.failure === undefined &&
    !releaseWentLive(release.standing) &&
    !releaseOpen(release.standing);
  const missed = release.standing === "failed" || release.standing === "refused";
  const running =
    missed || release.standing === "not_known" ? entriesAt(release, "live") : NO_ENTRIES;
  const recorded = release.standing === "live";
  const pushed = release.pushed === true;
  const confirmed = current && recorded && !pushed;
  const standing = unanswered
    ? "not_known"
    : recorded && !confirmed
      ? "was_live"
      : release.standing;
  const moving = release.rollbackOf === undefined ? PLACE_STATE_WORDS.releasing : "Rolling back";
  const labels: Record<ReleaseStandingWord, string> = {
    live: pushed ? "Pushed" : "Went live",
    was_live: pushed ? "Pushed" : "Went live",
    waiting: moving,
    rolling: moving,
    failed: "Deploy failed",
    refused: release.verdict === "refused" ? "Refused" : RELEASE_DIDNT_GO_LIVE,
    not_known: RELEASE_STATUS_UNKNOWN,
  };
  const word = confirmed
    ? "Live"
    : (release.became?.label ?? labels[unanswered ? "not_known" : release.standing]);
  const line = confirmed
    ? `Production runs ${release.tag}.`
    : (release.became?.line ??
      (pushed && releaseWentLive(standing)
        ? "The repository's pipeline decides what happens next."
        : recorded
          ? `${release.tag} went live.`
          : (release.detail ?? release.line)));
  return {
    ...release,
    standing,
    word,
    line,
    ...(recorded && !confirmed ? { receipt: { label: word, line } } : {}),
    rollBack:
      (release.standing === "live" && mixed) ||
      ((release.standing === "was_live" || (release.standing === "not_known" && older)) &&
        !release.entries.every((entry) => listsCommit(live?.entries ?? NO_ENTRIES, entry))),
    failedEntries: release.entries.filter(({ service }) =>
      release.failure?.failed.includes(service),
    ),
    ...(running.length === 0 ? {} : { running }),
  };
}

/**
 * The release a Roll back takes production to: of `rollBackTags`, the newest one known to have
 * been live, else the newest. None while nothing says which release production runs.
 */
export function rollBackTarget(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing" | "rollBack" | "receipt">>,
): string | undefined {
  const tags = rollBackTags(releases);
  const ran = tags.find((tag) =>
    releases.some((release) => release.tag === tag && releaseWentLive(release.standing)),
  );
  return ran ?? tags[0];
}

/**
 * Every release a Roll back may take production to, newest first: the ones from the release
 * it runs down that may be rolled back to. None while nothing says which release production runs.
 */
export function rollBackTags(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "standing" | "rollBack" | "receipt">>,
): ReadonlyArray<string> {
  const live = releases.findIndex(recordedLive);
  if (live === -1) return [];
  return releases.slice(live).flatMap((release) => (release.rollBack ? [release.tag] : []));
}
