/**
 * A person's presses on the crew: the crew home, the run, a message, an answer, Continue, discard, review, Land and removing a crewmate.
 *
 * @module crew/engine/decide.presses
 */
import {
  CREW_FINISHED_TASK_STATES,
  type ChatAttachment,
  type ConversationId,
  type CrewCommand,
  type CrewCopyShown,
  crewCommandReach,
  type Principal,
  recordedPersonId,
  WakeId,
} from "@t3tools/contracts";
import { askerOf } from "../../../engine/MateEngine.ts";
import type { CrewDefinition } from "@t3tools/shared/crewHome";
import * as DateTime from "effect/DateTime";

import { runWorkOf, tasksOfRun } from "./runWork.ts";
import { runTransition } from "../crewMachines.ts";
import { implicitTaskTitle, routeCrewMessage } from "../crewRouting.ts";
import {
  answerCard,
  fixCard,
  goalCard,
  mateWordsCard,
  resolveCard,
  type SentCard,
} from "./cards.ts";
import {
  CHANGED_OUTSIDE_WORDS,
  type CrewEffectPayload,
  type HostRead,
  taskAssignment,
  type TaskSeen,
} from "./command.ts";
import {
  upNextKey,
  copyBeingRemoved,
  copyBusy,
  copyWaits,
  copyKeptRowId,
  copyWriting,
  hostFrozen,
  isCopyUnreadRow,
  isDeliveryRow,
  isFree,
  runOn,
  isOpenTask,
  isWorking,
  leadOf,
  limitHeld,
  loginHold,
  membersInOrder,
  openTaskOf,
  tasksInOrder,
  tasksOf,
  shownStateOf,
  type AttentionRecord,
  type CrewState,
  type MemberRecord,
  type TaskRecord,
  changedSince,
  ownsTask,
  accepted,
  personStopped,
  plannedFor,
  leadReplyKey,
  questionKey,
  isCopyUnread,
  type StartGoal,
} from "./state.ts";
import {
  busyWords,
  dispatchPrincipal,
  Rejected,
  wrongState,
  type Builder,
  userOf,
  withAsker,
  mixAsker,
  step,
  stepOrRefuse,
  createTask,
  attemptsOf,
  countLeadWakesAfresh,
  requireApplied,
  requireFreeCopy,
  stopApp,
} from "./decide.step.ts";
import {
  deliver,
  keepAlong,
  keepSaid,
  replaceGoal,
  sendTurn,
  turnPrincipal,
  rotateSession,
  startTask,
  continueTask,
  takesTurn,
} from "./decide.turns.ts";
import { reviewTask, landPress, mergeIn } from "./decide.land.ts";
import {
  applyHome,
  discardUnfinishedTasks,
  dropsUnlanded,
  portsAtStart,
  removeLane,
  requireRemovable,
  saveHome,
} from "./decide.home.ts";
import { copyAtHand, copyFailed, setUpCopyAgain } from "./decide.copies.ts";
import {
  pauseRun,
  runFrom,
  startRun,
  requireRun,
  resumeRefused,
  resumeRun,
  stopRun,
  stopRunOfNobody,
  finishRun,
  interruptCrew,
  holdWhileStarting,
  startAgain,
  continueLimited,
  passStop,
} from "./decide.run.ts";
import { endRequest, requestClaim, grantClaim, releaseClaim } from "./decide.claims.ts";
import { pump } from "./decide.advance.ts";
import { readCopyAgain, recover, runApp } from "./decide.host.ts";

type StartPress = Extract<CrewCommand, { readonly _tag: "start" }>;

const restartGoal = (b: Builder, press: StartPress) => {
  const run = b.state.run;
  if (run?.state !== "stopped" || run.ask !== press.ask || run.from?.task !== press.from?.task) {
    return undefined;
  }
  const lead = leadOf(b.state);
  if (lead === undefined) return undefined;
  const left = runWorkOf(b.state, run)
    .counted.map((id) => b.task(id))
    .filter((task) => task.leftByStop === true);
  if (left.length === 0) return undefined;
  return {
    handle: lead.handle,
    text: [
      "Finish the agreed pieces that the crew had yet to start.",
      ...left.map((task) => `- ${task.title} — ${task.card.brief}`),
    ].join("\n"),
  };
};

/**
 * A run started for a press, as `as`: a press with a goal tells the crew's lead to plan and run it
 * as the run begins (a run that waits for its Draft's code tells it once it begins).
 */
const startPressed = (
  b: Builder,
  press: StartPress,
  as: Principal,
  shown: ReadonlyArray<ChatAttachment>,
  whileSettingUp?: true,
): void => {
  const input = b.envelope.input;
  const hosts = input._tag === "Press" || input._tag === "YourTurn" ? input.hosts : undefined;
  if (hosts !== undefined) portsAtStart(b, hosts);
  const lead = press.goal === undefined ? undefined : leadOf(b.state);
  if (press.goal !== undefined && lead === undefined) {
    throw new Rejected("invalid-definition", "a task for the crew needs a lead");
  }
  let goal =
    lead === undefined || press.goal === undefined
      ? undefined
      : { handle: lead.handle, text: press.goal, ...withShown(shown) };
  if (goal !== undefined || plannedFor(b.state, press).length > 0) leaveStoppedAsks(b);
  else goal = restartGoal(b, press);
  startRun(
    b,
    {
      stopAtUsagePercent: press.stopAtUsagePercent,
      landing: press.landing,
      devGrant: press.devGrant,
    },
    {
      ask: press.ask,
      from: press.from,
      draft: press.draft,
      as,
      ...(whileSettingUp === undefined ? {} : { whileSettingUp }),
      ...(goal === undefined ? {} : { goal }),
    },
  );
  if (goal !== undefined && b.state.starting === null) tellGoal(b, goal, as);
};

/**
 * A new goal, or a new plan of the lead's, takes up nothing a stopped run left waiting on the person: its pieces that asked or
 * stopped leave the plan, their work kept aside, so their builders are free for the new plan, and
 * its lead's own question goes with the goal it was about.
 */
const leaveStoppedAsks = (b: Builder): void => {
  if (b.state.run?.state !== "stopped") return;
  if (Object.keys(b.state.lead.questions).length > 0) {
    b.emit({ _tag: "LeadUpdated", set: { questions: {} } });
  }
  for (const task of tasksInOrder(b.state)) {
    if (task.runId === null || (task.state !== "blocked" && task.state !== "parked")) continue;
    // A copy still busy or frozen is let finish: the piece leaves once it is free (`advanceMember`).
    if (isFree(b.state, task.owner) && !hostFrozen(b.state, b.member(task.owner).host)) {
      discard(b, task);
    } else {
      b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { leaving: true } });
    }
  }
};

/** A start's pictures as its goal carries them; none: absent. */
const withShown = (attachments: ReadonlyArray<ChatAttachment>) =>
  attachments.length === 0 ? {} : { attachments };

/** The crew's new task told to its lead, as the crew's card in its conversation. */
export const tellGoal = (b: Builder, goal: StartGoal, as: Principal): void => {
  const sent = goalCard(goal.text);
  replaceGoal(b, goal.handle);
  message(
    b,
    goal.handle,
    sent.text,
    withAsker(as, b.state.run?.askedBy ?? null),
    goal.attachments ?? [],
    undefined,
    sent.card,
  );
};

/**
 * A start given while another of the Mate's crews works waits as this crew's one start up next;
 * a crew that already has one, or works itself, refuses it.
 */
const waitUpNext = (b: Builder, press: StartPress, shown: ReadonlyArray<ChatAttachment>): void => {
  if (runFrom(b.state.run) !== "none" || b.state.starting !== null) {
    throw wrongState(`the run is ${runFrom(b.state.run)}`);
  }
  if (b.state.upNext !== null) throw wrongState("the crew already has a task up next");
  if (press.goal !== undefined && leadOf(b.state) === undefined) {
    throw new Rejected("invalid-definition", "a task for the crew needs a lead");
  }
  b.emit({
    _tag: "UpNextUpdated",
    upNext: {
      at: b.now,
      as: b.envelope.principal,
      askedBy: askerOf(b.envelope.principal),
      press,
      ...(shown.length === 0 ? {} : { shown }),
    },
  });
};

/**
 * None of the Mate's other crews works any more: the start up next goes as the person who gave
 * it, also while its builders' copies are still being made: nobody is there to press it again, and
 * a piece waits for its copy. One that can no longer start is dropped, the crew notes why, and
 * keeps that its turn came (`missedTurn`), so the card it came from says so in place rather than
 * offering it afresh.
 */
export const upNextGoes = (b: Builder): void => {
  const upNext = b.state.upNext;
  if (upNext === null) return;
  b.emit({ _tag: "UpNextUpdated", upNext: null });
  try {
    if (!ownsTask(upNext.press) && plannedFor(b.state, upNext.press).length === 0) {
      throw wrongState("the work planned for it is gone");
    }
    const as = withAsker(upNext.as, upNext.askedBy ?? null);
    startPressed(b, upNext.press, as, upNext.shown ?? [], true);
  } catch (error) {
    if (!(error instanceof Rejected)) throw error;
    // Only a crew no longer set up refuses a start without words of its own (`requireApplied`).
    const why = error.detail ?? "the crew is no longer set up";
    b.emit({
      _tag: "ErrorNoted",
      text: `The task up next did not start: ${why}`,
      about: "crew",
    });
    const { ask, from } = upNext.press;
    b.emit({
      _tag: "TurnMissed",
      missed: {
        at: b.now,
        why,
        ...(ask === undefined ? {} : { ask }),
        ...(from === undefined ? {} : { from }),
      },
    });
  }
};

/**
 * *Put back* or *Don't start it* on the crew's task up next: it waits no more, so no run starts for
 * it when the crew's turn comes, and the crew no longer holds its Board task. Only the task the
 * person saw up next goes: none waiting, or another one, is refused.
 */
const dropUpNext = (
  b: Builder,
  seen: Extract<CrewCommand, { readonly _tag: "dropUpNext" }>,
): void => {
  const { upNext } = b.state;
  const named =
    seen.key === undefined
      ? seen.task !== undefined && upNext?.press.from?.task === seen.task
      : upNext !== null && upNextKey(upNext) === seen.key;
  if (!named) throw wrongState("the crew has no such task up next");
  b.emit({ _tag: "UpNextUpdated", upNext: null });
};

export const pressed = (
  b: Builder,
  press: CrewCommand,
  refusal: string | null,
  home: CrewDefinition | undefined,
  seen: TaskSeen | undefined,
  hosts?: Readonly<Record<string, HostRead>>,
  otherAtWork?: true,
  mate?: ConversationId,
  shown: ReadonlyArray<ChatAttachment> = [],
): void => {
  const reach = crewCommandReach(press);
  if (refusal !== null && reach.kind !== "reads" && reach.kind !== "stops") {
    throw new Rejected("not-allowed", refusal);
  }
  const as = b.envelope.principal;
  // A crew whose home was written and never made is removed like any other: its home goes with it.
  // A kept copy outlives its crew, and is dropped with or without one.
  if (press._tag !== "apply" && press._tag !== "removeCrew" && press._tag !== "copyDrop") {
    requireApplied(b);
  }
  switch (press._tag) {
    case "apply": {
      if (home === undefined)
        throw new Rejected("invalid-definition", "the crew home is unreadable");
      const start = press.start;
      if (start === undefined) {
        const before = b.state.members;
        applyHome(b, home, "nextTurn", hosts);
        retryRefused(b, before, as);
        return holdWhileStarting(b, press.from);
      }
      if (b.state.applied !== null) throw wrongState("the crew has already been set up");
      const lead = home.members.find((member) => member.kind === "lead");
      if (lead === undefined) {
        throw new Rejected("invalid-definition", "starting the saved goal needs a lead");
      }
      // A first run with no card may still name the conversation it reports to; only a card's
      // run works in a Draft.
      if (
        home.ask !== start.ask ||
        (start.ask === undefined ? start.draft !== undefined : start.from === undefined)
      ) {
        throw new Rejected(
          "invalid-definition",
          "the first run needs the card that set up this crew",
        );
      }
      // Its lead reads the brief in its prompt; the card names the task it plans.
      const goal = { handle: lead.handle, text: home.brief.title, ...withShown(shown) };
      // The Mate's crews take turns: a crew made while another works is made now, and its first run
      // is its task up next. The conversation is not held for it: the crew at work reports there.
      if (otherAtWork !== undefined) {
        applyHome(b, home, "nextTurn", hosts);
        return waitUpNext(
          b,
          {
            _tag: "start",
            ...start.options,
            ...(start.ask === undefined ? {} : { ask: start.ask }),
            ...(start.from === undefined ? {} : { from: start.from }),
            ...(start.draft === undefined ? {} : { draft: start.draft }),
            goal: goal.text,
          },
          shown,
        );
      }
      const startFirstRun = () =>
        startRun(b, start.options, {
          ask: start.ask,
          from: start.from,
          draft: start.draft,
          whileSettingUp: true,
          goal,
        });
      // A run in a Draft brings the trees to it before the copies are cut from them.
      applyHome(b, home, "nextTurn", hosts, start.draft === undefined ? undefined : startFirstRun);
      if (start.draft === undefined) startFirstRun();
      // A run that waits for its Draft's code tells its lead as it starts.
      if (b.state.starting === null) tellGoal(b, goal, as);
      return holdWhileStarting(b, press.from);
    }
    case "briefSave":
    case "jobSave": {
      if (home === undefined)
        throw new Rejected("invalid-definition", "the crew home is unreadable");
      const before = b.state.members;
      saveHome(b, home, press.apply);
      return retryRefused(b, before, as);
    }
    case "start":
      // A start given again: the turn it missed is behind it, whether it waits or starts.
      if (b.state.missedTurn !== null) b.emit({ _tag: "TurnMissed", missed: null });
      // A paused run stands until its person moves it: starting another one ends it, as Stop does.
      if (b.state.run?.state === "paused") stopRun(b, b.state.run.id);
      if (otherAtWork !== undefined) return waitUpNext(b, press, shown);
      // Started at once, it is no longer up next.
      if (b.state.upNext !== null) b.emit({ _tag: "UpNextUpdated", upNext: null });
      return startPressed(b, press, as, shown);
    case "pause": {
      const run = requireRun(b, press.runId);
      if (runTransition(runFrom(run), { type: "pause", reason: "person" }).kind !== "moved") {
        throw wrongState(`the run is ${runFrom(run)}`);
      }
      return pauseRun(b, "person", null);
    }
    case "resume":
      return resumeRun(b, press);
    case "stop":
      return stopRun(b, press.runId);
    case "dropUpNext":
      return dropUpNext(b, press);
    case "startAgain":
      return startAgain(b);
    case "finish":
      finishRun(b, requireRun(b, press.runId));
      return;
    case "message":
      return message(b, press.handle, press.text, as, press.attachments, mate);
    case "tell":
      return tell(
        b,
        press.also === undefined
          ? press.text
          : `${press.text}\n\n${alsoReads(b, press.also, as, mate)}`,
        press.mentions,
        as,
        shown,
      );
    case "taskCreate": {
      b.member(press.owner);
      for (const id of press.dependsOn) b.task(id);
      requireFreeCopy(b, press.owner);
      const task = createTask(b, {
        owner: press.owner,
        title: press.title,
        source: "you",
        createdBy: userOf(as),
        brief: press.brief,
        doneWhen: press.doneWhen,
        note: null,
        dependsOn: press.dependsOn,
      });
      return pump(b, press.owner, { taskId: task.id, principal: as });
    }
    case "taskEdit": {
      const task = b.task(press.taskId);
      if (CREW_FINISHED_TASK_STATES.has(task.state)) {
        throw wrongState(`Piece ${task.number} is ${task.state}`);
      }
      // The person edits from the task they saw: one that moved since is theirs to look at again.
      // An edit that names no read (an older client, V1's press) writes as V1's did.
      if (
        seen !== undefined &&
        (seen.state !== shownStateOf(task) || seen.attempts !== attemptsOf(task))
      ) {
        throw wrongState(`Piece ${task.number} is ${task.state}`);
      }
      mixAsker(b, task, askerOf(as));
      editTask(b, task, press);
      if (press.dependsOn !== undefined && task.state === "queued") {
        pump(b, task.owner, { taskId: task.id, principal: as });
      }
      return;
    }
    case "discard":
      return discard(b, b.task(press.taskId));
    case "markFresh": {
      const task = b.task(press.taskId);
      if (task.state !== "queued" && task.state !== "proposed") {
        throw wrongState(`Piece ${task.number} has started`);
      }
      b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { fresh: true } });
      return;
    }
    case "taskAfresh":
      return startAfresh(b, b.task(press.taskId), as);
    case "taskRetry":
      return retryPiece(b, b.task(press.taskId), as);
    case "planAccept":
    case "planDiscard": {
      const tasks = press.taskIds.map((id) => b.task(id));
      const late = tasks.find((task) => task.state !== "proposed");
      if (late !== undefined) throw wrongState(`Piece ${late.number} is ${late.state}`);
      for (const task of tasks) {
        if (press._tag === "planAccept") step(b, task, { type: "accept" }, { acceptedAt: b.now });
        else step(b, task, { type: "discard" });
      }
      // A dropped plan that leaves the crew nothing to work on ends its run: nobody works, so a run
      // left on would say Planning and hold its Board task with nothing coming.
      const run = runOn(b.state);
      if (
        press._tag === "planDiscard" &&
        run !== undefined &&
        Object.values(b.state.tasks).every((task) => CREW_FINISHED_TASK_STATES.has(task.state))
      ) {
        stopRun(b, run.id, "plan-dropped");
      }
      return;
    }
    case "review": {
      const task = asSeen(b, press);
      if (task.state !== "review") throw wrongState(`Piece ${task.number} is ${task.state}`);
      reviewTask(b, task, press.verdict, press.note, null, askerOf(as));
      return;
    }
    case "land":
    case "landNow":
      return landPress(b, asSeen(b, press), as, press._tag);
    case "askResolve":
    case "askFix": {
      const task = b.task(press.taskId);
      const on = press._tag === "askResolve" ? "conflict" : "check-failed";
      if (task.state !== "rework" || task.wait?.on !== on) {
        throw wrongState(`Piece ${task.number} is ${task.state}`);
      }
      requireFreeCopy(b, task.owner);
      const member = b.member(task.owner);
      continueTask(
        b,
        task,
        as,
        on === "conflict"
          ? resolveCard(task, task.wait.paths)
          : fixCard(task, member.check ?? "the check", task.check?.output ?? ""),
        "rework",
      );
      return;
    }
    case "answer":
      return answer(b, press, as, shown, mate);
    case "showOnDev": {
      const member = b.member(press.handle);
      if (member.host === null) throw wrongState(`${member.displayName} has no copy of the code`);
      requestClaim(b, member, null);
      return grantClaim(b, member.host, as);
    }
    case "claimGrant":
      return grantClaim(b, press.host, as, press.requestId);
    case "claimDeny": {
      const claim = b.state.claims[press.host];
      if (
        claim?.state !== "requested" ||
        (press.requestId !== undefined && press.requestId !== claim.requestId)
      )
        throw wrongState(`that preview request on ${press.host} has ended`);
      return endRequest(b, press.host, "deny", "declined", as);
    }
    case "claimRelease":
      return releaseClaim(b, press.host, as, "press");
    case "startFresh": {
      const member = b.member(press.handle);
      if (member.active !== null) throw wrongState(`${member.displayName}'s turn is running`);
      if (isFree(b.state, member.handle)) rotateSession(b, member, "start-fresh", as);
      else {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { rotateWhenFree: { reason: "start-fresh", as } },
        });
      }
      return;
    }
    case "memoryEdit":
    case "memoryRemove":
    case "forgetMemory":
      b.member(press.handle);
      b.emit({ _tag: "MemoryChanged", handle: press.handle, op: press });
      return;
    case "copyDrop":
      return dropKeptCopy(b, press);
    case "removeCrew":
      return removeCrew(b, press.discardUnlanded === true, press.drops);
    case "removeCrewmate":
      return removeCrewmate(b, b.member(press.handle), press.discardUnlanded, press.copy);
    case "appRun":
    case "appStop": {
      const member = b.member(press.handle);
      // An app its crewmate runs itself is stopped as one the crew ran: no run command needed.
      if (
        member.kind !== "writer" ||
        (press._tag === "appRun" ? member.runCommand === null : member.crewPort === null)
      ) {
        throw wrongState(`${member.displayName} has no app to run`);
      }
      if (press._tag === "appRun" && member.runCommand !== null) {
        // A failure said of an earlier start is gone: what this start says comes with its answer.
        if (typeof member.appFailure === "string") {
          b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { appFailure: null } });
        }
        return runApp(b, member, member.runCommand);
      }
      stopApp(b, member);
      return;
    }
    case "thawHost": {
      // Only a host whose redeploy could not be read for long is thawed on the person's word.
      if (!b.state.attention.some((row) => row.id === `deploy-unreadable:${press.host}`)) {
        throw wrongState(`${press.host} is not waiting to be thawed.`);
      }
      recover(b, press.host);
      return;
    }
    case "rebuildCopy": {
      const member = b.member(press.handle);
      // A pool writer whose copy could not be acquired asks for it again.
      if (member.kind !== "writer" || (member.host === null && member.pool === null)) {
        throw wrongState(`${member.displayName} has no copy of the code`);
      }
      // Only a copy still failed, gone or waiting is made again: a second tab's press after the
      // first one's copy came up would set a working copy up once more under the crewmate's work.
      const lane = member.lane?.state;
      if (lane !== "failed" && lane !== "missing" && lane !== "waiting") {
        throw wrongState(`${member.displayName}'s copy is no longer failed`);
      }
      requireFreeCopy(b, member.handle);
      return setUpCopyAgain(b, member);
    }
    case "continueOn": {
      // Every crewmate the press moves, each to its own login: the one it names, and those its
      // login holds beside it (`alongside`), all in one press.
      const moves = [{ handle: press.handle, login: press.login }, ...(press.alongside ?? [])];
      const held = moves.map((move) => {
        const member = b.member(move.handle);
        const hold = loginHold(b.state, member.login);
        if (hold === null) {
          throw wrongState(`${member.displayName}'s agent is not at its usage limit`);
        }
        // Its own plan at the run's stop goes on only past the stop, which is the login's own say.
        if (hold.kind === "stop" && move.login === member.login) {
          throw wrongState(`${member.displayName}'s plan is at the crew's usage stop`);
        }
        return { member, login: move.login, row: limitHeld(b.state, member.handle) };
      });
      // Another login becomes the crewmate's own, saved and applied as *Runs on* is, so the crew,
      // its card and the crewmate's conversation all say the agent it now runs on.
      if (held.some(({ member, login }) => login !== member.login)) {
        if (home === undefined)
          throw new Rejected("invalid-definition", "the crew home is unreadable");
        saveHome(b, home, "fresh");
      }
      // A turn its plan refused goes again; a piece the stop interrupted goes on as owed
      // (`carryOn`), now that nothing holds its crewmate.
      for (const { member, row } of held) {
        if (row?.limit === undefined) continue;
        b.emit({ _tag: "AttentionCleared", id: row.id });
        // Their press is newer than the Stop that kept the turn from going by itself.
        const { stopped: _stopped, ...limit } = row.limit;
        continueLimited(b, member.handle, row.taskId, limit);
      }
      return;
    }
    case "passStop":
      return passStop(b, press.runId, press.login);
    case "operationContinue":
    case "operationDiscard": {
      const row = b.state.attention.find((entry) => entry.id === press.operationId);
      if (row === undefined) throw wrongState("that row is gone");
      // A kept copy goes only by its own Drop, which names what it holds.
      if (row.kept !== undefined) throw wrongState(`${row.text} Drop it by name`);
      // Only a read that answers takes it away: hidden, the copy would still be unread.
      if (press._tag === "operationContinue" && isCopyUnreadRow(row.id)) {
        if (!readCopyAgain(b, row.handle!)) throw wrongState(busyWords(row.handle!));
        return;
      }
      b.emit({ _tag: "AttentionCleared", id: row.id });
      // A failed delivery's row: *Try again* sends it once more; *Not now* only lets it go.
      if (isDeliveryRow(b.state, row.id)) {
        if (press._tag === "operationContinue" && row.redeliver !== undefined) {
          redeliver(b, row.redeliver, row.taskId);
        }
        return;
      }
      if (press._tag === "operationContinue") return continueOperation(b, row, as);
      if (press._tag === "operationDiscard" && row.taskId !== null) {
        const task = b.state.tasks[row.taskId];
        if (task !== undefined && !CREW_FINISHED_TASK_STATES.has(task.state)) {
          step(b, task, { type: "discard" });
        }
      }
      return;
    }
    case "useCrewCopy":
    case "orphanScan":
    case "adopt":
    case "deliverDraft":
    case "pieceDiff":
    case "landing":
      throw new Rejected("unavailable", `${press._tag} is served beside the crew, not by it`);
  }
};

/**
 * A person's words reach the lead: they answer the question it has with them, if any (its tool says
 * the answer arrives as a message), and its wakes count from here.
 */
const leadHears = (b: Builder, handle: string): void => {
  if (b.state.lead.questions[handle] !== undefined) {
    const { [handle]: _answered, ...questions } = b.state.lead.questions;
    b.emit({ _tag: "LeadUpdated", set: { questions } });
  }
  countLeadWakesAfresh(b);
};

/** Whose work is after `asker`'s words: theirs where it was nobody's or was made for them. */
const afterWords = (
  current: string | null,
  giver: string | null,
  asker: string | null,
): string | null =>
  current === asker || current === null || asker === recordedPersonId(giver ?? "") ? asker : null;

/** The words say whose work they join from then on: a crewmate's piece, or the run the lead leads. */
const wordsFor = (b: Builder, handle: string, by: Principal): void => {
  const asker = askerOf(by);
  const member = b.member(handle);
  if (member.kind !== "lead") {
    const open = openTaskOf(b.state, handle);
    const current = open?.askedBy ?? null;
    if (open === undefined) return;
    const next = afterWords(current, open.createdBy, asker);
    if (next !== current) {
      b.emit({ _tag: "TaskUpdated", taskId: open.id, set: { askedBy: next } });
    }
    return;
  }
  const run = runOn(b.state);
  if (run === undefined) {
    // Without a run the lead's turn alone says whose it is: another asker's words leave it nobody's.
    const { active } = member;
    if (active !== null && askerOf(active.principal) !== asker) {
      const principal = withAsker(active.principal, null);
      b.emit({ _tag: "CrewmateUpdated", handle, set: { active: { ...active, principal } } });
    }
    return;
  }
  const current = run.askedBy ?? null;
  if (asker === current) return;
  // Its running turn stays a mixture, so what it plans is nobody's until that turn is over.
  const working = member.active !== null;
  const next = working ? null : afterWords(current, run.startedBy, asker);
  if (next !== current) b.emit({ _tag: "RunUpdated", set: { askedBy: next } });
  if (current === null) return;
  // It directs the whole run, so another asker's words to it reach every piece of it.
  for (const task of tasksOfRun(b.state, run)) {
    if (!CREW_FINISHED_TASK_STATES.has(task.state)) mixAsker(b, task, null);
  }
};

/** A crewmate chat's send: it steers the running turn, goes to the lead, or works the open task. */
export const message = (
  b: Builder,
  handle: string,
  text: string,
  as: Principal,
  attachments: ReadonlyArray<ChatAttachment>,
  /** Where a builder's own piece opens its Draft once it lands: the Mate's main conversation. */
  mate?: ConversationId,
  /** The crew's card it is drawn as; none for the person's own words. */
  card: SentCard["card"] | null = null,
): void => {
  const member = b.member(handle);
  if (card === null) wordsFor(b, handle, as);
  const sent = { text, card };
  // A person's own words, not a crew's card or the Mate's.
  const persons = as.kind === "person" && card === null;
  if (member.kind === "lead" && persons) leadHears(b, handle);
  if (member.active !== null) {
    sendTurn(
      b,
      member,
      sent,
      as,
      "message",
      openTaskOf(b.state, handle)?.id ?? null,
      attachments,
      member.active.runId,
    );
    return;
  }
  if (member.kind === "lead") {
    b.emit({ _tag: "LeadUpdated", set: { spokenBy: userOf(as) } });
    if (persons) resumeRefused(b);
    sendTurn(b, member, sent, as, "lead-message", null, attachments);
    return;
  }
  const open = openTaskOf(b.state, handle);
  if (open !== undefined) {
    // Its copy is being written (a turn's save, a merge, a landing): the message waits for none.
    // A check only reads the copy, so a message goes on during it.
    if (open.state === "merging" || open.state === "landing" || copyWriting(b.state, handle)) {
      throw wrongState(busyWords(handle));
    }
    continueTask(b, open, as, sent, "message", attachments);
    return;
  }
  requireFreeCopy(b, handle);
  // Its piece could not start: the person's words, their Try again among them, are about that one
  // and go with it as it starts, never a piece of their own beside it.
  const unstarted = persons ? unstartedOf(b.state, handle) : undefined;
  const run = b.state.run;
  if (unstarted !== undefined && (run?.state !== "paused" || run.reason === "refused")) {
    keepSaid(b, handle, unstarted.id, {
      text,
      card: null,
      principal: as,
      purpose: "message",
      ...(attachments.length === 0 ? {} : { attachments }),
    });
    return retryPiece(b, unstarted, as);
  }
  const task = createTask(b, {
    owner: handle,
    title: implicitTaskTitle(text) || "Message",
    source: "message",
    createdBy: userOf(as),
    brief: text,
    doneWhen: "",
    note: null,
    dependsOn: [],
    // A builder's own piece with no run on: once it lands, the Mate opens its Draft.
    handTo: member.kind === "writer" && runOn(b.state) === undefined ? mate : undefined,
    attachments,
  });
  // A pool builder with no copy gets one first: its piece starts once the copy stands (`pump`).
  if (!isFree(b.state, handle) || !copyAtHand(b, member)) return;
  startTask(b, task, as, true);
};

/**
 * The Mate's own words on the pieces of the crewmates its lead asked them for, beside the lead: into a
 * running turn, or the piece goes on with them. They start no piece and move none a person stopped,
 * that is accepted or whose copy is being written. What the lead is told of it: who has them, and whom
 * they did not reach.
 */
const alsoReads = (
  b: Builder,
  { handles, text }: { readonly handles: ReadonlyArray<string>; readonly text: string },
  as: Principal,
  mate: ConversationId | undefined,
): string => {
  const reached: Array<string> = [];
  const missed: Array<string> = [];
  for (const member of handles.map((handle) => b.member(handle))) {
    const { handle } = member;
    const open = openTaskOf(b.state, handle);
    const takes =
      open !== undefined &&
      !personStopped(open) &&
      !(open.state === "checking" && accepted(open)) &&
      (member.active !== null ||
        !(open.state === "merging" || open.state === "landing" || copyWriting(b.state, handle)));
    if (!takes) {
      missed.push(`@${handle}`);
      continue;
    }
    mixAsker(b, open, askerOf(as));
    const sent = mateWordsCard(open, mate, text);
    const principal = dispatchPrincipal(b.state, open);
    if (member.active === null) continueTask(b, open, principal, sent, "message");
    else sendTurn(b, member, sent, principal, "message", open.id, [], member.active.runId);
    reached.push(`@${handle}`);
  }
  return [
    ...(reached.length === 0
      ? []
      : [`I told ${reached.join(" and ")} this too, on the piece each works on.`]),
    ...(missed.length === 0
      ? []
      : [
          `It did not reach ${missed.join(" and ")}, at no piece that takes words now: pass it on.`,
        ]),
  ].join(" ");
};

/** *Tell the crew*: to the lead, or one task per crewmate it mentions. */
const tell = (
  b: Builder,
  text: string,
  mentions: ReadonlyArray<{ readonly handle: string }>,
  as: Principal,
  /** The pictures the Mate's words go with; the person's own tell carries none. */
  shown: ReadonlyArray<ChatAttachment>,
): void => {
  const route = routeCrewMessage({
    place: "tell",
    roster: membersInOrder(b.state).map((member) => ({ handle: member.handle, kind: member.kind })),
    text,
    mentions,
  });
  switch (route.kind) {
    case "refused":
      throw route.reason === "unknown-mention"
        ? new Rejected(
            "unknown-crewmate",
            (route.handles ?? []).map((handle) => `@${handle}`).join(", "),
          )
        : new Rejected("no-mention");
    case "to-crewmate":
      return message(b, route.handle, text, as, shown);
    case "to-lead":
      return message(
        b,
        route.lead,
        route.addressed.length === 0
          ? text
          : `${text}\n\nAddressed: ${route.addressed.map((handle) => `@${handle}`).join(", ")}`,
        as,
        shown,
      );
    case "tasks": {
      for (const routed of route.tasks) requireFreeCopy(b, routed.handle);
      for (const routed of route.tasks) {
        const task = createTask(b, {
          owner: routed.handle,
          title: routed.title || "Message",
          source: "you",
          createdBy: userOf(as),
          brief: text,
          doneWhen: "",
          note: routed.note ?? null,
          dependsOn: [],
        });
        pump(b, routed.handle, { taskId: task.id, principal: as });
      }
      return;
    }
  }
};

/**
 * A piece its crewmate's agent refused waits for another agent or model (its row's Change model):
 * a save that moves its crewmate off the one that refused it is the person's answer, so the piece
 * goes again at once, as their Ask it to try again would, while its run is on (or it is no run's)
 * and its copy is free. One press, one outcome: no stale refusal is left to retry by hand.
 */
const retryRefused = (
  b: Builder,
  before: Readonly<Record<string, MemberRecord>>,
  as: Principal,
): void => {
  const run = runOn(b.state);
  for (const task of Object.values(b.state.tasks)) {
    const on = task.wait?.refusedOn;
    const was = before[task.owner];
    const now = b.state.members[task.owner];
    if (task.state !== "parked" || on === undefined || was === undefined || now === undefined)
      continue;
    const refusedThere = was.login === on.login && was.model === on.model;
    const moved = now.login !== on.login || now.model !== on.model;
    const live = task.runId === null || task.runId === run?.id;
    if (!refusedThere || !moved || !live || copyBusy(b.state, now.handle)) continue;
    if (step(b, task, { type: "retry" }, { wait: null, started: false }) === undefined) continue;
    pump(b, now.handle, { taskId: task.id, principal: as });
  }
  // One whose old login refused to start its piece starts it on the new one, and the run that
  // refusal paused goes on.
  const elsewhere = membersInOrder(b.state).filter(
    (member) => (before[member.handle]?.login ?? member.login) !== member.login,
  );
  if (elsewhere.length === 0) return;
  resumeRefused(b);
  for (const member of elsewhere) {
    const task = unstartedOf(b.state, member.handle);
    if (task === undefined) continue;
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { cantStart: null } });
    pump(b, member.handle);
  }
};

/** The crewmate's piece whose start its login refused: its next one, until that is answered. */
const unstartedOf = (state: CrewState, handle: string): TaskRecord | undefined =>
  tasksOf(state, handle).find((task) => task.state === "queued" && task.cantStart !== null);

/**
 * The piece a verdict or a Land is pressed on, refused unless it names the version its person saw
 * and the piece is still at it.
 */
const asSeen = (
  b: Builder,
  press: { readonly taskId: string; readonly version?: number | undefined },
): TaskRecord => {
  const task = b.task(press.taskId);
  if (press.version === undefined) {
    throw wrongState(
      `This page can't say which version of piece ${task.number} you looked at. Reload the page and look at the piece again`,
    );
  }
  const changed = changedSince(task, press.version);
  if (changed !== undefined) throw wrongState(changed);
  return task;
};

/**
 * Answers a crewmate's question as the person, or as the Mate it asked (`mate`: the conversation
 * that answers); the lead's own question when `taskId` is null.
 */
const answer = (
  b: Builder,
  { handle, taskId, replyKey, text }: Extract<CrewCommand, { _tag: "answer" }>,
  as: Principal,
  shown: ReadonlyArray<ChatAttachment>,
  mate?: ConversationId,
): void => {
  const member = b.member(handle);
  const task = taskId === null ? null : b.task(taskId);
  const current = task === null ? leadReplyKey(b.state, handle) : questionKey(task);
  // A tab opened before the key existed sends none, and its answer goes to the question that stands.
  if (replyKey !== undefined && replyKey !== current) {
    throw wrongState("This answers an earlier question. Clear the field to write a new answer.");
  }
  wordsFor(b, handle, as);
  if (task === null) {
    leadHears(b, handle);
    sendTurn(b, member, { text, card: null }, as, "lead-message", null);
    return;
  }
  if (task.owner !== handle || task.state !== "blocked") {
    throw wrongState(`Piece ${task.number} is ${task.state}`);
  }
  // The lead owns the run's plan: the person's decision reaches it with its next turn. The Mate's
  // answer decides nothing, and stands in the plan the lead reads.
  const question = task.report?.question;
  const decides = mate === undefined && member.kind !== "lead";
  if (runOn(b.state) !== undefined && decides && question != null) {
    const heard = { handle, number: task.number, question, answer: text };
    b.emit({ _tag: "LeadUpdated", set: { heard: [...b.state.lead.heard, heard] } });
  }
  // The piece keeps its last answered question, which its row says once it goes on.
  if (question != null) {
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: { answered: { question, answer: text, at: b.now } },
    });
  }
  continueTask(
    b,
    task,
    as,
    answerCard(task, mate === undefined ? "person" : { mate }, text),
    "answer",
    shown,
  );
};

/** *Continue* on an operation: its effect asked again from where it stood, or its turn sent again. */
/**
 * A delivery that failed for good, sent once more as it went, under a new effect. A hold's release
 * is not sent while the crew holds that conversation again: its own release lifts it.
 */
const redeliver = (
  b: Builder,
  payload: NonNullable<AttentionRecord["redeliver"]>,
  taskId: string | null,
): void => {
  if (payload.command._tag === "Hold" && b.state.holding === payload.conversationId) return;
  const member = payload.handle === null ? undefined : b.state.members[payload.handle];
  if (payload.command._tag === "Send" && member !== undefined) {
    const principal = turnPrincipal(b.state, member, payload.command.principal, taskId);
    b.effect(
      { ...payload, principal, command: { ...payload.command, principal } },
      payload.conversationId,
    );
    return;
  }
  b.effect(payload, payload.conversationId);
};

const continueOperation = (b: Builder, row: AttentionRecord, as: Principal): void => {
  const facts = row.operation;
  const task = row.taskId === null ? undefined : b.state.tasks[row.taskId];
  if (facts?.redo !== undefined && task !== undefined && task.state === "parked") {
    // Its check stopped before versions were kept: the merge before it gives the piece one.
    const unversioned = facts.kind === "check" && task.version === undefined;
    const resumed = step(
      b,
      task,
      { type: "operation-continue", to: unversioned ? "merging" : facts.resumeState },
      {
        wait: null,
        ...(facts.kind === "check" ? { check: { state: "running", output: "" } } : {}),
        ...(facts.kind === "checkpoint" ? { checkpointing: true } : {}),
      },
    );
    if (resumed === undefined) return;
    if (unversioned) return mergeIn(b, resumed);
    b.effect(facts.redo as CrewEffectPayload, task.owner, {
      handle: task.owner,
      taskId: task.id,
      attempt: task.counters.attempt,
    });
    return;
  }
  const member = row.handle === null ? undefined : b.state.members[row.handle];
  if (facts?.turn === undefined || member === undefined) return;
  // Sent again as it went: its card, or a person's own words.
  const sent = { text: facts.turn.text, card: facts.turn.card };
  const files = facts.turn.attachments;
  // What waits by now was written after it; what went along with it, before.
  const since = member.kept ?? [];
  keepAlong(b, member.handle, facts.turn);
  if (task !== undefined && isOpenTask(task.state)) {
    if (!takesTurn(task)) throw wrongState(`Piece ${task.number} is ${task.state}`);
    continueTask(b, task, facts.turn.principal ?? as, sent, "continue", files, since);
  } else if (task === undefined) {
    sendTurn(
      b,
      member,
      sent,
      facts.turn.principal,
      member.kind === "lead" ? "lead-message" : "message",
      null,
      files,
      undefined,
      since,
    );
  }
};

/** A task's owner, title, brief, Done when or dependencies changed: what the edit leaves out stays. */
export const editTask = (
  b: Builder,
  task: TaskRecord,
  edit: {
    readonly owner?: string | undefined;
    readonly title?: string | undefined;
    readonly brief?: string | undefined;
    readonly doneWhen?: string | undefined;
    readonly dependsOn?: ReadonlyArray<string> | undefined;
  },
): void => {
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: {
      // What kept it from starting was its last owner's.
      ...(edit.owner === undefined ? {} : { owner: edit.owner, cantStart: null }),
      ...(edit.title === undefined ? {} : { title: edit.title }),
      card: {
        ...task.card,
        ...(edit.brief === undefined ? {} : { brief: edit.brief }),
        ...(edit.doneWhen === undefined ? {} : { doneWhen: edit.doneWhen }),
      },
      ...(edit.dependsOn === undefined ? {} : { dependsOn: edit.dependsOn }),
    },
  });
};

/**
 * Discards a task; an open one's work is kept aside and its copy reset first. One its crewmate is
 * working on has that turn stopped and leaves once the turn has ended.
 */
export const discard = (b: Builder, task: TaskRecord): void => {
  if (CREW_FINISHED_TASK_STATES.has(task.state)) {
    throw wrongState(`Piece ${task.number} is ${task.state}`);
  }
  if (task.state === "proposed" || task.state === "queued" || task.state === "parked") {
    stepOrRefuse(b, task, { type: "discard" }, { cantStart: null });
    // Its first turn stops before its agent begins; one still on its way does as it is let in.
    const owner = b.state.members[task.owner];
    if (owner?.active?.taskId === task.id) interruptCrew(b, [owner]);
    return;
  }
  const member = b.member(task.owner);
  if (isWorking(b.state, member.handle)) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { leaving: true } });
    // Only its own turn: one the crewmate runs for something else ends by itself.
    if (member.active?.taskId === task.id) interruptCrew(b, [member], true);
    return;
  }
  requireFreeCopy(b, member.handle);
  // One try: a copy that could not be kept aside leaves the piece standing, with its reason said.
  if (task.leaving === true)
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { leaving: false } });
  if (member.kind !== "writer") {
    stepOrRefuse(b, task, { type: "discard" });
    return;
  }
  keepAside(b, member, task);
};

/**
 * A writer's attempt put aside: its copy's work kept under the attempt's ref and the copy back where
 * the attempt began. Its settle discards the task, or, for *Start afresh* (`afresh`: who pressed
 * it), queues it again.
 */
const keepAside = (
  b: Builder,
  member: MemberRecord,
  task: TaskRecord,
  afresh?: Principal,
  adopt = false,
): void => {
  b.effect(
    {
      kind: "crew.lane.keep",
      laneAssignments: tasksOf(b.state, member.handle).map(taskAssignment),
      handle: member.handle,
      taskId: task.id,
      attempt: task.counters.attempt,
      assignment: taskAssignment(task),
      run: task.runId,
      ...(adopt ? { adopt: true } : {}),
    },
    member.handle,
    { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
    afresh === undefined ? {} : { afresh },
  );
};

/**
 * *Try again*, the person's or the lead's (`crew_retry`): a stopped piece queues as its next
 * attempt, its work kept; one that could not start starts again, its failed copy set up again
 * first.
 */
export const retryPiece = (b: Builder, task: TaskRecord, as: Principal): void => {
  requireFreeCopy(b, task.owner);
  const owner = b.state.members[task.owner];
  // A piece that waits on a copy whose setup failed, or that waits for a free one: its copy is set
  // up or asked for again, and the piece starts once it stands (`pump`).
  if (task.state === "queued" && owner !== undefined && (copyFailed(owner) || copyWaits(owner))) {
    setUpCopyAgain(b, owner);
  } else if (task.state === "queued" && task.cantStart !== null) {
    resumeRefused(b);
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { cantStart: null } });
  } else if (task.state === "parked") {
    // Why it stopped stays with it until it starts: its first turn says it (`taskCard`).
    stepOrRefuse(b, task, { type: "retry" }, { started: false });
    if (owner !== undefined && copyFailed(owner)) setUpCopyAgain(b, owner);
  } else {
    throw wrongState(`Piece ${task.number} is ${task.state}`);
  }
  pump(b, task.owner, { taskId: task.id, principal: as });
};

/**
 * *Start afresh*: a started piece's attempt is put aside as a discard puts it, then the piece
 * queues again as its next attempt (`queueAfresh`), keeping its id, brief and dependencies. A
 * piece its copy's outside change stopped before its attempt began has its copy put aside too.
 */
export const startAfresh = (b: Builder, task: TaskRecord, as: Principal): void => {
  if (
    (!task.started && !changedOutside(task)) ||
    task.state === "proposed" ||
    CREW_FINISHED_TASK_STATES.has(task.state)
  ) {
    throw wrongState(`Piece ${task.number} is ${task.state}`);
  }
  const member = b.member(task.owner);
  if (isWorking(b.state, member.handle))
    throw wrongState(`${member.displayName}'s turn is running`);
  requireFreeCopy(b, member.handle);
  if (member.kind !== "writer") return queueAfresh(b, task, as);
  keepAside(b, member, task, as, changedOutside(task));
};

/** A piece stopped because its copy changed outside the crew: the person's press takes the copy. */
const changedOutside = (task: TaskRecord): boolean =>
  task.state === "parked" &&
  (task.wait?.reason === CHANGED_OUTSIDE_WORDS.copy ||
    task.wait?.reason === CHANGED_OUTSIDE_WORDS.rewritten);

/**
 * A piece queued again as its next attempt, as new as at its creation: nothing of the old attempt
 * stays on it (its report, the review and check that judged it, its waits), it starts in a fresh
 * conversation on a copy reset to your tree's head, and readers' verdicts on the old attempt no
 * longer count (`verdictOn`).
 */
export const queueAfresh = (b: Builder, task: TaskRecord, as: Principal): void => {
  const queued = step(
    b,
    task,
    { type: "afresh" },
    {
      started: false,
      fresh: true,
      wait: null,
      report: null,
      askedAt: null,
      review: null,
      check: null,
      cantStart: null,
      midway: null,
      pressedLand: null,
      nudgedAttempt: null,
      landRetriedAttempt: null,
      // Its copy starts anew: nothing of the version before is its work now.
      ...(task.version === undefined ? {} : { version: { ...task.version, tip: null } }),
    },
  );
  if (queued !== undefined) pump(b, queued.owner, { taskId: queued.id, principal: as });
};

/** `shown`: its copy as the question named it, its work let go. */
const takeOffCrew = (b: Builder, member: MemberRecord, shown: CrewCopyShown | undefined): void => {
  discardUnfinishedTasks(b, member.handle);
  if (member.kind === "writer") {
    // Its app goes with it: no crew's port is held by a crewmate that left.
    stopApp(b, member);
    removeLane(b, member, dropsUnlanded(shown), shown?.files);
  }
  deliver(
    b,
    member,
    { _tag: "Archive" },
    {
      purpose: "archive",
      taskId: null,
      principal: b.envelope.principal,
      text: null,
    },
  );
};

/** Whether `shown`, the copy a removal's question named, is the one `member` works on now. */
export const isCopyShown = (member: MemberRecord, shown: CrewCopyShown): boolean =>
  shown.handle === member.handle &&
  shown.conversationId === member.conversationId &&
  (shown.startedAt === undefined
    ? undefined
    : DateTime.toEpochMillis(DateTime.makeUnsafe(shown.startedAt))) === member.lane?.startedAt;

/** A page from before removals named the copy: nobody knows what its question showed. */
const pageOutOfDate = (whose: string): Rejected =>
  new Rejected(
    "unlanded-commits",
    `This page is out of date and didn't say whose work goes with ${whose}: reload it, then remove ${whose}`,
  );

/**
 * *Drop* on a copy kept as its crewmate left: it lets go what its row named and no more, so a file
 * the copy holds since keeps it, and its row names that one too.
 */
const dropKeptCopy = (
  b: Builder,
  press: Extract<CrewCommand, { readonly _tag: "copyDrop" }>,
): void => {
  const { handle } = press;
  if (copyBeingRemoved(b.state, handle)) throw wrongState("that copy is already being removed");
  const row = b.state.attention.find(
    ({ id, handle: of }) => id === press.row && of === handle && id === copyKeptRowId(handle),
  );
  if (row?.kept === undefined || b.state.members[handle] !== undefined) {
    throw wrongState("that copy is no longer kept");
  }
  if (DateTime.formatIso(DateTime.makeUnsafe(row.at)) !== press.at)
    throw wrongState("what that copy holds has changed since");
  const { displayName, host, leaseId, pool } = row.kept;
  b.effect(
    {
      kind: "crew.lane.remove",
      handle,
      discardUnlanded: true,
      letGo: press.files,
      ...(leaseId !== undefined && host !== null
        ? { host, lease: { id: leaseId } }
        : pool !== undefined
          ? { pool }
          : {}),
    },
    handle,
    { handle, host },
    { displayName },
  );
};

/** `drops`: the copies whose work the question named. */
const removeCrew = (
  b: Builder,
  discardUnlanded: boolean,
  drops: ReadonlyArray<CrewCopyShown> | undefined,
): void => {
  if (runFrom(b.state.run) !== "none") {
    throw wrongState("the crew is working on its own: stop it first");
  }
  // HQ holds the task as this Mate's: gone with the crew, nothing would ever start it.
  if (b.state.upNext?.press.from?.task !== undefined) {
    throw wrongState("the crew has a task up next: put it back on the Board first");
  }
  const members = membersInOrder(b.state);
  const letGo = (member: MemberRecord): CrewCopyShown | undefined =>
    discardUnlanded ? drops?.find((shown) => isCopyShown(member, shown)) : undefined;
  const unlanded: string[] = [];
  for (const member of members) {
    try {
      requireRemovable(b, member, letGo(member));
    } catch (error) {
      if (!(error instanceof Rejected) || error.reason !== "unlanded-commits") throw error;
      unlanded.push(
        `${error.detail}: ${isCopyUnread(b.state, member.handle) ? "" : "land it, or "}remove ${member.displayName} from the crew to decide about it`,
      );
    }
  }
  if (unlanded.length > 0 && discardUnlanded && drops === undefined)
    throw pageOutOfDate("the crew");
  if (unlanded.length > 0) throw new Rejected("unlanded-commits", unlanded.join(". "));
  for (const member of members) takeOffCrew(b, member, letGo(member));
  for (const [id, wake] of Object.entries(b.state.wakes)) {
    if (wake.word !== undefined) continue;
    b.emit({ _tag: "WakeCancelled", wakeId: WakeId.make(id), reason: "the crew was removed" });
  }
  b.emit({ _tag: "CrewRemoved" });
};

const removeCrewmate = (
  b: Builder,
  member: MemberRecord,
  discardUnlanded: boolean,
  shown: CrewCopyShown | undefined,
): void => {
  const letGo =
    discardUnlanded && shown !== undefined && isCopyShown(member, shown) ? shown : undefined;
  try {
    requireRemovable(b, member, letGo);
  } catch (error) {
    if (!discardUnlanded || shown !== undefined) throw error;
    if (!(error instanceof Rejected) || error.reason !== "unlanded-commits") throw error;
    throw pageOutOfDate(member.displayName);
  }
  takeOffCrew(b, member, letGo);
  const applied = b.state.applied!;
  const definition = {
    ...applied.definition,
    members: applied.definition.members.filter((spec) => spec.handle !== member.handle),
  };
  b.emit({
    _tag: "CrewApplied",
    definition,
    briefVersion: applied.briefVersion,
    members: membersInOrder(b.state).filter((other) => other.handle !== member.handle),
    removed: [member.handle],
    at: b.now,
  });
  stopRunOfNobody(b);
};
