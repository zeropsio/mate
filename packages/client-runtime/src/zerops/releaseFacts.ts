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

import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { HqReleaseFailure } from "@t3tools/shared/hqRelease";
import { creationReason } from "./groupDeploys.ts";
import { formatRunClock } from "./runClock.ts";
import {
  GIT_MISS_WORDS,
  gitMissOf,
  recordedLive,
  releaseMoment,
  releaseMoving,
  type FlowReleaseRow,
  type GitMiss,
  type ReleaseComparison,
} from "./release.ts";
import type { Moved } from "./releaseCompare.ts";
import type { ProcessPerson } from "./work/processSteps.ts";
import {
  RELEASE_ESTIMATE_MS,
  type ReleaseOutcome,
  type ReleaseReplaces,
  type ReviewPress,
} from "./reviewVerdict.ts";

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
   * that is live is what production runs in full now (`FlowRelease.standing`) — what this one
   * replaces, as every surface that names what runs says it.
   */
  readonly releases: ReadonlyArray<
    Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "receipt">
  >;
  readonly contents: ReadonlyArray<Moved>;
  /** Per service, `main` against production (`compareForRelease`). */
  readonly comparison: ReadonlyArray<ReleaseComparison>;
  /** Production's services, for a release that moves none of them. */
  readonly productionServices: ReadonlyArray<string>;
}): ReleaseFacts {
  const moving = input.comparison.filter((row) => row.changed).map((row) => row.service);
  const live = input.releases.find(recordedLive)?.tag;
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
 * — else the one on its way now, else the next version offered. Held, because a tag is on its way
 * only until the release lands or fails, and
 * a review opened on it (another window, a reload, reopened after "You can close this") would
 * otherwise turn to the next offer and never say how its own release ended. A refused press holds
 * nothing: the offer is back.
 */
export function releaseFollows(input: {
  /** The tag this review's own press made. */
  readonly made: string | undefined;
  readonly held: { readonly tag: string } | undefined;
  readonly press: ReviewPress;
  /** The release tag on its way to production (`ZeropsReleaseOffer.inFlight`). */
  readonly inFlight: string | undefined;
  /** The version offered next. */
  readonly suggestion: string;
  readonly releases: ReadonlyArray<FlowReleaseRow>;
}): {
  readonly tag: string;
  readonly tagged: FlowReleaseRow | undefined;
  readonly releasing: boolean;
  /**
   * HQ ended it and it is neither live nor failed: the review says HQ's words for why, or that its
   * outcome is unknown where HQ has none (`releaseFailure`).
   */
  readonly stalled: boolean;
  /**
   * The newer release HQ did not refuse that sits above the followed one once that one was live, and
   * what production runs in full: the follow is over. `undefined` for any other end of the followed one.
   */
  readonly superseded: { readonly by: string; readonly live: string | undefined } | undefined;
  /** Whether the release's clock runs: on its way, and not yet live, failed, stalled or followed. */
  readonly ticking: boolean;
} {
  const pinned = input.press.kind === "refused" ? undefined : input.held?.tag;
  // The offer may still name a release whose deploy ended: a review opened afresh is the next one's.
  const named = input.releases.find((entry) => entry.tag === input.inFlight);
  const onItsWay = named === undefined || releaseMoving(named) ? input.inFlight : undefined;
  const tag = input.made ?? pinned ?? onItsWay ?? input.suggestion;
  const tagged = input.releases.find((entry) => entry.tag === tag);
  const releasing =
    input.press.kind === "running" ||
    input.press.kind === "done" ||
    onItsWay === tag ||
    pinned === tag;
  const at = input.releases.findIndex((entry) => entry.tag === tag);
  // Only one that was live is followed by a newer one: any other says itself how it stands.
  const newer =
    releasing && at > 0 && tagged?.standing === "was_live" && tagged.receipt === undefined
      ? input.releases.slice(0, at).find((entry) => entry.verdict !== "refused")
      : undefined;
  const superseded =
    newer === undefined
      ? undefined
      : { by: newer.tag, live: input.releases.find(recordedLive)?.tag };
  const stalled =
    releasing &&
    superseded === undefined &&
    tagged !== undefined &&
    (tagged.failure?.word === "not_sent" ||
      tagged.standing === "not_known" ||
      tagged.failure?.word === "not_known");
  return {
    tag,
    tagged,
    releasing,
    stalled,
    superseded,
    ticking:
      releasing && superseded === undefined && (tagged === undefined || releaseMoving(tagged)),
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
 * The roll back to `tag` on its way, by the release HQ made of it — the one a review of it follows
 * where nothing was pressed: opened from production's "Rolling back to v0.1.0" line, another
 * window, a reload. `undefined` where what is on its way is a release, or a roll back to another.
 */
export function rollbackOnItsWay(input: {
  /** The release tag on its way to production (`ZeropsReleaseOffer.inFlight`). */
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
  readonly pressing: boolean;
  readonly tag: string;
  readonly clockMs: number;
}): ReleaseOutcome {
  const { tagged } = input;
  const failure = tagged === undefined ? undefined : releaseFailure(tagged);
  if (tagged !== undefined && recordedLive(tagged))
    return {
      kind: "released",
      at: releaseMoment(tagged),
      ...(tagged.receipt === undefined ? {} : { receipt: tagged.receipt }),
    };
  if (tagged !== undefined && failure !== undefined && !endedUnlanded(failure)) {
    const { services } = failure;
    return {
      kind: "failed",
      ...(failure.git === undefined ? {} : { git: failure.git }),
      ...(tagged.problems === undefined ? {} : { problems: tagged.problems }),
      detail:
        failure.kind === "refused"
          ? (failure.error ?? "The release was refused")
          : failure.git !== undefined
            ? GIT_MISS_WORDS[failure.git]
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
  if (!input.releasing) return { kind: "offered" };
  if (input.superseded !== undefined) return { kind: "superseded", ...input.superseded };
  if (input.stalled === true)
    return {
      kind: "stalled",
      at: failure?.at ?? tagged?.taggedAt,
      ...(failure?.kind === "not-known" ? { unknown: true } : {}),
      ...(failure?.git === undefined ? {} : { git: failure.git }),
      ...(failure === undefined || !endedUnlanded(failure) || failure.error === undefined
        ? {}
        : { error: failure.error }),
    };
  if (input.pressing && tagged === undefined) {
    return { kind: "releasing", progress: `Preparing ${input.tag}` };
  }
  const since = tagged === undefined ? Number.NaN : Date.parse(releaseMoment(tagged));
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
 * tag or record; or HQ ended its deploy with some of it not live and no build of it failing,
 * or cannot tell how it ended.
 */
export interface ReleaseFailure {
  readonly tag: string;
  readonly kind: "deploy-failed" | "refused" | "stalled" | "not-known";
  /** When it ended, as HQ says; the tag's own time for a refused one. */
  readonly at: string | undefined;
  /**
   * HQ's words for it: the reason of each part that did not go live, prefixed with its service
   * where several gave one, else the release's (`failure.why`). None where HQ recorded none.
   */
  readonly error: string | undefined;
  /** The services whose deploys failed, by the order the release lists them. */
  readonly services: ReadonlyArray<string>;
  /** How much of it a Git production's push left behind; absent for one to Zerops. */
  readonly git?: GitMiss;
}

/**
 * How `release` did not go through, with HQ's words and time; `undefined` where it did, or is
 * still on its way. The one derivation every surface that says a release failed reads.
 */
export function releaseFailure(release: FlowReleaseRow): ReleaseFailure | undefined {
  const { failure, tag } = release;
  const git = gitMissOf(release);
  if (failure == null) {
    return failure === undefined && release.standing === "not_known"
      ? {
          tag,
          kind: "not-known",
          at: undefined,
          error: undefined,
          services: [],
          ...(git === undefined ? {} : { git }),
        }
      : undefined;
  }
  const error =
    failure.uncreated === null
      ? failureReasons(failure)
      : [releaseNotCreatedWords(failure.uncreated), creationReason(failure.uncreated.reason)]
          .filter(Boolean)
          .join(" ");
  return {
    tag,
    kind: FAILURE_KIND[failure.word],
    at: failure.at ?? undefined,
    error,
    services: failure.failed,
    ...(git === undefined ? {} : { git }),
  };
}

export function releaseNotCreatedWords({
  services,
  state,
}: NonNullable<HqReleaseFailure["uncreated"]>) {
  const names = services.length === 0 ? "a service it needs" : listWords(services);
  if (state === "unresolved")
    return `Mate can't tell whether ${names} ${oneOrMany(Math.max(1, services.length), "was", "were")} created.`;
  return `${names} could not be created in production.`;
}

function failureReasons(failure: HqReleaseFailure) {
  const reasons = failure.parts.flatMap(({ service, why }) =>
    why === null ? [] : [{ service, reason: why }],
  );
  return reasons.length > 1
    ? reasons.map(({ service, reason }) => `${service}: ${reason}`).join("; ")
    : (reasons[0]?.reason ?? failure.why ?? undefined);
}

const FAILURE_KIND = {
  failed: "deploy-failed",
  refused: "refused",
  not_sent: "stalled",
  not_known: "not-known",
} as const;

/** No part of it failed: HQ ended it with some of it not live, or cannot tell how it ended. */
const endedUnlanded = ({ kind }: ReleaseFailure): boolean =>
  kind === "stalled" || kind === "not-known";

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
    pressing: press.kind === "running",
    tag: follows.tag,
    clockMs: input.clockMs,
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
