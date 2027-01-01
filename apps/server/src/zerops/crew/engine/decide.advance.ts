/**
 * How the crew advances after every accepted input: each free crewmate's open task goes on or its next starts, and the run's clock and limits follow.
 *
 * @module crew/engine/decide.advance
 */
import type { Principal } from "@t3tools/contracts";
import { continueCard, fixCard, nudgeCard, resolveCard, reworkCard } from "./cards.ts";
import {
  handsOver,
  hostFrozen,
  isAtWork,
  isFree,
  loginHold,
  membersInOrder,
  openTaskOf,
  runLands,
  runOn,
  runningRun,
  startWaits,
  tasksInOrder,
  tasksOf,
  type CrewState,
  type MemberRecord,
  type TaskRecord,
  landsAs,
} from "./state.ts";
import { type Builder, dispatchPrincipal } from "./decide.step.ts";
import { rotateSession, startTask, continueTask } from "./decide.turns.ts";
import { land, mergeIn, reviewLeftOver, settleReviews } from "./decide.land.ts";
import {
  interruptCrew,
  wakeLead,
  followClock,
  followLongPieces,
  followRenewals,
  takeRenewals,
  dependencyWait,
  draftHold,
  shareLandings,
} from "./decide.run.ts";
import { claimTurn } from "./decide.claims.ts";
import { discard } from "./decide.presses.ts";
import { appReadyForReview } from "./decide.host.ts";
import { copyAtHand, copyFailed, giveBackIdleCopies } from "./decide.copies.ts";

/**
 * Starts the crewmate's oldest queued task whose dependencies wait for nothing more
 * (`dependencyWait`), when it is free: a press names its own task, which then starts as the
 * presser; every other starts as the running run's starter, or without a run as its creator. The
 * lead's plan starts only in a running run, a review once the app it opens had its try
 * (`appReadyForReview`), a pool writer's piece once its copy stands (`copyAtHand`), and a start
 * admission refused waits for *Try again* or a sign-in.
 */
export const pump = (
  b: Builder,
  handle: string,
  own?: { readonly taskId: string; readonly principal: Principal },
): void => {
  const member = b.state.members[handle];
  if (member === undefined || member.kind === "lead" || !isFree(b.state, handle)) return;
  if (openTaskOf(b.state, handle) !== undefined) return;
  if (hostFrozen(b.state, member.host)) return;
  const lane = member.lane?.state;
  if (lane !== undefined && lane !== "ready" && lane !== "kept" && lane !== "unheld") return;
  const startable = tasksOf(b.state, handle).filter(
    (task) =>
      task.state === "queued" &&
      task.starting === null &&
      task.cantStart === null &&
      !startWaits(b.state, member, task) &&
      // A review that also comes after the piece it reviews waits for that piece's review, not its
      // landing, which itself waits for the review.
      task.dependsOn.every(
        (id) => id === task.reviews || dependencyWait(b.state, id, handle) === undefined,
      ) &&
      (task.reviews === undefined || b.state.tasks[task.reviews]?.state === "review"),
  );
  const next = startable.find((task) => task.id === own?.taskId) ?? startable[0];
  if (next === undefined || !copyAtHand(b, member)) return;
  if (draftHold(b, member, "start") !== undefined) return;
  if (!appReadyForReview(b, next)) return;
  const ownCall = own !== undefined && own.taskId === next.id;
  startTask(b, next, ownCall ? own.principal : dispatchPrincipal(b.state, next), ownCall);
};

/** What a running run does with a free crewmate's open task. */
const carryOn = (b: Builder, member: MemberRecord, task: TaskRecord): void => {
  // Nothing is worked on in a copy without its setup; what is ready lands without it.
  if (copyFailed(member) && task.state !== "ready") return;
  const run = runningRun(b.state);
  if (member.carryOn !== null && task.state === "working") {
    if (member.carryOn.as === null && run === undefined) return;
    const as = member.carryOn.as ?? dispatchPrincipal(b.state, task);
    b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { carryOn: null } });
    continueTask(b, task, as, continueCard(task, member.carryOn.why), "continue");
    return;
  }
  if (run === undefined) return;
  const as = dispatchPrincipal(b.state, task);
  switch (task.state) {
    case "rework": {
      const on = task.wait?.on;
      if (on === "conflict") {
        continueTask(b, task, as, resolveCard(task, task.wait?.paths ?? []), "rework");
      } else if (on === "check-failed") {
        continueTask(
          b,
          task,
          as,
          fixCard(task, member.check ?? "the check", task.check?.output ?? ""),
          "rework",
        );
      } else if (on === "review") {
        continueTask(b, task, as, reworkCard(task, task.wait?.reason ?? ""), "rework");
      }
      return;
    }
    // Its merge waited for its tree to take in the Draft's newest code: the tree is free now.
    case "merging":
      if (!task.checkpointing) mergeIn(b, task);
      return;
    case "ready": {
      if (runLands(run, task)) land(b, task, as, "run");
      return;
    }
    case "working": {
      // A crewmate whose request to show its copy on dev waits on the person was told to stop
      // there: the answer comes as a turn of its own, so its silence is no missing report.
      const asked = member.host === null ? undefined : b.state.claims[member.host];
      if (
        task.midway === null ||
        member.lastEnd?.completed !== true ||
        task.nudgedAttempt === task.counters.attempt ||
        (asked?.handle === member.handle && asked.state === "requested")
      ) {
        return;
      }
      b.emit({
        _tag: "TaskUpdated",
        taskId: task.id,
        set: { nudgedAttempt: task.counters.attempt },
      });
      continueTask(b, b.task(task.id), as, nudgeCard(task), "nudge");
      return;
    }
    default:
      return;
  }
};

/** A crewmate is free, or something it waits on moved: its open task goes on, or its next starts. */
export const advanceMember = (b: Builder, handle: string): void => {
  const member = b.state.members[handle];
  if (member === undefined || !isFree(b.state, handle)) return;
  // Its piece was taken out of the plan while it worked: it leaves now, whatever holds its login.
  const leaves = openTaskOf(b.state, handle);
  if (leaves?.leaving === true && !hostFrozen(b.state, member.host)) return discard(b, leaves);
  // A copy a redeploy may still replace is left alone until it ends; and while its login holds it
  // (`loginHold`), nothing goes on into that limit until the hold lifts.
  if (hostFrozen(b.state, member.host) || loginHold(b.state, member.login) !== null) return;
  if (member.rotateWhenFree !== null) {
    rotateSession(b, member, member.rotateWhenFree.reason, member.rotateWhenFree.as);
  }
  if (claimTurn(b, b.state.members[handle]!)) return;
  const open = openTaskOf(b.state, handle);
  if (open === undefined) return pump(b, handle);
  const pressedBy = landsAs(open);
  if (pressedBy !== null && open.state === "ready") {
    land(b, open, pressedBy, "press-later");
    return;
  }
  // A builder's own piece lands once ready while no run is on: its Draft is the Mate's next step.
  if (open.state === "ready" && handsOver(b.state, open)) {
    land(b, open, dispatchPrincipal(b.state, open), "run");
    return;
  }
  carryOn(b, b.state.members[handle]!, open);
};

/**
 * What the lead planned while no run was on, agreed to or not, is the run's own from its start, and
 * so is what lands while it lasts, whoever's it was: its progress, its end and its lead's tools count
 * the pieces it carries out (`runWork.ts`).
 */
const takeIntoRun = (b: Builder): void => {
  const run = b.state.run;
  if (run === null || !isAtWork({ run, starting: null })) return;
  const on = runOn(b.state) !== undefined;
  for (const task of tasksInOrder(b.state)) {
    const planned =
      on &&
      task.source === "lead" &&
      task.runId === null &&
      (task.state === "queued" || task.state === "proposed");
    const landed =
      task.runId !== run.id && task.landedAt !== null && task.landedAt >= run.startedAt;
    if (!planned && !landed) continue;
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: {
        runId: run.id,
        // Whoever starts the plan asks for it; a piece begun before stays whose it was.
        ...(planned ? { askedBy: run.askedBy ?? null } : {}),
      },
    });
  }
};

/**
 * A reviewer at work on a piece that went in or will not has its turn stopped: nobody reads what it
 * would find, and the crew's next piece and its plan wait on it. `settleReviews` closes the review.
 */
const stopLeftReviews = (b: Builder): void => {
  for (const review of tasksInOrder(b.state)) {
    const member = b.state.members[review.owner];
    if (member?.active?.taskId !== review.id || review.leaving === true) continue;
    if (reviewLeftOver(b.state, review) === undefined) continue;
    b.emit({ _tag: "TaskUpdated", taskId: review.id, set: { leaving: true } });
    interruptCrew(b, [member]);
  }
};

/**
 * The run's clock follows its crew's work, each held login waits for its next renewal
 * (`followRenewals`), its long pieces for their lead (`followLongPieces`), its pool trees' landings go to
 * the branch they share (`shareLandings`), the crew advances, the pool copies nothing needs go back
 * (`giveBackIdleCopies`), and its lead is woken for what is its
 * to do, knowing whether anything of the crew waits on the person (`crewNeedsYou`, which the caller
 * reads).
 */
export const settle = (b: Builder, waitsOnPerson: (state: CrewState) => boolean): void => {
  // Before a hold is read or its wake set anew: one that is over holds nobody.
  takeRenewals(b);
  takeIntoRun(b);
  stopLeftReviews(b);
  settleReviews(b);
  // Before any builder moves on: what it waits for is on its way to the branch its tree follows.
  shareLandings(b);
  for (const member of membersInOrder(b.state)) advanceMember(b, member.handle);
  giveBackIdleCopies(b);
  wakeLead(b, waitsOnPerson(b.state));
  followRenewals(b);
  followLongPieces(b);
  followClock(b);
};
