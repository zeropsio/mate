/** Reviews for releases, rollbacks and crew tasks. Change actions come from HQ standing. */
import { tokenExpiryLabel, type HqRepoRemote } from "@t3tools/shared/hqChanges";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import { problemsFix } from "./hq/problems.ts";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";

import { changePressWords } from "./applicationLadder.ts";
import { WORK_PRESS_WORDS } from "./phaseWords.ts";
import type { AppDeployRollout } from "./hq/deployHandover.logic.ts";
import { gitDeliveryOfRelease, type GitDelivery } from "./gitDelivery.ts";
import type { MovedCommits } from "./releaseCompare.ts";
import {
  GIT_PREFLIGHT_PENDING,
  type GitMiss,
  RELEASE_CHECKING,
  releaseNothingReason,
  releaseUnknownWords,
  type ReleaseGate,
  type GitReleaseReviewFacts,
  type GitReleaseRepository,
  type FlowReleaseRow,
} from "./release.ts";
import { RELEASE_HELD } from "./appOffers.ts";

/**
 * The word on every door to a change's review. Never *Merge*: that is the review's own button,
 * pressed after the change was read (R1).
 */
export const REVIEW_LABEL = changePressWords("review").label;
/** The word on every door to the next release's review; *Release* is the review's own button. */
export const REVIEW_RELEASE_LABEL = "Review release";

/**
 * The verdict box's look: green passed, amber needs you, red broken, a
 * spinner while it moves, ink for what is over, and grey for no signal.
 */
export type ReviewTone = "ok" | "asks" | "attention" | "failed" | "busy" | "done" | "quiet";

type ReviewState =
  | "checking"
  | "release-ready"
  | "release-blocked"
  | "releasing"
  | "released"
  | "release-failed"
  | "release-stalled"
  | "release-superseded"
  | "rollback-ready"
  | "rollback-blocked"
  | "rolling-back"
  | "rolled-back"
  | "rollback-failed"
  | "rollback-stalled"
  | "rollback-superseded"
  | "rollback-refused"
  | "land-ready"
  | "land-now"
  | "land-conflict"
  | "land-check-failed"
  | "land-check-running"
  | "land-waiting"
  | "land-review"
  | "land-parked"
  | "land-discarded"
  | "land-closed"
  | "land-not-yet"
  | "landing"
  | "land-refused"
  | "landed";

/**
 * A problem handed to a Mate: what failed, when, the error, and what to do —
 * the shape `fixRequest.ts` writes into the Mate's composer (S6).
 */
export interface ReviewFixProblem {
  readonly problems?: ReadonlyArray<HqProblem> | undefined;
  readonly what: string;
  readonly at?: string | undefined;
  readonly error?: string | undefined;
  readonly logLines?: ReadonlyArray<string> | undefined;
  readonly logName?: string | undefined;
  readonly ask: string;
}

export interface ReviewFix {
  /** The words after "Ask Nova to": `resolve it`, `fix it`, `update it`. */
  readonly verb: string;
  readonly problem: ReviewFixProblem;
}

export interface ReviewVerdict {
  readonly state: ReviewState;
  readonly tone: ReviewTone;
  /** The one line that answers "is it safe?", in weight. */
  readonly title: string;
  /** The explanation under the title. Empty when the verdict needs no further words. */
  readonly why: string;
  /** Where handing it to a Mate is what moves it. */
  readonly fix: ReviewFix | undefined;
}

/** The review's one button. */
export interface ReviewPrimary {
  readonly label: string;
  /** It can be pressed. */
  readonly enabled: boolean;
  /** ⌘↵ presses it, and the review opens with the focus on it. */
  readonly safe: boolean;
  /**
   * Its keys shown before it takes them: a Merge waiting for its change to be read keeps the
   * width it will have, so nothing in the foot moves once it can be pressed.
   */
  readonly shortcut?: true;
  /**
   * Not the press the review recommends: the verdict's fix is, and stands highlighted beside it.
   * It can still be pressed — GitHub's failed checks may be no fault of the change — but it is
   * drawn plainly and never `safe`.
   */
  readonly plain?: true;
}

interface ReviewModel {
  readonly problems?: ReadonlyArray<HqProblem> | undefined;
  /**
   * The foot's note is a wait still under way, said beside the busy mark: `late` once it has
   * taken longer than usual.
   */
  readonly consequenceWaits?: "under-way" | "late" | undefined;
  readonly verdict: ReviewVerdict;
  /** What pressing does, said beside the button — or, once it is over, where things stand. */
  readonly consequence: string;
  /** `undefined` where there is nothing left to press. */
  readonly primary: ReviewPrimary | undefined;
  readonly secondary?: { readonly label: string; readonly enabled: boolean };
}

/** The press, as the caller holds it: running, refused with HQ's words, or done. */
export type ReviewPress =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | {
      readonly kind: "refused";
      readonly reason: string;
      readonly problems?: ReadonlyArray<HqProblem> | undefined;
      /** HQ's code for it (`too_large`), where its operation kept one. */
      readonly code?: string | undefined;
      /** HQ may have taken it: the version it was for, which its records then list. */
      readonly unconfirmed?: string;
    }
  /**
   * Done: where HQ answered the deploys it asked for stand, where it answered (`hqDeploys`), and
   * the rollout they are of, which an answer that handed planning over is followed by.
   */
  | {
      readonly kind: "done";
      readonly at?: string | undefined;
      readonly deploys?: HqDeployAnswer | undefined;
      readonly rollout?: AppDeployRollout | undefined;
    };

/** `Just now`, `20 minutes ago`, `5 hours ago`, `3 days ago` — or nothing for a time it cannot read. */
export function reviewAge(at: string, now: number): string | undefined {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return undefined;
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${String(minutes)} ${oneOrMany(minutes, "minute", "minutes")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${String(hours)} ${oneOrMany(hours, "hour", "hours")} ago`;
  return `${String(Math.floor(hours / 24))} days ago`;
}

/** `a`, `a and b`, `a, b and c`. */
function count(n: number, one: string, many: string): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

/** A file's own name: what a sentence names it by. */
function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export type ReleaseOutcome =
  | { readonly kind: "offered" }
  | {
      readonly kind: "releasing";
      readonly progress?: string | undefined;
      /** How long it has been on its way, and that it takes longer than usual past that. */
      readonly clock?: string | undefined;
    }
  | {
      readonly kind: "released";
      readonly at: string | undefined;
      readonly receipt?: FlowReleaseRow["receipt"];
    }
  /**
   * HQ ended its follow with some of it not live and no build failing: `error` is HQ's words for
   * why, `unknown` where HQ could not tell how the deploy ended.
   */
  | {
      readonly kind: "stalled";
      readonly at: string | undefined;
      readonly unknown?: true;
      readonly error?: string | undefined;
      /** To a Git production: how much of it was not known pushed. */
      readonly git?: GitMiss;
    }
  /**
   * It was live, and a newer release HQ did not refuse sits above it: `live` is what production
   * runs in full now.
   */
  | { readonly kind: "superseded"; readonly by: string; readonly live: string | undefined }
  | {
      readonly kind: "failed";
      /** To a Git production: how much of it was not pushed. */
      readonly git?: GitMiss;
      readonly problems?: ReadonlyArray<HqProblem> | undefined;
      readonly detail?: string | undefined;
      /** HQ's words for the failed deploy: the platform's message (`releaseFailure`). */
      readonly error?: string | undefined;
      /** The services whose deploys failed, by the order the release lists them. */
      readonly services?: ReadonlyArray<string> | undefined;
      /** The services production runs this release's commit on now (`FlowReleaseRow.running`). */
      readonly live?: ReadonlyArray<string> | undefined;
      readonly at?: string | undefined;
    };

export interface ReleaseReviewInput {
  readonly git?: GitReleaseReviewFacts | undefined;
  /** The version it tags — the suggestion, or the tag on its way. */
  readonly tag: string;
  readonly gate: ReleaseGate;
  /** HQ's offer to this person, its refusal in words (`can`'s `release`); `undefined` unsaid. */
  readonly permission: ReleaseGate | undefined;
  /** How many changes go out; `undefined` while HQ has not said — never a count of none. */
  readonly changes: number | undefined;
  /** How many of them the stage runs; `undefined` with no such stage. */
  readonly onStage:
    | {
        readonly total: number;
        readonly running: number;
        /** HQ put them there, and Zerops is not read as running them. */
        readonly went: number;
      }
    | undefined;
  /** The production services that redeploy. */
  readonly services: ReadonlyArray<string>;
  /**
   * What production ran as this one was offered — what it replaces, and where a roll back goes.
   * Held from the press (`holdReleaseFacts`): read after the release lands, production runs the
   * release itself.
   */
  readonly replaces: ReleaseReplaces;
  readonly outcome: ReleaseOutcome;
  /**
   * After a failure, whether production no longer runs what it replaced (`releaseStep`): a deploy
   * that moved some services before another failed leaves something to roll back from.
   */
  readonly productionMoved?: boolean | undefined;
  readonly now: number;
}

/**
 * What a release replaces: nothing, for the first one; the release production runs in full; or a
 * production no one release names — one whose deploy moved some services and failed in another.
 */
export type ReleaseReplaces =
  | { readonly kind: "first" }
  | { readonly kind: "release"; readonly tag: string }
  | { readonly kind: "unnamed" };

/** A release's review: its verdict and foot, the header's facts, and where to go if it goes wrong. */
interface ReleaseReviewModel extends ReviewModel {
  readonly repositories?:
    | ReadonlyArray<GitReleaseRepository & { readonly expiry: string | undefined }>
    | undefined;
  /** A Git release's own delivery once pressed (`gitDeliveryOfRelease`). */
  readonly delivery?: GitDelivery | undefined;

  /** Beside the title: `the first release`, `replaces v0.1.0`, and how many changes. */
  readonly meta: ReadonlyArray<string>;
  /** Where a roll back goes; `undefined` for the first release, which replaced nothing. */
  readonly ifWrong: string | undefined;
}

// Where a release goes on being said once its panel is closed: production's line on the card. The
// menu's row shows no more than a busy mark (the run read "the project's line in the menu").
const RELEASE_FOLLOWS = "You can close this. Production's line on the project's card follows it.";
/** What a release's foot says before the press: how long it takes, as measured — the run's
 *  first release went live in 98 s. */
export const RELEASE_TAKES = "Takes a minute or two";
/**
 * What "What happens in production" says, at its label, while HQ has not said what the release
 * carries or what production lacks.
 */
export const RELEASE_READING = "Reading what goes out.";
/** The same wait once it has lasted: what the review of the release reads. */
export const RELEASE_READING_WORKING = "Reading each repository and production's services…";
/** Past this, a release on its way says it takes longer than usual (`releaseOutcomeOf`). */
export const RELEASE_ESTIMATE_MS = 2 * 60_000;

function stageWhy(input: ReleaseReviewInput): string {
  const since =
    input.replaces.kind === "release" ? `since ${input.replaces.tag}` : "since the last release";
  const onStage = input.onStage;
  if (onStage === undefined || onStage.total === 0) {
    return input.changes === undefined
      ? `What merged ${since} is not known yet`
      : `${count(input.changes, "change", "changes")} merged ${since}`;
  }
  const all =
    onStage.total === 1
      ? "it"
      : onStage.total === 2
        ? "both changes"
        : `all ${String(onStage.total)} changes`;
  if (onStage.running >= onStage.total) return `Stage runs ${all}`;
  if (onStage.running === 0 && onStage.went > 0)
    return onStage.went >= onStage.total
      ? `${all.charAt(0).toUpperCase()}${all.slice(1)} went on Stage`
      : `${String(onStage.went)} of ${count(onStage.total, "change", "changes")} went on Stage`;
  return `Stage runs ${String(onStage.running)} of ${count(onStage.total, "change", "changes")}`;
}

export function releaseReview(input: ReleaseReviewInput): ReleaseReviewModel {
  if (input.git !== undefined) return gitReleaseReview(input, input.git);
  const { tag, replaces } = input;
  // The release a roll back goes to — never the tag itself, which is a release read after it
  // landed; none for the first release, and production's page — where every release offers its
  // roll back — for one no release names.
  // Offer no roll back based on an unknown outcome, a superseded release, or a failure that
  // moved nothing.
  const nothingWentOut =
    input.outcome.kind === "stalled" ||
    input.outcome.kind === "superseded" ||
    (input.outcome.kind === "failed" && input.productionMoved !== true);
  const back =
    replaces.kind === "first" || nothingWentOut
      ? undefined
      : replaces.kind === "release" && replaces.tag !== tag
        ? `roll back to ${replaces.tag} from production's page`
        : "roll back from production's page";
  const facts = {
    problems: input.outcome.kind === "failed" ? input.outcome.problems : undefined,
    meta: [
      replaces.kind === "first"
        ? "the first release"
        : replaces.kind === "release"
          ? `replaces ${replaces.tag}`
          : "replaces what production runs",
      ...(input.changes === undefined ? [] : [count(input.changes, "change", "changes")]),
    ],
    ifWrong:
      back === undefined
        ? undefined
        : `${back.charAt(0).toUpperCase()}${back.slice(1)}. It gets its own review.`,
  };
  return { ...releaseVerdictOf(input, back), ...facts };
}

/** The same metadata warning on every Git surface, quiet while the token has over two weeks left. */
export function gitRemoteExpiry(remote: HqRepoRemote, now: number): string | undefined {
  const expiry = remote.expiresAt;
  return expiry != null && Date.parse(expiry) - now > 14 * 24 * 60 * 60 * 1_000
    ? undefined
    : tokenExpiryLabel(expiry, now);
}

function receiptReview(
  state: "released" | "rolled-back",
  { label, line }: NonNullable<FlowReleaseRow["receipt"]>,
) {
  return {
    verdict: { state, tone: "done", title: label, why: line, fix: undefined },
    consequence: line,
    primary: undefined,
  } as const;
}

/** The Git review formats HQ facts and the existing standing; it proves no receiver outcome. */
function gitReleaseReview(
  input: ReleaseReviewInput,
  git: GitReleaseReviewFacts,
): ReleaseReviewModel {
  const offered = input.outcome.kind === "offered";
  const delivery = offered
    ? git.delivery
    : gitDeliveryOfRelease(git.delivery, input.tag, input.outcome.kind === "releasing");
  // A release just pressed lists what its review did, until HQ's answer lists its pushes.
  const pressed = delivery?.standing === "pushing" && delivery.repositories.length === 0;
  const roster =
    offered || pressed
      ? git.repositories
      : delivery?.repositories.map((repo): GitReleaseRepository => ({
          repository: repo.repo,
          sha: repo.sha,
          remote: git.repositories?.find((entry) => entry.repository === repo.repo)?.remote,
          included: repo.state !== "left-out",
          reason: repo.reason ?? undefined,
        }));
  const repositories = roster?.map((repo) => ({
    ...repo,
    expiry: repo.remote == null ? undefined : gitRemoteExpiry(repo.remote, input.now),
  }));
  const included = repositories?.filter((repo) => repo.included) ?? [];
  const meta = [
    input.replaces.kind === "first"
      ? "the first release"
      : input.replaces.kind === "release"
        ? `after ${input.replaces.tag}`
        : "after the last hand-over",
    count(included.length, "repository", "repositories"),
    ...(input.changes === undefined ? [] : [count(input.changes, "change", "changes")]),
  ];
  const facts = { meta, repositories, ifWrong: undefined };
  if (!offered) {
    return {
      ...facts,
      delivery,
      verdict: {
        state:
          delivery?.standing === "pushing"
            ? "releasing"
            : delivery?.standing === "pushed"
              ? "released"
              : "release-stalled",
        tone:
          delivery?.standing === "pushing"
            ? "busy"
            : delivery?.standing === "pushed"
              ? "done"
              : "attention",
        title: delivery?.line ?? "Checking what was pushed…",
        why: delivery?.line ?? "Checking what was pushed…",
        fix: undefined,
      },
      consequence: "Mate's push is the hand-over. What happens next is up to that repository.",
      primary: undefined,
    };
  }
  const ready =
    input.gate.allowed && git.delivery?.release.allowed === true && git.preflight !== undefined;
  const branch = git.attachment.target.branch;
  const destinations = included.map(
    (repo) => `${repo.repository} to ${repo.remote?.url} ${branch}`,
  );
  const release = changePressWords("release", {
    tag: input.tag,
    gitRelease: { branch, destinations },
  });
  const primary: ReviewPrimary | undefined = ready
    ? { label: release.label, enabled: true, safe: false }
    : git.delivery?.release.actions.includes("replace-token") &&
        git.replaceTokenPermission?.allowed === true
      ? { label: "Replace token", enabled: true, safe: false }
      : undefined;
  return {
    ...facts,
    verdict: {
      state: ready ? "release-ready" : "release-blocked",
      tone: ready ? "ok" : "attention",
      title: ready ? "Ready to release" : RELEASE_HELD,
      why: ready
        ? input.changes === undefined
          ? "What merged since the last release is not known yet"
          : count(input.changes, "change", "changes") + " merged since the last release"
        : (!input.gate.allowed
            ? input.gate.reason
            : git.delivery?.release.allowed !== true
              ? (git.delivery?.release.reason ?? "Checking what can be released…")
              : (git.check ?? GIT_PREFLIGHT_PENDING)
          ).replace(/\.$/u, ""),
      fix: undefined,
    },
    consequence: ready
      ? (release.sentence ?? "")
      : "Mate hasn't pushed this release. What happens after a push is up to that repository.",
    primary,
    secondary: { label: "Cancel", enabled: true },
  };
}

/**
 * What production runs after a release that did not go live: each part it redeployed that runs it
 * now, by name, and the rest what it ran before. A deploy that failed in one part may already have
 * put another live.
 */
function stillRuns(
  outcome: Extract<ReleaseOutcome, { readonly kind: "failed" }>,
  services: ReadonlyArray<string>,
  /** What a part it moved does now: `[one, many]`, "runs v6" and "run v6". */
  now: readonly [string, string],
  before: string | undefined,
): string {
  const ran = before ?? "what it ran before";
  const moved = (outcome.live ?? []).filter((service) => services.includes(service));
  if (moved.length === 0) return `Production still runs ${ran}.`;
  return `${listWords(moved)} ${oneOrMany(moved.length, ...now)}; the rest of production still runs ${ran}.`;
}

function releaseVerdictOf(input: ReleaseReviewInput, back: string | undefined): ReviewModel {
  const { tag, outcome } = input;
  const ran = input.replaces.kind === "release" ? input.replaces.tag : undefined;
  const keeps =
    ran !== undefined
      ? `Production keeps running ${ran}.`
      : input.replaces.kind === "first"
        ? "Nothing is released yet."
        : "Production keeps running what it runs.";
  switch (outcome.kind) {
    case "releasing":
      return {
        verdict: {
          state: "releasing",
          tone: "busy",
          title: `Releasing ${tag}`,
          why: outcome.progress ?? "Putting it live",
          fix: undefined,
        },
        consequence: RELEASE_FOLLOWS,
        primary: undefined,
      };
    case "released": {
      if (outcome.receipt !== undefined) return receiptReview("released", outcome.receipt);
      const age =
        outcome.at === undefined ? undefined : reviewAge(outcome.at, input.now)?.toLowerCase();
      return {
        verdict: {
          state: "released",
          tone: "done",
          title: `${tag} is live`,
          why: age === undefined ? "Production runs it" : `Production runs it · went live ${age}`,
          fix: undefined,
        },
        consequence:
          back === undefined
            ? `Production runs ${tag}.`
            : `Production runs ${tag}. If it misbehaves, ${back}.`,
        primary: undefined,
      };
    }
    case "failed": {
      const services = outcome.services ?? [];
      const what = `Production's release ${tag} failed${
        services.length === 0
          ? ""
          : oneOrMany(
              services.length,
              ` in ${services[0]}'s deploy`,
              ` in the deploys of ${listWords(services)}`,
            )
      }`;
      const error = outcome.error ?? outcome.detail;
      // "The deploy of api failed 2 minutes ago: <the platform's words>" — HQ's, where it said any.
      const age =
        outcome.error === undefined || outcome.at === undefined
          ? undefined
          : reviewAge(outcome.at, input.now)?.toLowerCase();
      const said = `${outcome.detail ?? "Its deploy failed"}${age === undefined ? "" : ` ${age}`}`;
      return {
        verdict: {
          state: "release-failed",
          tone: "failed",
          title: `${tag} didn't go live`,
          why: outcome.error === undefined ? said : `${said}: ${outcome.error.replace(/\.$/u, "")}`,
          fix: problemsFix(outcome.problems ?? []) ?? {
            verb: "fix it",
            problem: {
              what,
              ...(outcome.at === undefined ? {} : { at: outcome.at }),
              ...(error === undefined ? {} : { error }),
              ask: "Find out why, fix it, and release again.",
            },
          },
        },
        consequence: stillRuns(outcome, input.services, [`runs ${tag}`, `run ${tag}`], ran),
        primary: undefined,
      };
    }
    case "stalled":
      return stalledModel({
        state: "release-stalled",
        tag,
        what: "release",
        at: outcome.at,
        unknown: outcome.unknown === true,
        error: outcome.error,
        keeps,
      });
    case "superseded":
      return supersededModel({ state: "release-superseded", tag, outcome });
    case "offered":
      break;
  }
  // A release reaches people outside the account: it takes a deliberate press — never the
  // review's first focus, never ⌘↵.
  const release = changePressWords("release", { tag, services: input.services });
  const primary = {
    label: release.label,
    enabled: input.gate.allowed,
    safe: false,
  };
  // The title is the release, whatever holds it: what is not read yet is no refusal (the
  // onboarding run opened on "Can't release now" and "0 changes" for 0.4 s), and a refusal is the
  // foot's to say, beside the button it holds.
  const title = release.label;
  if (!input.gate.allowed && input.gate.reason === RELEASE_CHECKING)
    return {
      verdict: {
        state: "release-blocked",
        tone: "busy",
        title,
        // What it still waits on is the tab's diagnostics' to keep: HQ's inputs are no words for
        // a person, who reads that production's needs are read.
        why: RELEASE_READING,
        fix: undefined,
      },
      consequence: RELEASE_TAKES,
      primary,
    };
  if (!input.gate.allowed) {
    const nothing = releaseNothingReason(input.gate) !== undefined;
    return {
      verdict: {
        state: "release-blocked",
        tone: nothing ? "done" : "attention",
        title,
        // HQ's own words: what holds it, or its rule for who may release.
        why: input.gate.reason.replace(/\.$/u, ""),
        fix: undefined,
      },
      consequence: keeps,
      primary,
    };
  }
  return {
    verdict: {
      state: "release-ready",
      tone: "ok",
      title,
      why: stageWhy(input),
      fix: undefined,
    },
    consequence: release.sentence ?? "",
    primary,
  };
}

/**
 * HQ ended a tag's deploy with some of it not live and no build failing. With HQ's words for why
 * — its rollout's note, a service it left out or skipped — the review says them; without, HQ could
 * not tell how the deploy ended: the platform may still be deploying it, or already running it,
 * and the person's Mate is asked to check the original deploy.
 */
function stalledModel(input: {
  readonly state: "release-stalled" | "rollback-stalled";
  /** The tag whose deploy did not go live. */
  readonly tag: string;
  readonly what: "release" | "roll back";
  readonly at: string | undefined;
  /** Whether how it ended is not known. */
  readonly unknown: boolean;
  /** HQ's words for why (`releaseFailure`), where it recorded any. */
  readonly error: string | undefined;
  /** What production still runs, in a sentence, where the review knows it. */
  readonly keeps: string | undefined;
}): ReviewModel {
  const at = input.at === undefined ? {} : { at: input.at };
  if (!input.unknown && input.error !== undefined)
    return {
      verdict: {
        state: input.state,
        tone: "attention",
        title: `${input.tag} didn't go live`,
        why: input.error.replace(/\.$/u, ""),
        fix: {
          verb: "fix it",
          problem: {
            what: `Not all of ${input.what} ${input.tag} went live`,
            ...at,
            error: input.error,
            ask: "Find out why, fix it, and release again.",
          },
        },
      },
      consequence: input.keeps ?? "Production keeps running what it runs.",
      primary: undefined,
    };
  return {
    verdict: {
      state: input.state,
      tone: "attention",
      title: releaseUnknownWords(input.tag),
      why: input.error?.replace(/\.$/u, "") ?? "It isn't known how the deploy ended",
      fix: {
        verb: "check it",
        problem: {
          what: `The deploy status of ${input.what} ${input.tag} is unknown`,
          ...at,
          ask: "Check how the deploy ended in Platform, and resolve anything that needs attention.",
        },
      },
    },
    consequence: "Check the deploy in Platform.",
    primary: undefined,
  };
}

/**
 * A release a newer one followed: what is true — which release came after it, and what production
 * runs — and where the project's line goes from here. Nothing to press, nothing to ask: the newer
 * release is the one that moves production now.
 */
function supersededModel(input: {
  readonly state: "release-superseded" | "rollback-superseded";
  /** The tag the review followed. */
  readonly tag: string;
  readonly outcome: Extract<ReleaseOutcome, { readonly kind: "superseded" }>;
}): ReviewModel {
  const { by, live } = input.outcome;
  return {
    verdict: {
      state: input.state,
      tone: "quiet",
      title: `${by} was tagged after ${input.tag}`,
      why: live === undefined ? "What Production runs now is unknown" : `Production runs ${live}`,
      fix: undefined,
    },
    consequence: `The project's line in the menu follows ${by}.`,
    primary: undefined,
  };
}

// ---------------------------------------------------------------------------
// A roll back
// ---------------------------------------------------------------------------

export interface RollbackReviewInput {
  /** The two comparisons drawn in this review; confirmation waits for pending reads. */
  readonly comparisons: {
    readonly leaving: MovedCommits["state"] | "unrecorded";
    readonly comingBack: MovedCommits["state"] | "unrecorded";
  };
  /** The earlier release it goes back to. */
  readonly tag: string;
  /** The tag it makes, listing that release's commits — the one made, once it was. */
  readonly nextTag: string;
  /** The release production ran as the roll back was offered, held from the press. */
  readonly live: string | undefined;
  readonly services: ReadonlyArray<string>;
  /**
   * HQ's offer to this person, its refusal in words (`can`'s `release`): a rollback is a release.
   * `undefined` while HQ has not said, and HQ asks it again at the press.
   */
  readonly permission: ReleaseGate | undefined;
  /** The press: tagging, refused, or the tag made. */
  readonly press: ReviewPress;
  /**
   * Where the tag it made stands, as a release's does: HQ's record of it and production's
   * deploy decide, never the tag existing.
   */
  readonly outcome: ReleaseOutcome;
  readonly now: number;
}

interface RollbackReviewModel extends ReviewModel {
  /**
   * Beside the title: what production runs as it goes back — `production runs v0.1.1` — and,
   * once it went back, what it replaced; `undefined` when it went back from a release not read.
   */
  readonly meta: string | undefined;
}

export function rollbackReview(input: RollbackReviewInput): RollbackReviewModel {
  const meta =
    input.live === undefined
      ? undefined
      : input.outcome.kind === "released"
        ? `replaces ${input.live}`
        : `production runs ${input.live}`;
  return { ...rollbackVerdictOf(input), meta };
}

function rollbackVerdictOf(input: RollbackReviewInput): ReviewModel {
  const { tag, nextTag, outcome, press } = input;
  const keeps =
    input.live === undefined
      ? "Production keeps running what it runs."
      : `Production keeps running ${input.live}.`;
  // Production moves: a deliberate press, never the review's first focus, never ⌘↵.
  const permission = input.permission;
  const comparing =
    input.comparisons.leaving === "reading" || input.comparisons.comingBack === "reading";
  const primary = {
    label: `Roll back to ${tag}`,
    enabled: !comparing && permission?.allowed !== false,
    safe: false,
  };
  const onItsWay = (why: string): ReviewModel => ({
    verdict: {
      state: "rolling-back",
      tone: "busy",
      title: `Rolling back to ${tag}`,
      why,
      fix: undefined,
    },
    consequence: RELEASE_FOLLOWS,
    primary: undefined,
  });
  if (press.kind === "running") return onItsWay(`Preparing ${nextTag}`);
  if (press.kind === "refused") {
    return {
      verdict: {
        state: "rollback-refused",
        tone: "attention",
        title: "Didn't roll back",
        why: press.reason,
        fix: undefined,
      },
      consequence: keeps,
      primary,
    };
  }
  switch (outcome.kind) {
    // Its title says it rolls back: under it, how long — never "Putting v0.1.58 live", a tag the
    // person never asked for (the run's roll back).
    case "releasing":
      return onItsWay(outcome.clock ?? `Preparing ${nextTag}`);
    case "released": {
      if (outcome.receipt !== undefined) return receiptReview("rolled-back", outcome.receipt);
      const age =
        outcome.at === undefined ? undefined : reviewAge(outcome.at, input.now)?.toLowerCase();
      return {
        verdict: {
          state: "rolled-back",
          tone: "done",
          title: `Rolled back to ${tag}`,
          why: `Production runs its commits again, as ${nextTag}${age === undefined ? "" : ` · went live ${age}`}`,
          fix: undefined,
        },
        consequence: `Production runs ${tag}'s commits again, as ${nextTag}.`,
        primary: undefined,
      };
    }
    case "superseded":
      return supersededModel({ state: "rollback-superseded", tag: nextTag, outcome });
    case "stalled":
      return stalledModel({
        state: "rollback-stalled",
        tag: nextTag,
        what: "roll back",
        at: outcome.at,
        unknown: outcome.unknown === true,
        error: outcome.error,
        keeps: undefined,
      });
    case "failed":
      return {
        verdict: {
          state: "rollback-failed",
          tone: "failed",
          title: `${nextTag} didn't go out`,
          why: outcome.error ?? outcome.detail ?? "Its deploy failed",
          fix: undefined,
        },
        consequence: stillRuns(
          outcome,
          input.services,
          [`went back to ${input.tag}`, `went back to ${input.tag}`],
          input.live,
        ),
        primary: undefined,
      };
    case "offered":
      break;
  }
  if (press.kind === "done") return onItsWay(`Preparing ${nextTag}`);
  if (permission?.allowed === false) {
    return {
      verdict: {
        state: "rollback-blocked",
        tone: "attention",
        // Whose it is instead is the refusal's own to say: who releases here, by name.
        title: "You can't roll back here",
        why: permission.reason.replace(/\.$/u, ""),
        fix: undefined,
      },
      consequence: keeps,
      primary,
    };
  }
  if (comparing) {
    return {
      verdict: {
        state: "checking",
        tone: "busy",
        title: "Comparing the rollback",
        why: "What leaves production and what comes back",
        fix: undefined,
      },
      consequence: keeps,
      primary,
    };
  }
  return {
    verdict: {
      state: "rollback-ready",
      tone: "quiet",
      title: `Goes back to ${tag}`,
      why:
        input.live === undefined
          ? "Production's newest release stays in the list"
          : `Production runs ${input.live} now`,
      fix: undefined,
    },
    consequence: `Production goes back to ${tag}, saved as ${nextTag}: ${listWords(
      input.services,
    )} ${oneOrMany(input.services.length, "gets", "get")} it again.`,
    primary,
  };
}

// ---------------------------------------------------------------------------
// A crew task
// ---------------------------------------------------------------------------

export interface CrewTaskReviewInput {
  /** The crewmate whose work it is. */
  readonly ownerName: string;
  /** The Mate whose code the work goes into: "Fen's code". */
  readonly mateName: string;
  /** The task's state as the crew's snapshot has it now — the only word on what happened. */
  readonly state: string;
  readonly check: {
    readonly state: "running" | "passed" | "failed";
    readonly output: string;
  } | null;
  readonly diffStat: { readonly insertions: number; readonly deletions: number } | null;
  /** The paths its copy conflicts on, when it does. */
  readonly conflicts: ReadonlyArray<string>;
  /** The Mate's edited paths its going in waits on. */
  readonly waitingOn: ReadonlyArray<string>;
  readonly landedCommit: string | null;
  /** Why it went to `rework` or `parked`, in the engine's words. */
  readonly reason?: string | null | undefined;
  readonly press?: ReviewPress | undefined;
  /**
   * A review piece's verdict on the piece it reviews (`CrewTask.verdict`), and that piece's name
   * (`CrewTask.reviews`); absent for any other piece, or before its reviewer reported.
   */
  readonly review?:
    | {
        readonly verdict: "accept" | "reject";
        readonly note: string;
        readonly of: string | null;
      }
    | undefined;
  /** The version its work is at; absent from an older server. */
  readonly version?: number | undefined;
  /**
   * The task's state when *Add to Fen's code* was pressed, and the version the press named. The
   * engine answers a press before the work goes in, so the work is on its way until the snapshot
   * leaves this state or a newer version replaces the pressed one, which the engine then drops.
   */
  readonly pressedAt?: { readonly state: string; readonly version: number | undefined } | undefined;
}

/** The last line a check printed: what failed, in its own words. */
function lastLine(output: string): string | undefined {
  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.at(-1);
}

/** The states *Add what it has* takes: work its crewmate never reported, or work sent back. */
function landsNow(state: string): boolean {
  return state === "working" || state === "rework";
}

/** "Fen's", "Atlas'": whose code it goes into. */
const whose = (name: string): string => (name.endsWith("s") ? `${name}'` : `${name}'s`);

/**
 * A crew task's review: what its button does to the Mate's code — adds the
 * crewmate's work as one commit — in the person's words, never the engine's
 * (no "land", no "your tree", no "deliver").
 */
export function crewTaskReview(input: CrewTaskReviewInput): ReviewModel {
  const { ownerName: owner, mateName: mate, state } = input;
  const code = `${whose(mate)} code`;
  const shipped = `Nothing is shipped until ${mate} ships it.`;
  const press = input.press ?? { kind: "idle" };
  const lands = `Adds ${whose(owner)} work to ${code} as one commit. ${shipped}`;
  const landsNowSentence = `Commits what ${owner} has so far and adds it to ${code}. ${shipped}`;
  const now = landsNow(state);
  const label = now ? "Add what it has" : `Add to ${code}`;
  const consequence = now ? landsNowSentence : lands;
  const off = { label, enabled: false, safe: false };

  // Only the snapshot says the work went in: the press's answer comes for work that waits or stops too.
  if (state === "landed") {
    return {
      verdict: {
        state: "landed",
        tone: "done",
        title: `In ${code}`,
        why: `${mate} ships it with its own work`,
        fix: undefined,
      },
      consequence: shipped,
      primary: undefined,
    };
  }
  const { pressedAt } = input;
  const superseded = (input.version ?? 0) > (pressedAt?.version ?? 0);
  const onItsWay =
    press.kind === "running" ||
    (press.kind === "done" && state === pressedAt?.state && !superseded);
  if (onItsWay || state === "landing" || state === "merging") {
    return {
      verdict: {
        state: "landing",
        tone: "busy",
        title: `Going into ${code}`,
        why:
          state === "merging"
            ? `${whose(owner)} copy takes in what's now in ${code} first`
            : `${whose(owner)} work goes into ${code}`,
        fix: undefined,
      },
      consequence,
      primary: off,
    };
  }
  if (press.kind === "refused") {
    return {
      verdict: {
        state: "land-refused",
        tone: "attention",
        title: "Not added",
        why: press.reason,
        fix: undefined,
      },
      consequence,
      // Pressed again, it is the press it was: a built piece's Accept keeps its name.
      primary: {
        label: state === "review" || state === "ready" ? WORK_PRESS_WORDS.accept : label,
        enabled: true,
        safe: false,
      },
    };
  }
  if (state === "parked") {
    return {
      verdict: {
        state: "land-parked",
        tone: "attention",
        title: "Stopped",
        why: input.reason ?? `${whose(owner)} task stopped where it was`,
        fix: undefined,
      },
      consequence: "Nothing goes in while it is stopped.",
      primary: undefined,
    };
  }
  // A review or an answer puts no code in: it closes, never "in the Mate's code". A review says
  // its verdict on the piece it reviews, which that verdict moved.
  if (state === "answered" || state === "reviewed") {
    const review = state === "reviewed" ? input.review : undefined;
    const note = review?.note.trim() ?? "";
    return {
      verdict: {
        state: "land-closed",
        tone: "done",
        title:
          review === undefined
            ? state === "reviewed"
              ? `${owner} reviewed it`
              : `${owner} answered`
            : review.verdict === "accept"
              ? `${owner} approved`
              : `${owner} rejected it`,
        why:
          review === undefined
            ? `It added nothing to ${code}`
            : review.verdict === "reject" && note !== ""
              ? note
              : review.of === null
                ? `Its review added nothing to ${code}`
                : `Its review of ${review.of}`,
        fix: undefined,
      },
      consequence: "Nothing goes in from it.",
      primary: undefined,
    };
  }
  if (state === "discarded") {
    return {
      verdict: {
        state: "land-discarded",
        tone: "done",
        title: "Dropped",
        why: `Its work never went into ${code}`,
        fix: undefined,
      },
      consequence: "Nothing goes in from dropped work.",
      primary: undefined,
    };
  }

  const blocked = (verdict: ReviewVerdict): ReviewModel => ({
    verdict,
    consequence: "It can go in once this is fixed.",
    primary: off,
  });
  if (input.conflicts.length > 0) {
    const where =
      input.conflicts.length <= 2
        ? listWords(input.conflicts.map(baseName))
        : `${String(input.conflicts.length)} files`;
    return blocked({
      state: "land-conflict",
      tone: "attention",
      title: `Clashes with what's now in ${code}, in ${where}`,
      why: `${whose(owner)} copy can't take in what's now in ${code}`,
      fix: {
        verb: "sort it out",
        problem: {
          what: `${whose(owner)} copy clashes with what's now in ${code}, in ${listWords(input.conflicts)}`,
          ask: "Sort out the clash in your copy and report back.",
        },
      },
    });
  }
  if (input.check?.state === "failed") {
    const line = lastLine(input.check.output);
    return blocked({
      state: "land-check-failed",
      tone: "failed",
      title: "Its checks fail",
      why: line ?? "Its check command failed",
      fix: {
        verb: "fix them",
        problem: {
          what: `${whose(owner)} checks fail`,
          ...(line === undefined ? {} : { error: line }),
          ask: "Find out why, fix it, and report back.",
        },
      },
    });
  }
  if (input.check?.state === "running" || state === "checking") {
    // Nothing is wrong: it waits for its check, and no press hurries it.
    return {
      verdict: {
        state: "land-check-running",
        tone: "busy",
        title: "Checking its work",
        why: "It can go in once its checks pass",
        fix: undefined,
      },
      consequence: lands,
      primary: off,
    };
  }
  if (state === "waiting-on-you" || input.waitingOn.length > 0) {
    // The button takes it from here once the edits are committed: it merges again first.
    return {
      verdict: {
        state: "land-waiting",
        tone: "attention",
        title:
          input.waitingOn.length === 0
            ? `Waits for ${whose(mate)} edits to be committed`
            : `Waits for ${whose(mate)} edits to ${listWords(input.waitingOn.map(baseName))} to be committed`,
        why: `Once ${mate} commits them, it can go in`,
        fix: undefined,
      },
      consequence: lands,
      primary: { label: `Add to ${code}`, enabled: true, safe: false },
    };
  }
  if (now) {
    return {
      verdict: {
        state: "land-now",
        tone: "quiet",
        title: state === "rework" ? `${owner} is reworking it` : `${owner} is still on it`,
        why: state === "rework" ? (input.reason ?? "It was sent back") : "It hasn't said it's done",
        fix: undefined,
      },
      consequence,
      primary: { label, enabled: input.diffStat !== null, safe: false },
    };
  }
  const checked = input.check?.state === "passed" ? "its checks pass" : "no checks ran";
  if (state === "review") {
    return {
      verdict: {
        state: "land-review",
        tone: input.check?.state === "passed" ? "ok" : "quiet",
        title: "Reported done",
        why: `Adding it accepts it · ${checked}`,
        fix: undefined,
      },
      consequence: `Accepts ${whose(owner)} work and adds it to ${code} as one commit. ${shipped}`,
      primary: { label: `Add to ${code}`, enabled: true, safe: true },
    };
  }
  if (state === "ready") {
    // Its size is the line under the title's: said once.
    const why =
      input.check?.state === "passed"
        ? `Its checks pass · nothing waits on ${whose(mate)} edits`
        : `No checks ran · nothing waits on ${whose(mate)} edits`;
    return {
      verdict: {
        state: "land-ready",
        tone: "ok",
        title: `Done, not in ${code} yet`,
        why,
        fix: undefined,
      },
      consequence: lands,
      primary: { label: `Add to ${code}`, enabled: true, safe: true },
    };
  }
  // Not started, waiting on another task, or asking something: nothing to add yet.
  return {
    verdict: {
      state: "land-not-yet",
      tone: "quiet",
      title: "Nothing to add yet",
      why: state === "blocked" ? `${owner} asked something first` : `${owner} hasn't started it`,
      fix: undefined,
    },
    consequence: "Nothing goes in until it is done.",
    primary: undefined,
  };
}
