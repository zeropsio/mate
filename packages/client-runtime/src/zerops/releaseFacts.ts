/**
 * What a release's review says about the release itself — and why it keeps saying it once pressed.
 *
 * The tag, what it replaces, what goes out and where each service deploys from are read from the
 * project as it is offered. A release lands by changing exactly those reads: production runs the
 * new tag, nothing waits for it, every service runs what it deploys. Read again after it lands,
 * the review would describe the release against itself — "replaces v0.1.0 · 0 changes", "stays
 * on", and a roll back to the tag that just went out (measured 2026-10-02). So the facts are taken
 * when it is pressed and carried through Releasing and Released; the live state — production runs
 * it, since when — is the outcome's, beside them.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module releaseFacts
 */

import type { ReleaseRollout } from "@t3tools/shared/hqRelease";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { GroupEnvironmentRowInput } from "./groupDeploys.ts";
import { formatRunClock } from "./runClock.ts";
import type { FlowReleaseRow, ReleaseComparison, ReleaseStall } from "./release.ts";
import type { Moved } from "./releaseCompare.ts";
import type { ProcessPerson } from "./work/processSteps.ts";
import {
  RELEASE_ESTIMATE_MS,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReviewPress,
} from "./reviewVerdict.ts";
import { sameCommit } from "./versionName.ts";

/** A release's own facts, as the review shows them. */
export interface ReleaseFacts {
  /** The version it tags. */
  readonly tag: string;
  /** What production ran as it was offered: what this one replaces, and where a roll back goes. */
  readonly replaces: ReleaseReplaces;
  /** What goes out, per comparison HQ answered (`ZeropsReleaseOffer.contents`). */
  readonly contents: ReadonlyArray<Moved>;
  /** Where: per service, the release it gets, or what it stays on. */
  readonly where: ReadonlyArray<{ readonly service: string; readonly line: string }>;
  /** The production services that redeploy — every one, when the comparison moves none. */
  readonly services: ReadonlyArray<string>;
}

/** The facts as the project reads them now. */
export function releaseFacts(input: {
  readonly tag: string;
  /**
   * Every release of the application: the first release is one with none before it, and the one
   * that stands live is what production runs in full now (`releaseRunBy`) — what this one
   * replaces, as every surface that names what runs says it.
   */
  readonly releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "verdict" | "standing">>;
  readonly contents: ReadonlyArray<Moved>;
  /** Per service, `main` against production (`compareForRelease`). */
  readonly comparison: ReadonlyArray<ReleaseComparison>;
  /** Production's services, for a release that moves none of them. */
  readonly productionServices: ReadonlyArray<string>;
}): ReleaseFacts {
  const moving = input.comparison.filter((row) => row.changed).map((row) => row.service);
  const live = input.releases.find((entry) => entry.standing === "live")?.tag;
  return {
    tag: input.tag,
    replaces:
      live !== undefined && live !== input.tag
        ? { kind: "release", tag: live }
        : input.releases.some((entry) => entry.verdict !== "refused" && entry.tag !== input.tag)
          ? { kind: "unnamed" }
          : { kind: "first" },
    contents: input.contents,
    where: input.comparison.map((row) => ({
      service: row.service,
      line: row.changed ? `gets ${input.tag}` : "stays as it is",
    })),
    services: moving.length === 0 ? input.productionServices : moving,
  };
}

/**
 * The facts the review holds, given what it held and what the project reads now; `undefined`
 * while it holds nothing and shows the project as read.
 *
 * Offered and unpressed, nothing is held: the offer follows the project. From the press — or from
 * the first look at a release already on its way — the facts of that tag are held, and they stay
 * through its landing or its failure. A release that landed before anything was held has nothing
 * true left to hold: what is read now is the state it made.
 */
export function holdReleaseFacts<F extends { readonly tag: string }>(input: {
  readonly held: F | undefined;
  readonly current: F;
  readonly press: ReviewPress;
  readonly outcome: ReleaseOutcome;
}): F | undefined {
  const { held, current, outcome } = input;
  const pressed = input.press.kind === "running" || input.press.kind === "done";
  if (!pressed && outcome.kind === "offered") return undefined;
  if (held !== undefined && held.tag === current.tag) return held;
  // A release that ended before anything was held has nothing true left to hold.
  return outcome.kind === "releasing" || outcome.kind === "offered" ? current : undefined;
}

/**
 * Which tag the review follows, and whether that tag is on its way.
 *
 * The tag this review made, else the one it held — the tag on its way when it was first looked at
 * — else the one on its way now, else the next version offered. Held, because the tag on its way
 * is read from production not running it yet: it ends the moment the release lands or fails, and
 * a review opened on it (another window, a reload, reopened after "You can close this") would
 * otherwise turn to the next offer and never say how its own release ended. A refused press holds
 * nothing: the offer is back.
 */
export function releaseFollows(input: {
  /** The tag this review's own press made. */
  readonly made: string | undefined;
  readonly held: { readonly tag: string } | undefined;
  readonly press: ReviewPress;
  /** The release tag on its way to production (`productionRolloutOf`). */
  readonly inFlight: string | undefined;
  /** The newest release, once HQ ended its deploy with some of it not live (`releaseStalled`). */
  readonly stalled: ReleaseStall | undefined;
  /** The version offered next. */
  readonly suggestion: string;
  readonly releases: ReadonlyArray<FlowReleaseRow>;
}): {
  readonly tag: string;
  readonly tagged: FlowReleaseRow | undefined;
  readonly releasing: boolean;
  /** HQ still moves it to production (`productionRolloutOf`): it is not out yet, whatever runs. */
  readonly rolling: boolean;
  /**
   * HQ ended its follow and it is neither live nor failed: the review says HQ's words for why, or
   * that its outcome is unknown where HQ has none (`releaseFailure`).
   */
  readonly stalled: boolean;
  /**
   * The newer release HQ did not refuse that sits above the followed one, and what production runs
   * in full: the follow is over. `undefined` while the followed release is the newest, or live.
   */
  readonly superseded: { readonly by: string; readonly live: string | undefined } | undefined;
  /** Whether the release's clock runs: on its way, and not yet live, failed, stalled or followed. */
  readonly ticking: boolean;
} {
  const pinned = input.press.kind === "refused" ? undefined : input.held?.tag;
  // A release whose deploy HQ already says failed is no longer on its way, whatever rollout read
  // still names it: a review opened afresh is the next release's, and that one keeps its own door.
  const onItsWay =
    input.releases.find((entry) => entry.tag === input.inFlight)?.standing === "deploy-failed"
      ? undefined
      : input.inFlight;
  const tag = input.made ?? pinned ?? onItsWay ?? input.suggestion;
  const tagged = input.releases.find((entry) => entry.tag === tag);
  const releasing =
    input.press.kind === "running" ||
    input.press.kind === "done" ||
    input.inFlight === tag ||
    pinned === tag;
  const at = input.releases.findIndex((entry) => entry.tag === tag);
  const newer =
    releasing && at > 0 && tagged?.standing !== "live"
      ? input.releases.slice(0, at).find((entry) => entry.verdict !== "refused")
      : undefined;
  const superseded =
    newer === undefined
      ? undefined
      : { by: newer.tag, live: input.releases.find((entry) => entry.standing === "live")?.tag };
  const stalled =
    releasing &&
    input.inFlight !== tag &&
    superseded === undefined &&
    stalledAt(tagged, input.stalled?.tag);
  return {
    tag,
    tagged,
    releasing,
    rolling: input.inFlight === tag,
    stalled,
    superseded,
    ticking: releasing && tagged?.standing === undefined && !stalled && superseded === undefined,
  };
}

/**
 * When a release or a roll back was started, and by whom ("you", or the person): its own
 * record's time and asker, as HQ made it; until HQ lists it, this review's own press, at the moment
 * it was pressed. Never the time it is drawn: its step's time stays where the step happened.
 */
export function releaseStarted(input: {
  readonly tagged: Pick<FlowReleaseRow, "taggedAt" | "by"> | undefined;
  /** When this review's press went, held from that moment. */
  readonly pressedAt: string | undefined;
  readonly viewer: string | undefined;
  /** The person a Zerops user id names, face and all, as every surface draws them. */
  readonly personOf: (userId: string) => ProcessPerson | undefined;
}): { readonly at: string | undefined; readonly by: "you" | ProcessPerson | undefined } {
  const { tagged } = input;
  if (tagged !== undefined)
    return {
      at: tagged.taggedAt,
      by:
        tagged.by === undefined
          ? input.pressedAt === undefined
            ? undefined
            : "you"
          : tagged.by === input.viewer
            ? "you"
            : input.personOf(tagged.by),
    };
  return input.pressedAt === undefined
    ? { at: undefined, by: undefined }
    : { at: input.pressedAt, by: "you" };
}

/**
 * Whether HQ ended a tag's deploy to production with neither a landing nor a failure: a job of it
 * refused, skipped or superseded, a service it left out never running its commit. One HQ says
 * landed waits for production's own word, never stalls; a release HQ has not listed has not ended.
 */
function stalledAt(tagged: FlowReleaseRow | undefined, stalled: string | undefined): boolean {
  if (tagged === undefined || tagged.standing !== undefined || tagged.verdict === "refused")
    return false;
  return tagged.tag === stalled;
}

/**
 * The roll back to `tag` on its way, by the release HQ made of it — the one a review of it follows
 * where nothing was pressed: opened from production's "Rolling back to v0.1.0" line, another
 * window, a reload. `undefined` where what is on its way is a release, or a roll back to another.
 */
export function rollbackOnItsWay(input: {
  /** The release tag on its way to production (`productionRolloutOf`). */
  readonly inFlight: string | undefined;
  readonly releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "rollbackOf">>;
  /** The earlier release the review rolls production back to. */
  readonly tag: string;
}): string | undefined {
  const { inFlight } = input;
  if (inFlight === undefined) return undefined;
  const made = input.releases.find((entry) => entry.tag === inFlight);
  return made?.rollbackOf === input.tag ? inFlight : undefined;
}

/**
 * Where the tag it made stands: on its way, live, failed or stalled with HQ's words
 * (`releaseFailure`) — `offered` before it was made. Its steps are HQ's
 * (`ReleaseRollout.steps`), drawn by its sheet's steps, never said here.
 */
export function releaseOutcomeOf(input: {
  readonly tagged: FlowReleaseRow | undefined;
  readonly releasing: boolean;
  /** HQ ended its deploy with no landing and no failure (`releaseFollows`). */
  readonly stalled?: boolean | undefined;
  /** A newer release above it (`releaseFollows`). */
  readonly superseded?: { readonly by: string; readonly live: string | undefined } | undefined;
  /** What the tagged release's failure is read from (`releaseFailure`). */
  readonly reads: ReleaseFailureReads;
  readonly pressing: boolean;
  readonly tag: string;
  readonly clockMs: number;
  /**
   * HQ's deploys of it, as the press's answer follows them, still run: the platform may name the
   * new version a moment before HQ's job ends, and the sheet says released with its Where row.
   */
  readonly deploying?: boolean | undefined;
  /**
   * HQ's rollout of it is still open (`releaseFollows`): production may already name its commits
   * while HQ deploys and checks them, and it is released only once HQ says so.
   */
  readonly rolling?: boolean | undefined;
  /**
   * HQ's rollout of it went live in production (`ProjectFlowRelease.landed`): delivered, though
   * production's read of its versions may not name it (a version name it cannot read, a service
   * it does not see).
   */
  readonly landed?: boolean | undefined;
}): ReleaseOutcome {
  const { tagged } = input;
  const failure = tagged === undefined ? undefined : releaseFailure(tagged, input.reads);
  const live =
    tagged?.standing === "live" || (input.landed === true && tagged?.standing === undefined);
  if (tagged !== undefined && live && input.deploying !== true && input.rolling !== true)
    return { kind: "released", at: tagged.taggedAt };
  if (tagged !== undefined && failure !== undefined && failure.kind !== "stalled") {
    const { services } = failure;
    return {
      kind: "failed",
      ...(tagged.problems === undefined ? {} : { problems: tagged.problems }),
      detail:
        failure.kind === "refused"
          ? (failure.error ?? "The release was refused")
          : services.length === 0
            ? "Its production deploy failed"
            : oneOrMany(
                services.length,
                `The deploy of ${services[0]} failed`,
                `The deploys of ${listWords(services)} failed`,
              ),
      ...(failure.kind === "refused" || failure.error === undefined
        ? {}
        : { error: failure.error }),
      services,
      ...(tagged.running === undefined
        ? {}
        : { live: tagged.running.map((entry) => entry.service) }),
      at: failure.at ?? tagged.taggedAt,
    };
  }
  if (!input.releasing && tagged?.standing !== "live") return { kind: "offered" };
  if (input.superseded !== undefined) return { kind: "superseded", ...input.superseded };
  if (input.stalled === true)
    return {
      kind: "stalled",
      at: failure?.at ?? tagged?.taggedAt,
      ...(failure?.kind !== "stalled" || failure.error === undefined
        ? {}
        : { error: failure.error }),
    };
  if (input.pressing && tagged === undefined) {
    return { kind: "releasing", progress: `Preparing ${input.tag}` };
  }
  const since = tagged?.taggedAt === undefined ? Number.NaN : Date.parse(tagged.taggedAt);
  if (Number.isNaN(since)) {
    return { kind: "releasing", progress: `Putting ${input.tag} live` };
  }
  // The clock the conversation and the menu count in; past the minute or two it promised
  // (`RELEASE_TAKES`), it says so, never a bare clock that might have hung.
  const elapsedMs = input.clockMs - since;
  const clock = formatRunClock(elapsedMs);
  const late = elapsedMs >= RELEASE_ESTIMATE_MS ? " · taking longer than usual" : "";
  return {
    kind: "releasing",
    progress: `Putting ${input.tag} live · ${clock}${late}`,
    clock: `${clock}${late}`,
  };
}

/**
 * How a release did not go through. Its production deploy failed; or it is a release the old
 * broker refused after its tag — a record kept from before HQ, which refuses a release before any
 * tag or record; or HQ ended its deploy with some of it not live and no build of it failing
 * (`releaseStalled`).
 */
export interface ReleaseFailure {
  readonly tag: string;
  readonly kind: "deploy-failed" | "refused" | "stalled";
  /** When: its production rollout's or the stall's end, as HQ records it, or the refused tag's; `undefined` where unread. */
  readonly at: string | undefined;
  /**
   * HQ's words for it: the failed deploy's reason (`ReleaseRollout.failed`) — each prefixed with
   * its service where several failed — the broker's recorded refusal reason, the stall's reasons.
   * None for a stall where HQ could not tell how its deploy ended: unknown.
   */
  readonly error: string | undefined;
  /** The services whose deploys failed, by the order the release lists them. */
  readonly services: ReadonlyArray<string>;
}

/**
 * What a release's failure is read from: production's newest release rollout, with its failed
 * deploys and their reasons (`ReleaseRollout.failed`), and the newest release's stall.
 */
export interface ReleaseFailureReads {
  readonly environmentInputs: ReadonlyArray<Pick<GroupEnvironmentRowInput, "tier" | "release">>;
  /** The newest release HQ ended with some of it not live (`ZeropsProjectFlow.release.stalled`). */
  readonly stalled: ReleaseStall | undefined;
}

/**
 * How `release` did not go through, with HQ's words and time; `undefined` where it did, or is
 * still on its way. The one derivation every surface that says a release failed reads.
 */
export function releaseFailure(
  release: FlowReleaseRow,
  reads: ReleaseFailureReads,
): ReleaseFailure | undefined {
  if (release.verdict === "refused")
    return {
      tag: release.tag,
      kind: "refused",
      at: release.taggedAt,
      error: wordsOf(release.detail),
      services: [],
    };
  if (release.standing === "deploy-failed") {
    const entries = release.failedEntries;
    const rollout = rolloutOf(reads.environmentInputs, release.tag);
    // One failed deploy's words are the release's; several each say their service's.
    const words = entries.flatMap(({ service, commit }) => {
      const reason = failedReason(rollout, service, commit);
      return reason === undefined ? [] : [entries.length === 1 ? reason : `${service}: ${reason}`];
    });
    return {
      tag: release.tag,
      kind: "deploy-failed",
      at: rollout?.endedAt ?? undefined,
      error: wordsOf(words.join("; ")),
      services: release.failedEntries.map((failedEntry) => failedEntry.service),
    };
  }
  const { stalled } = reads;
  if (release.standing === undefined && stalled?.tag === release.tag)
    return {
      tag: release.tag,
      kind: "stalled",
      at: stalled.at,
      error: wordsOf(stalled.reasons.join("; ")),
      services: [],
    };
  return undefined;
}

/**
 * The newest release that did not go through (`releaseFailure`), among the ones newer than the
 * release production runs (`stopFailedDeploy`'s rule): an older failure is history.
 */
export function releaseFailureOf(
  input: ReleaseFailureReads & {
    /** Newest first. */
    readonly releases: ReadonlyArray<FlowReleaseRow>;
  },
): ReleaseFailure | undefined {
  const live = input.releases.findIndex((release) => release.standing === "live");
  const newer = live === -1 ? input.releases : input.releases.slice(0, live);
  for (const release of newer) {
    const failure = releaseFailure(release, input);
    if (failure !== undefined) return failure;
  }
  return undefined;
}

/**
 * A failure's one line where a release is listed: HQ's words, or — a stall HQ could not tell the
 * end of — that it is unknown.
 */
export function releaseFailureLine(failure: ReleaseFailure): string | undefined {
  if (failure.error !== undefined) return failure.error;
  return failure.kind === "stalled" ? "Deploy status unknown — check it in Platform" : undefined;
}

const wordsOf = (text: string | undefined): string | undefined => {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
};

/** Production's newest release rollout, where it is of `tag` (`HqEnvironment.release`). */
function rolloutOf(
  environments: ReadonlyArray<Pick<GroupEnvironmentRowInput, "tier" | "release">>,
  tag: string,
): ReleaseRollout | undefined {
  const rollout = environments.find((environment) => environment.tier === "production")?.release;
  return rollout?.tag === tag ? rollout : undefined;
}

/**
 * Why the rollout's deploy of `commit` to `service` ended without going live, in the words its
 * job recorded (`ReleaseRollout.failed`), whatever job the service ran since. HQ lists a service's
 * jobs oldest first: the newest failed one says why.
 */
function failedReason(
  rollout: ReleaseRollout | undefined,
  service: string,
  commit: string,
): string | undefined {
  const job = rollout?.failed
    .filter((entry) => entry.service === service && sameCommit(commit, entry.sha))
    .at(-1);
  return wordsOf(job?.reason ?? undefined);
}

/**
 * One look at a release's review: where its tag stands, the facts to hold, and the facts shown.
 * `read` gives the facts of a tag as the project reads them now.
 */
export function releaseStep(input: {
  readonly follows: ReturnType<typeof releaseFollows>;
  readonly held: ReleaseFacts | undefined;
  readonly press: ReviewPress;
  readonly clockMs: number;
  readonly read: (tag: string) => ReleaseFacts;
  /** What its failure is read from (`releaseFailure`). */
  readonly reads: ReleaseFailureReads;
  /** HQ's deploys of it still run, as the press's answer follows them (`releaseOutcomeOf`). */
  readonly deploying?: boolean | undefined;
  /** The release HQ's rollout delivered to production (`releaseOutcomeOf`). */
  readonly landed?: string | undefined;
}): {
  readonly outcome: ReleaseOutcome;
  readonly held: ReleaseFacts | undefined;
  readonly facts: ReleaseFacts;
  /** Whether production no longer runs what the release replaced (`ReleaseReviewInput`). */
  readonly productionMoved: boolean;
} {
  const { follows, press } = input;
  const outcome = releaseOutcomeOf({
    tagged: follows.tagged,
    releasing: follows.releasing,
    stalled: follows.stalled,
    superseded: follows.superseded,
    reads: input.reads,
    pressing: press.kind === "running",
    tag: follows.tag,
    clockMs: input.clockMs,
    deploying: input.deploying,
    rolling: follows.rolling,
    landed: input.landed !== undefined && input.landed === follows.tag,
  });
  const current = input.read(follows.tag);
  const held = holdReleaseFacts({ held: input.held, current, press, outcome });
  return {
    outcome,
    held,
    facts: held ?? current,
    productionMoved: held !== undefined && !sameReplaces(current.replaces, held.replaces),
  };
}

function sameReplaces(left: ReleaseReplaces, right: ReleaseReplaces): boolean {
  return left.kind === "release" && right.kind === "release"
    ? left.tag === right.tag
    : left.kind === right.kind;
}
