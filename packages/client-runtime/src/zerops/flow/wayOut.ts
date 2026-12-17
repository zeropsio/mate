/**
 * The way out of a failed deploy: what a person may press where the failure is said — a place's
 * Work page and a release's failed step in its sheet — one decision for both. It reads HQ's cause
 * of the failure (its finding on the job), HQ's offer of *Run again* to this person, whether the
 * person has a Mate of their own here to ask, and the states in which nothing is pressed.
 *
 * @module flow/wayOut
 */
import type { HqProblem } from "@t3tools/shared/hqProblems";

/** HQ's cause of a deploy job's ending: its finding's code (`deploy_<state>`) on that job. */
export function deployCauseOf(
  problems: ReadonlyArray<HqProblem> | undefined,
  job: string | undefined,
): string | undefined {
  if (job === undefined) return undefined;
  return problems?.find((problem) => problem.where.operationId === `deploy:${job}`)?.code;
}

/** HQ's finding of a deploy Zerops built nothing for: HQ asked no build, or Zerops did not start it. */
const NOT_BUILT = "deploy_not_built";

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
 * What a failed deploy offers this person. Nothing while a release is on its way or the place's
 * state is not yet read, nor where the release created nothing it needed (its next release is the
 * way out). A deploy key that keeps HQ from deploying offers only its renewal, to one who may.
 * A build Zerops did not start (`deploy_not_built`, the platform's) offers *Run again* first and
 * no Mate: there is nothing of theirs to fix; its log stays a quiet press where it has one. A build or deploy that failed in the code asks the
 * person's own Mate to fix it first, then its log, with *Run again* quiet; with no Mate of theirs,
 * *Run again* leads. Where HQ holds *Run again* from this person, it is not offered and `heldBy`
 * says who may press it. A release's sheet adds its own go-on press after the rest, primary only
 * where nothing else leads: the next release's review, or *Release again* where *Run again* is not
 * offered (both would build the same commit).
 */
export function failedDeployWayOut(input: {
  /** A release is on its way, or the place's state is still being read. */
  readonly busy: boolean;
  /** The release created nothing it needed (`releaseNotCreated`). */
  readonly notCreated: boolean;
  /** The deploy key keeps HQ from deploying: whether this person may renew it. */
  readonly keyGap: { readonly mayRenew: boolean } | undefined;
  /** HQ's cause of the failure (`deployCauseOf`); `undefined` where HQ holds none. */
  readonly cause: string | undefined;
  /**
   * *Run again* of the one failed deploy (`stopRunAgain`), with who may press it where HQ holds it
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
  if (input.busy || input.notCreated) return NO_WAY_OUT;
  if (input.keyGap !== undefined)
    return {
      presses: input.keyGap.mayRenew ? [{ act: "renew-key", look: "primary" }] : [],
      heldBy: undefined,
    };
  const heldBy = input.runAgain?.heldBy;
  const runAgain = input.runAgain !== undefined && heldBy === undefined;
  const platform = input.cause === NOT_BUILT;
  const ask = input.fixer && !platform;
  const presses: WayOutPress[] = [];
  if (ask) presses.push({ act: "ask-to-fix", look: "primary" });
  if (runAgain) presses.push({ act: "run-again", look: ask ? "quiet" : "primary" });
  if (input.log) presses.push({ act: "open-log", look: "quiet" });
  // Release again would build what Run again builds: one press, one outcome.
  if (input.goOn === "review-next" || (input.goOn === "release-again" && !runAgain))
    presses.push({ act: input.goOn, look: presses.length === 0 ? "primary" : "quiet" });
  return { presses, heldBy };
}
