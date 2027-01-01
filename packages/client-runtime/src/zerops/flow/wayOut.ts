/**
 * The way out of a failed deploy: what a person may press where the failure is said — a place's
 * Work page and a release's failed step in its sheet — one decision for both. It reads HQ's cause
 * of the failure (its finding on the job), HQ's offer of *Run again* to this person, whether the
 * person has a Mate of their own here to ask, and the states in which nothing is pressed.
 *
 * @module flow/wayOut
 */
import type { HqProblem } from "@t3tools/shared/hqProblems";

import { deployMay, deployStand } from "../hq/deployEnd.ts";
import type { HqJob } from "../hq/environments.ts";
import { stopKeyGap } from "./stopDetail.ts";

/** HQ's cause of a deploy job's ending: its finding's code (`deploy_<state>`) on that job. */
export function deployCauseOf(
  problems: ReadonlyArray<HqProblem> | undefined,
  job: WayOutFacts["job"],
): string | undefined {
  if (job === undefined || deployMay(job) !== undefined) return undefined;
  return problems?.find((problem) => problem.where.operationId === `deploy:${job.id}`)?.code;
}

/** HQ's finding of a deploy Zerops built nothing for: HQ asked no build, or Zerops did not start it. */
export const DEPLOY_NOT_BUILT = "deploy_not_built";

/**
 * The deploy job a release's failed step draws: the first of the jobs HQ names for the release
 * (`ReleaseRollout.jobs`, as the environment's `releaseJobs` carries them) that ended without
 * going live. Its id is the job HQ's finding (`deployCauseOf`) and *Run again* are read for.
 */
export function releaseFailedJob(jobs: ReadonlyArray<HqJob> | undefined): HqJob | undefined {
  return jobs?.find((job) => {
    if (job.kind !== "deploy") return false;
    const stand = deployStand(job);
    return stand === "failed" || stand === "refused";
  });
}

/** One press of a failed deploy's way out, by its act and how loud it is drawn. */
export interface WayOutPress {
  readonly act:
    | "run-again"
    | "ask-to-fix"
    | "renew-key"
    | "open-log"
    | "release-again"
    | "review-next";
  readonly look: "primary" | "secondary" | "quiet";
}

export interface WayOut {
  readonly presses: ReadonlyArray<WayOutPress>;
  /** Who may press *Run again*, where HQ holds it from this person; `undefined` otherwise. */
  readonly heldBy: string | undefined;
}

const NO_WAY_OUT: WayOut = { presses: [], heldBy: undefined };

/**
 * What a failed deploy offers this person. Nothing while busy (a release on its way, a deploy
 * running there). A deploy key that keeps HQ from deploying offers only its renewal, to one who may.
 * Nothing where the release created nothing it needed: its next release is the way out. A build
 * Zerops did not start (`deploy_not_built`, the platform's) offers *Run again* first and no Mate:
 * there is nothing of theirs to fix, and no log (`deployLogTarget`). A build or deploy that failed
 * in the code asks the person's own Mate to fix it first, then its log, with *Run again* quiet;
 * with no Mate of theirs, *Run again* leads. Where HQ holds *Run again* from this person, it is not
 * offered and `heldBy` says who may press it. A release's sheet adds its own go-on press after the
 * rest, primary only where nothing else leads: the next release's review, or *Release again* where
 * *Run again* is not offered (both would build the same commit).
 */
export function failedDeployWayOut(input: {
  /** A release is on its way to production, or a deploy runs there now (`wayOutInputOf`). */
  readonly busy: boolean;
  /** The release created nothing it needed (`releaseNotCreated`). */
  readonly notCreated: boolean;
  /** The deploy key keeps HQ from deploying: whether this person may renew it. */
  readonly keyGap: { readonly mayRenew: boolean } | undefined;
  /** HQ's cause of the failure (`deployCauseOf`); `undefined` where HQ holds none. */
  readonly cause: string | undefined;
  readonly may?: readonly string[] | undefined;
  /**
   * *Run again* of what failed (`stopRunAgain`), with who may press it where HQ holds it
   * from this person; `undefined` where HQ offers none.
   */
  readonly runAgain: { readonly heldBy: string | undefined } | undefined;
  /** The person has a Mate of their own here to ask (`useFixMates`). */
  readonly fixer: boolean;
  /** The failed deploy has a log to open. */
  readonly log: boolean;
  /** The release's own go-on press, in its sheet; none on a place's page. */
  readonly goOn?: "release-again" | "review-next" | undefined;
}): WayOut {
  if (input.busy) return NO_WAY_OUT;
  const may = input.may;
  if (input.keyGap !== undefined)
    return {
      presses:
        input.keyGap.mayRenew && (may?.includes("renew-key") ?? true)
          ? [{ act: "renew-key", look: "primary" }]
          : [],
      heldBy: undefined,
    };
  if (input.notCreated) return NO_WAY_OUT;
  const again = may === undefined || may.includes("run-again") ? input.runAgain : undefined;
  const heldBy = again?.heldBy;
  const runAgain = again !== undefined && heldBy === undefined;
  const platform = input.cause === DEPLOY_NOT_BUILT;
  const presses: WayOutPress[] = [];
  const acts = may ?? ["ask-to-fix", "run-again", "open-log", "review-next", "release-again"];
  for (const act of acts) {
    switch (act) {
      case "ask-to-fix":
        if (!input.fixer || platform) continue;
        break;
      case "run-again":
        if (!runAgain) continue;
        break;
      case "open-log":
        if (!input.log) continue;
        break;
      case "review-next":
      case "release-again":
        if (input.goOn !== act || (act === "release-again" && runAgain)) continue;
        break;
      default:
        continue;
    }
    const look = presses.length === 0 && act !== "open-log" ? "primary" : "quiet";
    presses.push({ act, look });
  }
  return { presses, heldBy };
}

/**
 * The way out on a place's page. A place that is down asks the person's own Mate first, whatever
 * failed there; what else it needs (its key renewed, the deploy run again) stands beside that.
 */
export function placeWayOut(
  wayOut: WayOut,
  place: { readonly down: boolean; readonly fixer: boolean },
): WayOut {
  if (!place.down || !place.fixer) return wayOut;
  return {
    ...wayOut,
    presses: [
      { act: "ask-to-fix", look: "primary" },
      ...wayOut.presses.flatMap((press): ReadonlyArray<WayOutPress> => {
        if (press.act === "ask-to-fix") return [];
        return [press.look === "primary" ? { ...press, look: "secondary" } : press];
      }),
    ],
  };
}

/**
 * What a failed deploy's way out is decided over, as every surface that says the failure reads
 * it: a place's Work page, a release's sheet, a Put live's sheet. Each reads these from the
 * same sources; `wayOutInputOf` alone turns them into the decision's input.
 */
export interface WayOutFacts {
  /** The environment is production. */
  readonly production: boolean;
  /** The release HQ says is on its way to production (`release.inFlight`). */
  readonly inFlight: string | undefined;
  /** The person's own Release press is on its way (`ApplicationRelease.releasing`). */
  readonly releasing: boolean;
  /** The platform says a deploy runs in the environment now (`StopView.tone === "pending"`). */
  readonly deploying: boolean;
  /** The release created nothing it needed (`releaseNotCreated`). */
  readonly notCreated: boolean;
  /** The environment's deploy key as HQ holds it now. */
  readonly key: {
    readonly keyHeld: boolean;
    readonly keyInvalid: boolean;
  };
  /** This person may renew the key from where the failure is said. */
  readonly mayRenewKey: boolean;
  /** HQ's findings on the application. */
  readonly problems: ReadonlyArray<HqProblem> | undefined;
  /** The failed job the surface draws (`releaseFailedJob` on a release's step). */
  readonly job: Pick<HqJob, "id" | "says" | "turn" | "may" | "left"> | undefined;
  /** What *Run again* asks for (`stopRunAgain`), by the release or commit it names. */
  readonly again:
    | {
        readonly label: string;
        readonly redeploys: ReadonlyArray<{ readonly after: string }>;
      }
    | undefined;
  /** The release whose step draws the failure; `undefined` on a place's page. */
  readonly tag?: string | undefined;
  /** HQ offers this person *Run again* here (`environmentDeployOffer`). */
  readonly mayRunAgain: boolean;
  /** Who may press *Run again*, where HQ holds it from this person (`environmentDeployHeld`). */
  readonly runAgainHeld: string | undefined;
  /** The person has a Mate of their own here to ask (`useFixMates`). */
  readonly fixer: boolean;
  /** The failed deploy has a log to open (`deployLogTarget`). */
  readonly log: boolean;
  /** A release sheet's own go-on press (`stoppedPressOf`). */
  readonly goOn?: "release-again" | "review-next" | undefined;
}

/**
 * The way out's input from its facts, the one derivation every surface reads: busy while a release
 * is on its way to production, the person's own press included, or a deploy runs there now; the
 * key gap of the environment's key as it is now (a key renewed since the failure is no gap);
 * HQ's cause of the very job the surface draws; *Run again* where HQ offers it or holds it, of the
 * failure the surface draws (on a release's step, that release's).
 */
export function wayOutInputOf(facts: WayOutFacts): Parameters<typeof failedDeployWayOut>[0] {
  const keyGap = stopKeyGap({ ...facts.key, project: "" });
  // A place's page says the key itself, not the job: an older failure there decides nothing.
  const may =
    keyGap !== undefined && facts.tag === undefined ? undefined : facts.job && deployMay(facts.job);
  const offered =
    facts.again !== undefined &&
    (may === undefined ||
      (!facts.job?.left && facts.again.redeploys.some(({ after }) => after === facts.job?.id))) &&
    (facts.tag === undefined || facts.again.label === facts.tag) &&
    (facts.mayRunAgain || facts.runAgainHeld !== undefined);
  return {
    busy:
      (facts.production && (facts.inFlight !== undefined || facts.releasing)) || facts.deploying,
    notCreated: facts.notCreated,
    keyGap: keyGap === undefined ? undefined : { mayRenew: facts.mayRenewKey },
    may,
    cause: deployCauseOf(facts.problems, facts.job),
    runAgain: offered ? { heldBy: facts.mayRunAgain ? undefined : facts.runAgainHeld } : undefined,
    fixer: facts.fixer,
    log: facts.log,
    goOn: facts.goOn,
  };
}
