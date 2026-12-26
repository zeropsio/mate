/**
 * crewMachines — the three crew state machines of ARCHITECTURE §4 (task, run,
 * Show-on-dev claim), amended by the PRD: a task can be `proposed`
 * (§5.4), a built piece moves only by an Accept, a Drop or its builder's new
 * report, a check without a reviewer goes straight to `ready` (§6.3), and
 * nothing waits on a turn slot (Δ14).
 *
 * Each machine is a pure function of a state and an event. It answers with the
 * next state (`moved`), a named reason a guard keeps it where it is (`held`),
 * or `illegal` for an event the state does not take. The machines own the
 * counters and caps of their rows; every action a row names in parentheses —
 * a card, a WIP commit, a reset, a backoff — is the engine's to perform.
 *
 * @module crewMachines
 */
import {
  CREW_FINISHED_TASK_STATES,
  type CrewClaimState,
  type CrewRunReason,
  type CrewRunState,
  type CrewTaskSource,
  type CrewTaskState,
  type ProviderRuntimeTurnStatus,
} from "@t3tools/contracts";

import { CREW_ROTATIONS_PER_ATTEMPT } from "./rotationDecision.ts";

export type Illegal<S> = {
  readonly kind: "illegal";
  readonly from: S;
  readonly event: string;
};

type Held<R extends string> = { readonly kind: "held"; readonly reason: R };

/* ------------------------------------------------------------------ claim */

export type ClaimEvent =
  | "request"
  | "grant"
  | "deny"
  | "refused"
  | "timeout"
  | "serves-lane"
  | "serves-other"
  | "turn-failed"
  | "report"
  | "press"
  | "person-dev-server"
  | "self-deploy"
  | "serves-tree";

const CLAIM_TABLE: Readonly<
  Record<CrewClaimState, Partial<Readonly<Record<ClaimEvent, CrewClaimState>>>>
> = {
  none: { request: "requested" },
  requested: { grant: "starting", deny: "none", refused: "none", timeout: "none" },
  starting: { "serves-lane": "held", "turn-failed": "releasing", "serves-other": "releasing" },
  held: {
    report: "releasing",
    press: "releasing",
    timeout: "releasing",
    "person-dev-server": "none",
    "self-deploy": "none",
  },
  releasing: { "serves-tree": "none", "turn-failed": "release-failed" },
  "release-failed": { "serves-tree": "none" },
};

/**
 * One Show-on-dev claim per dev host. `serves-*` events come from reading what
 * the dev server's process runs in, never from the engine's own record;
 * `person-dev-server` and `self-deploy` end a held claim because the person
 * wins (CONCEPT §3.3).
 */
export const claimTransition = (
  from: CrewClaimState,
  event: ClaimEvent,
): { readonly kind: "moved"; readonly to: CrewClaimState } | Illegal<CrewClaimState> => {
  const to = CLAIM_TABLE[from][event];
  return to === undefined ? { kind: "illegal", from, event } : { kind: "moved", to };
};

/* -------------------------------------------------------------------- run */

/**
 * Why a run paused: the person's press, or a dispatch admission refused (not
 * the login's signer, or no longer a member). A run has no spend or time limit,
 * and its usage stop holds only the crewmates of the login that reached it.
 */
type RunPauseReason = "person" | "admission";

export type RunEvent =
  | { readonly type: "start"; readonly admitted: boolean; readonly lanesReady: boolean }
  | { readonly type: "pause"; readonly reason: RunPauseReason }
  | { readonly type: "resume"; readonly admitted: boolean }
  | { readonly type: "finish" }
  | { readonly type: "cleaned" }
  | { readonly type: "stop" };

export type RunStep =
  | { readonly kind: "moved"; readonly to: CrewRunState; readonly reason?: RunPauseReason }
  | Held<"admission" | "lanes">
  | Illegal<CrewRunState | "none">;

/**
 * A run is what lets the crew start its own turns (PRD §2.4); manual work has
 * none. `finish` is every *Done when* line citing a landing, or the lead's
 * `crew_finish` accepted; `cleaned` is the clean lanes removed.
 */
export const runTransition = (from: CrewRunState | "none", event: RunEvent): RunStep => {
  const illegal: Illegal<CrewRunState | "none"> = { kind: "illegal", from, event: event.type };
  switch (event.type) {
    case "start":
      if (from !== "none") return illegal;
      if (!event.admitted) return { kind: "held", reason: "admission" };
      if (!event.lanesReady) return { kind: "held", reason: "lanes" };
      return { kind: "moved", to: "running" };
    case "pause":
      return from === "running" ? { kind: "moved", to: "paused", reason: event.reason } : illegal;
    case "resume":
      if (from !== "paused") return illegal;
      return event.admitted
        ? { kind: "moved", to: "running" }
        : { kind: "held", reason: "admission" };
    case "finish":
      return from === "running" ? { kind: "moved", to: "finishing" } : illegal;
    case "cleaned":
      return from === "finishing" ? { kind: "moved", to: "finished" } : illegal;
    case "stop":
      return from === "running" || from === "paused" ? { kind: "moved", to: "stopped" } : illegal;
  }
};

/* ------------------------------------------------------------------- task */

/** Failed rounds in a row, landing re-merges, crash re-queues. */
export const CREW_FAILED_ROUNDS_MAX = 2;
export const CREW_REMERGES_MAX = 3;
export const CREW_REQUEUES_MAX = 1;

export interface TaskCounters {
  /** The attempt in progress; a rework or a re-queue starts the next one. */
  readonly attempt: number;
  /** Times it was sent back to its builder, whatever sent it. */
  readonly reworks: number;
  /**
   * Rounds in a row that left a conflict unsolved or failed the check, none passing its check since:
   * only these can go round with nobody judging. A review that sends it back is someone's decision,
   * and a merge that conflicts anew is met by what others landed: the conflict before it was solved.
   */
  readonly failedRounds: number;
  /** Re-merges of the current landing because H moved. */
  readonly remerges: number;
  readonly requeues: number;
  /** Rotation endings in the current attempt. */
  readonly rotations: number;
}

export const TASK_START: TaskCounters = {
  attempt: 1,
  reworks: 0,
  failedRounds: 0,
  remerges: 0,
  requeues: 0,
  rotations: 0,
};

export interface CrewTask {
  readonly state: CrewTaskState;
  readonly counters: TaskCounters;
}

/** What a dispatch needs; there is no turn slot to wait for (PRD Δ14). */
interface DispatchFacts {
  readonly dependenciesLanded: boolean;
  readonly laneIdle: boolean;
  readonly hostFrozen: boolean;
  readonly admitted: boolean;
}

/** What a landing needs (ARCHITECTURE §5 *land*). */
interface LandFacts {
  readonly personTurnRunning: boolean;
  readonly hostFrozen: boolean;
  readonly laneShown: boolean;
  readonly lockTaken: boolean;
}

export type TaskEvent =
  | { readonly type: "accept" }
  | { readonly type: "dispatch"; readonly facts: DispatchFacts }
  | { readonly type: "message" }
  | { readonly type: "turn-ended" }
  | { readonly type: "report-blocked" }
  | { readonly type: "report-done" }
  /** Its builder asks for the code landed meanwhile: its copy merges it in, with no check. */
  | { readonly type: "take-landed" }
  /** That merge brought the landed code in: its builder goes on. */
  | { readonly type: "landed-taken" }
  | { readonly type: "land-now" }
  | { readonly type: "infrastructure-ending" }
  | { readonly type: "rotation-ending" }
  | { readonly type: "merge-clean" }
  /** A reader's linked review reported: its verdict is in, and it is done (`reviewed`). */
  | { readonly type: "review-reported" }
  /** The piece it reviews is at a version its reader was not asked about: its review opens again. */
  | { readonly type: "review-again" }
  /** A piece with no version on it, or changed since its check began: it merges and checks again. */
  | { readonly type: "read-afresh" }
  | { readonly type: "merge-conflict" }
  /** Asked to merge with the markers of the conflict it was sent back for still in its copy. */
  | { readonly type: "conflict-left" }
  | { readonly type: "merge-empty-base" }
  | { readonly type: "check-passed"; readonly reviewed: boolean }
  | { readonly type: "check-failed" }
  | { readonly type: "review-accepted" }
  | { readonly type: "review-rejected" }
  | { readonly type: "land"; readonly facts: LandFacts }
  | { readonly type: "trailer-found" }
  | { readonly type: "fast-forward" }
  /** The landing found nothing of the task's own to add: it closes reviewed or answered. */
  | { readonly type: "nothing-to-land"; readonly reviewed: boolean }
  | { readonly type: "head-moved" }
  | { readonly type: "not-fast-forward" }
  | { readonly type: "dirty-tree" }
  | { readonly type: "untracked-in-way" }
  | { readonly type: "index-lock" }
  /** `retried`: this landing already took its one retry after a missing object. */
  | { readonly type: "missing-object"; readonly retried: boolean }
  | { readonly type: "disk-full" }
  | { readonly type: "tree-clean" }
  | { readonly type: "wait-expired" }
  | { readonly type: "after-land" }
  | { readonly type: "park"; readonly reason: string }
  | { readonly type: "retry" }
  /** *Continue* on a step of its way that failed for good: it goes on from the state it stood in. */
  | { readonly type: "operation-continue"; readonly to: CrewTaskState }
  | { readonly type: "afresh" }
  | { readonly type: "discard" };

type TaskHoldReason =
  | "dependencies"
  | "lane-busy"
  | "host-frozen"
  | "admission"
  | "person-turn"
  | "lane-shown"
  | "lock";

/** A parked task's reason: the machine's own caps, or the engine's `park` reason. */
export type TaskStep =
  | {
      readonly kind: "moved";
      readonly to: CrewTaskState;
      readonly counters: TaskCounters;
      readonly parked?: string;
    }
  | Held<TaskHoldReason>
  | Illegal<CrewTaskState>;

/** A turn that ended without the crewmate's report: its task stands `working`. */
export const NO_REPORT = {
  ending: "no-report",
  detail: "its turn ended without a report",
} as const;

/**
 * Why a task stopped mid-way when the crew stopped working on its own, as its
 * row says it: "Stopped mid-way when you stopped it." — a clause opening with
 * *when*, in the person's words. No engine noun: the person never meets a
 * *run*.
 */
const runStopWords = (reason: CrewRunReason, stopAtUsagePercent: number | null): string => {
  switch (reason) {
    case "person":
      return "when you stopped it";
    // A past run's limits, which no run started now has: said without the figure it had.
    case "budget":
      return "when the money it could spend ran out";
    case "time":
      return "when its time ran out";
    // A past run's pause at its usage stop, which no run pauses at now: its plan named by nobody.
    case "usage":
      return stopAtUsagePercent === null
        ? "when its plan neared its limit"
        : `when its plan neared ${stopAtUsagePercent}% of its limit`;
    case "refused":
      return "when its next turn was refused";
  }
};

/**
 * How a piece whose turn a person stopped stands: nothing but a person takes it up again
 * (`personStopped`).
 */
export const PERSON_STOPPED = {
  ending: "person-stopped",
  detail: "a person stopped it",
} as const;

/**
 * How a turn that left its task `working` ends the task's attempt, and the
 * words for why: the crew stopped working on its own, its crewmate's plan
 * reached the run's usage stop (`heldAtStop`, that stop), something else
 * interrupted it, it failed, or the crewmate ended it without a report. The
 * next turn of the attempt opens it again.
 */
export const attemptEndingOf = (input: {
  readonly state: ProviderRuntimeTurnStatus;
  readonly errorMessage: string | undefined;
  readonly run:
    | {
        readonly state: CrewRunState;
        readonly reason: CrewRunReason | null;
        /** The plan's usage the run stops at; `null` when its stop is off. */
        readonly stopAtUsagePercent: number | null;
      }
    | undefined;
  readonly heldAtStop: number | null;
}): { readonly ending: string; readonly detail: string } => {
  switch (input.state) {
    case "interrupted":
    case "cancelled":
      if (input.run?.state === "paused") {
        return {
          ending: "run-paused",
          detail: runStopWords(input.run.reason ?? "person", input.run.stopAtUsagePercent),
        };
      }
      if (input.heldAtStop !== null) {
        return {
          ending: "plan-at-stop",
          detail: `when its plan reached the crew's usage stop of ${input.heldAtStop}%`,
        };
      }
      return input.run?.state === "stopped"
        ? {
            ending: "run-stopped",
            detail: runStopWords("person", input.run.stopAtUsagePercent),
          }
        : { ending: "interrupted", detail: "its turn was interrupted" };
    case "failed":
      return { ending: "failed", detail: input.errorMessage ?? "its turn failed" };
    case "completed":
      return NO_REPORT;
  }
};

/**
 * A lead's plan waits for the person's Accept only where its lead asks first (its
 * crew's opt-in setting, as the run started); every other task is queued.
 */
export const initialTaskState = (input: {
  readonly source: CrewTaskSource;
  readonly leadAsksFirst: boolean;
}): CrewTaskState => (input.source === "lead" && input.leadAsksFirst ? "proposed" : "queued");

/**
 * A task whose check passed: its copy's tip is the tree that lands, so no
 * edit is ever committed onto it (a boot sweep, a turn's end) and none lands.
 */
export const CHECKED_STATES: ReadonlySet<CrewTaskState> = new Set([
  "ready",
  "review",
  "landing",
  "waiting-on-you",
]);

/** Why a checked task stopped: its copy changed after the check. */
export const EDITED_AFTER_CHECK =
  "its copy has edits made after its check; they stay in its copy and do not land";
export const MOVED_AFTER_CHECK =
  "its copy moved after its check; the change stays in its copy and does not land";
/**
 * A built piece: its check passed and it waits for an Accept. Only the person's Accept, a Drop or
 * its builder's new report moves it; a message reaches its builder and leaves it waiting.
 */
export const BUILT_STATES: ReadonlySet<CrewTaskState> = new Set([
  "ready",
  "review",
  "waiting-on-you",
]);

/** Where the crewmates' reviews linked to a built piece stand: none, one under way, or their verdict. */
export type LinkedReviews = "none" | "under-way" | "accepted" | "rejected";

/**
 * A built piece's review, one table for every landing mode. A passed check goes to `review` while
 * it waits for a reviewer (`readers`) or the lead (`lead`, landing `lead` only), else to `ready`.
 * In review, its linked reviews come first and the lead after them; a lead that accepted without
 * them decided for good, so a landing that merges again asks nobody. Where no lead reviews, their
 * verdict moves it (`accept` to ready, `reject` back to its builder), and with no verdict it waits
 * for the person (`person`). So the person's Accept never comes before its review.
 */
export const builtPieceReview = (input: {
  /** The run lands after the lead's review, and there is a lead. */
  readonly leadReviews: boolean;
  /** This attempt was accepted already (a landing that merged again). */
  readonly leadAccepted: boolean;
  readonly reviews: LinkedReviews;
}): "readers" | "lead" | "person" | "accept" | "reject" => {
  if (input.leadReviews && input.leadAccepted) return "person";
  if (input.reviews === "under-way") return "readers";
  if (input.leadReviews) return "lead";
  switch (input.reviews) {
    case "accepted":
      return "accept";
    case "rejected":
      return "reject";
    case "none":
      return "person";
  }
};

/** The states a stopped task goes on from when a step of its way failed for good. */
const GOES_ON_FROM: ReadonlySet<CrewTaskState> = new Set([
  "working",
  "merging",
  "checking",
  "landing",
]);

const RETURNS_TO_WORK_ON_MESSAGE: ReadonlySet<CrewTaskState> = new Set([
  "working",
  "blocked",
  "checking",
]);

const dispatchHold = (facts: DispatchFacts): TaskHoldReason | undefined =>
  !facts.dependenciesLanded
    ? "dependencies"
    : !facts.laneIdle
      ? "lane-busy"
      : facts.hostFrozen
        ? "host-frozen"
        : !facts.admitted
          ? "admission"
          : undefined;

const landHold = (facts: LandFacts): TaskHoldReason | undefined =>
  facts.personTurnRunning
    ? "person-turn"
    : facts.hostFrozen
      ? "host-frozen"
      : facts.laneShown
        ? "lane-shown"
        : !facts.lockTaken
          ? "lock"
          : undefined;

/**
 * One task through its states. A message returns a task that is working,
 * blocked or being checked to work; in `rework` it is the rework's dispatch,
 * admitted by the engine's `message` path. A built piece takes no message:
 * its builder's new `report-done` merges and checks it again. `blocked` is its
 * builder's own word, so its later `report-done` takes it back. `take-landed`
 * merges the code landed meanwhile into a working piece's copy and
 * `landed-taken` puts it back to work, so its builder builds on that code
 * before it reports done; a conflict there is a round like any. `land-now` is
 * *Land* pressed before the crewmate reported (PRD §5.2 step 5′), or on a
 * task back for rework: the copy lands as it stands if it merges and checks.
 * `retry` is the person's *Try again* on a stopped task: a fresh attempt in
 * the queue. `afresh` is *Start afresh* on any started task not yet done
 * with: the same fresh attempt in the queue, its work so far kept aside.
 */
export const taskTransition = (task: CrewTask, event: TaskEvent): TaskStep => {
  const { state: from, counters } = task;
  const illegal: Illegal<CrewTaskState> = { kind: "illegal", from, event: event.type };
  const to = (state: CrewTaskState, next: TaskCounters = counters): TaskStep => ({
    kind: "moved",
    to: state,
    counters: next,
  });
  const park = (reason: string): TaskStep => ({
    kind: "moved",
    to: "parked",
    counters,
    parked: reason,
  });
  const rework = (failedRounds: number): TaskStep =>
    to("rework", { ...counters, reworks: counters.reworks + 1, failedRounds });
  const failedRound = (): TaskStep => rework(counters.failedRounds + 1);
  const nextAttempt = (): TaskStep =>
    counters.failedRounds > CREW_FAILED_ROUNDS_MAX
      ? park("failed-rounds")
      : to("working", { ...counters, attempt: counters.attempt + 1, remerges: 0, rotations: 0 });

  switch (event.type) {
    case "accept":
      return from === "proposed" ? to("queued") : illegal;
    case "dispatch": {
      if (from !== "queued" && from !== "rework") return illegal;
      const hold = dispatchHold(event.facts);
      if (hold) return { kind: "held", reason: hold };
      return from === "queued" ? to("working") : nextAttempt();
    }
    case "message":
      if (from === "rework") return nextAttempt();
      return RETURNS_TO_WORK_ON_MESSAGE.has(from) ? to("working") : illegal;
    case "turn-ended":
      return from === "working" ? to("working") : illegal;
    case "report-blocked":
      return from === "working" ? to("blocked") : illegal;
    case "report-done":
      return from === "working" || from === "blocked" || BUILT_STATES.has(from)
        ? to("merging")
        : illegal;
    case "take-landed":
      return from === "working" ? to("merging") : illegal;
    case "landed-taken":
      return from === "merging" ? to("working") : illegal;
    case "land-now":
      return from === "working" || from === "rework" ? to("merging") : illegal;
    case "infrastructure-ending":
      if (from !== "working") return illegal;
      return counters.requeues >= CREW_REQUEUES_MAX
        ? park("infrastructure")
        : to("queued", {
            ...counters,
            attempt: counters.attempt + 1,
            requeues: counters.requeues + 1,
            rotations: 0,
          });
    case "rotation-ending":
      if (from !== "working") return illegal;
      return counters.rotations >= CREW_ROTATIONS_PER_ATTEMPT
        ? park("rotations")
        : to("working", { ...counters, rotations: counters.rotations + 1 });
    case "merge-clean":
      return from === "merging" ? to("checking") : illegal;
    case "review-reported":
      return from === "merging" ? to("reviewed") : illegal;
    case "review-again":
      return from === "reviewed"
        ? to("queued", { ...counters, attempt: counters.attempt + 1, rotations: 0 })
        : illegal;
    case "read-afresh":
      return from === "checking" || BUILT_STATES.has(from) ? to("merging") : illegal;
    case "merge-conflict":
      return from === "merging" ? rework(counters.failedRounds) : illegal;
    case "conflict-left":
      return from === "merging" ? failedRound() : illegal;
    case "merge-empty-base":
      return from === "merging" ? park("empty-merge-base") : illegal;
    case "check-passed":
      return from === "checking"
        ? to(event.reviewed ? "review" : "ready", { ...counters, failedRounds: 0 })
        : illegal;
    case "check-failed":
      return from === "checking" ? failedRound() : illegal;
    case "review-accepted":
      return from === "review" ? to("ready") : illegal;
    case "review-rejected":
      return from === "review" ? rework(counters.failedRounds) : illegal;
    case "land": {
      if (from !== "ready") return illegal;
      const hold = landHold(event.facts);
      return hold ? { kind: "held", reason: hold } : to("landing");
    }
    case "trailer-found":
    case "fast-forward":
      return from === "landing" ? to("landed") : illegal;
    case "nothing-to-land":
      return from === "landing" ? to(event.reviewed ? "reviewed" : "answered") : illegal;
    case "head-moved":
    case "not-fast-forward":
      if (from !== "landing") return illegal;
      return counters.remerges >= CREW_REMERGES_MAX
        ? park("remerges")
        : to("merging", { ...counters, remerges: counters.remerges + 1 });
    case "dirty-tree":
    case "untracked-in-way":
      return from === "landing" ? to("waiting-on-you") : illegal;
    case "index-lock":
      return from === "landing" ? to("ready") : illegal;
    case "missing-object":
      if (from !== "landing") return illegal;
      return event.retried ? park("missing-object") : to("ready");
    case "disk-full":
      return from === "landing" ? park("disk-full") : illegal;
    case "tree-clean":
      return from === "waiting-on-you" ? to("merging") : illegal;
    case "wait-expired":
      return from === "waiting-on-you" ? to("ready") : illegal;
    case "after-land":
      return from === "landed" ? to("landed") : illegal;
    case "park":
      return CREW_FINISHED_TASK_STATES.has(from) || from === "proposed" || from === "parked"
        ? illegal
        : park(event.reason);
    case "retry":
    case "afresh":
      return from === "parked" ||
        (event.type === "afresh" &&
          !CREW_FINISHED_TASK_STATES.has(from) &&
          from !== "proposed" &&
          from !== "queued")
        ? to("queued", {
            ...counters,
            attempt: counters.attempt + 1,
            reworks: 0,
            failedRounds: 0,
            remerges: 0,
            requeues: 0,
            rotations: 0,
          })
        : illegal;
    case "operation-continue":
      return GOES_ON_FROM.has(event.to) && from === "parked" ? to(event.to) : illegal;
    case "discard":
      return CREW_FINISHED_TASK_STATES.has(from) ? illegal : to("discarded");
  }
};
