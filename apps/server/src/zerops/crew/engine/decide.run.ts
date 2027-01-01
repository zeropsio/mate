/**
 * A crew run's life: start, pause, resume, stop and finish, its clock, its usage stop, and the lead's wakes and replies.
 *
 * @module crew/engine/decide.run
 */
import { formatCrewDuration } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  CREW_FINISHED_TASK_STATES,
  CREW_NO_CODE_TASK_STATES,
  ConversationId,
  EffectId,
  wakeId,
  WakeId,
  crewIdOfOwner,
  type ChatAttachment,
  type CrewAttention,
  type CrewCommand,
  type CrewCard,
  type CrewLandedPlace,
  type CrewRunDraft,
  type CrewRunDraftKey,
  type CrewRunEnd,
  type CrewRunFrom,
  type CrewRunOptions,
  type CrewRunReason,
  type CrewTaskHold,
  type Principal,
  type RunId,
} from "@t3tools/contracts";
import { askerOf } from "../../../engine/MateEngine.ts";
import type { HqTaskProgressState } from "@t3tools/shared/hqIntake";
import {
  crewLeadMateAsk,
  crewMateAsk,
  crewMateCopyBehind,
  crewRunDraftAsk,
  crewRunReport,
  crewStartHeldAsk,
  type CrewFoundReview,
  type CrewRunTook,
} from "../crewCards.ts";
import { laneDirectory } from "../crewLanes.ts";
import {
  decideDraft,
  draftTitle,
  handBackRefusalWords,
  heldWorkWords,
  isStartRefusal,
  mateCopyWords,
  placeRefusalWords,
  shipRefusalWords,
  startHeldWords,
  startRefusalAbout,
  startRefusalWords,
  type OpenDraft,
  type PlaceDraftAnswer,
  type TreeHandBackAnswer,
} from "../crewDraft.ts";
import { BUILT_STATES } from "../crewMachines.ts";
import { runMove, runPhase } from "./runPhase.ts";
import { CREW_PICTURES_MAX } from "@t3tools/shared/agentCards";
import { crewCountsAsPiece } from "@t3tools/shared/crewPieces";
import { MAIN_BRANCH } from "../../ZeropsRepositorySource.ts";
import {
  answerCard,
  finishCard,
  nothingPlannedCard,
  questionCard,
  reviewCard,
  longPieceCard,
  type PieceLeftovers,
  toldCard,
  standsStillCard,
  stoppedCard,
  type SentCard,
} from "./cards.ts";
import type {
  CrewAskInto,
  TaskProgressPayload,
  CrewEffectPayload,
  CrewEffectValues,
  CrewPieceHead,
  LandTree,
  MateChangesRead,
} from "./command.ts";
import { runWorkOf, tasksOfRun } from "./runWork.ts";
import {
  agentRefused,
  handsOver,
  isAtWork,
  isFree,
  isWorking,
  isTurnPurpose,
  landWaitsOnMate,
  crewWorkTitle,
  plannedFor,
  plannedTitle,
  leadOf,
  loginHold,
  limitHeld,
  mateAsksOf,
  COPY_EFFECTS,
  membersInOrder,
  openTaskOf,
  questionKey,
  wokenFor,
  runLands,
  runOn,
  earlyReviewKey,
  LONG_PIECE_MS,
  longPiece,
  longPieceKey,
  noVerdictKey,
  ofRunOn,
  reviewerElsewhere,
  reviewKey,
  reviewUnderWay,
  reviewedWorkOf,
  refusalsOf,
  verdictOn,
  runElapsedMs,
  runningRun,
  stopKey,
  tasksInOrder,
  nextRenewal,
  fullestUsage,
  leftoversOf,
  type PieceTime,
  type CrewState,
  type DeliveryRecord,
  type LeadWake,
  type MemberRecord,
  type PendingEffect,
  type RunRecord,
  type StartHeld,
  type LimitFacts,
  type StartingRun,
  type UsageWindow,
  type TaskRecord,
  landsAs,
  reviewsOf,
} from "./state.ts";
import {
  Rejected,
  requireApplied,
  wrongState,
  type Builder,
  userOf,
  countLeadWakesAfresh,
  crewAs,
  withAsker,
  leadAsker,
  mixAsker,
  dispatchPrincipal,
  step,
  stopApp,
} from "./decide.step.ts";
import {
  PLAN_AT_STOP,
  RUN_PAUSED,
  STOPPED_MIDWAY,
  deliver,
  sendTurn,
  continueTask,
  keepAlong,
  endOrders,
  keepSaid,
  saysWords,
  sentTurnOf,
  takesTurn,
  tellLanded,
} from "./decide.turns.ts";
import { midwayEnding } from "./decide.observed.ts";
import { unattended } from "./decide.land.ts";
import { retainedCopy, copiesForRun, copyFailed, setUpCopyAgain } from "./decide.copies.ts";

/**
 * The lead's wakes with no piece done and no word of a person's between them: more is a lead going
 * round in circles, never a long run.
 */
const LEAD_WAKES_MAX = 30;

/** The least time from the lead's last wake to one that brings it nothing new (`bringsNew`). */
export const LEAD_WAKE_SPACING_MS = 2 * 60_000;

/**
 * The running run's moment of all planned work landed, by its key, with the titles that landed:
 * each of its pieces landed or read, as its finish counts them (`decidePieceEnd`), none proposed
 * or still open, no question of the lead's waiting on the person, no hand-back under way and no
 * landing still on its way into the run's Draft. A later landing makes another moment. `undefined` while the run is in no
 * such moment.
 */
const INTO_DRAFT: ReadonlySet<string> = new Set(["crew.tree.handBack", "crew.draft.copy"]);

const allLanded = (
  state: CrewState,
):
  | { readonly key: string; readonly run: RunRecord; readonly landed: ReadonlyArray<string> }
  | undefined => {
  const run = runningRun(state);
  if (run === undefined || run.handBack != null) return undefined;
  if (Object.keys(state.lead.questions).length > 0) return undefined;
  if (Object.values(state.effects).some((effect) => INTO_DRAFT.has(effect.kind))) return undefined;
  const pieces = pieceTasks(state, run);
  if (pieces.length === 0) return undefined;
  if (pieces.some((piece) => piece.kind !== "landed" && piece.kind !== "read-only")) {
    return undefined;
  }
  return {
    key: `finish:${run.id}:${pieces.length}`,
    run,
    landed: pieces.flatMap((piece) => (piece.kind === "landed" ? [piece.task] : [])),
  };
};

/**
 * What was left for later on the run's pieces and its lead gets with the wake `key`, as all of them
 * are in: everything no other wake gave it. The first that gives any asks for one last piece
 * (`last`); what is left after that starts no further round.
 */
const leftAt = (
  state: CrewState,
  run: RunRecord,
  key: string,
): { readonly pieces: ReadonlyArray<PieceLeftovers>; readonly last: boolean } => {
  const given = run.leftGiven ?? {};
  return {
    last: Object.values(given).every((by) => by === key),
    pieces: runTasks(state, run).flatMap((task) => {
      const faults = leftoversOf(state, task);
      return faults.length === 0 || (given[task.id] ?? key) !== key
        ? []
        : [{ id: task.id, number: task.number, title: task.title, faults }];
    }),
  };
};

/** The timer of a lead's wake that waits for its spacing (`LEAD_WAKE_SPACING_MS`). */
const LEAD_WAKE = "lead-wake";

/** The wake of the next piece at work for long (`followLongPieces`). */
const PIECE_LONG = "piece-long";

/**
 * Something of the crew waits on its Mate, which moves it once the Mate does: a piece's question
 * about its copy went to the Mate (`mateAsksOf`), or a built piece's landing waits for the Mate's
 * own chat to end its turn (`landWaitsOnMate`).
 */
export const waitsOnMate = (state: CrewState): boolean =>
  mateAsksOf(state).length > 0 ||
  tasksInOrder(state).some(
    (task) =>
      task.state === "ready" &&
      state.heldLandings[task.id] !== undefined &&
      landWaitsOnMate(state, task),
  );

/**
 * The running run standing with nothing to move it on but its lead, by its key: every crewmate
 * free and no effect under way, and
 * - `plan`: no piece at all (none planned yet, or every one dropped) and no task of the crew's
 *   open. Each task the crew makes ends the moment, and nothing planned again is another.
 * - `still`: tasks of the crew's open, while no timer is armed that moves one (a wait left
 *   unattended, a claim's timeout, a redeploy's read; the lead's wake spacing aside, which only
 *   wakes the lead for what is due) and nothing waits on the Mate (`waitsOnMate`). Its key is when
 *   any of the crew's tasks was made or last stepped, or a crewmate other than the lead last ended
 *   a turn: anything that moved makes another moment, and the lead's own turn for it does not.
 * The caller adds whether anything waits on the person (`crewNeedsYou`), which no moment is in.
 * `undefined` while the run stands in no such moment.
 */
export const standing = (
  state: CrewState,
):
  | {
      readonly kind: "plan" | "still";
      readonly key: string;
      readonly open: ReadonlyArray<TaskRecord>;
    }
  | undefined => {
  const run = runningRun(state);
  if (run === undefined || run.handBack != null) return undefined;
  if (membersInOrder(state).some((member) => !isFree(state, member.handle))) return undefined;
  if (Object.values(state.effects).some((effect) => effect.kind !== "crew.taskProgress"))
    return undefined;
  const open = tasksInOrder(state).filter((task) => !CREW_FINISHED_TASK_STATES.has(task.state));
  if (open.length === 0) {
    return runTasks(state, run).length > 0
      ? undefined
      : { kind: "plan", key: `plan:${run.id}:${Object.keys(state.tasks).length}`, open };
  }
  if (
    Object.values(state.wakes).some(
      (wake) => wake.word === undefined && wake.kind !== LEAD_WAKE && wake.kind !== PIECE_LONG,
    )
  )
    return undefined;
  if (waitsOnMate(state)) return undefined;
  const moved = Math.max(
    run.startedAt,
    ...Object.values(state.tasks).map((task) => Math.max(task.createdAt, task.updatedAt)),
    ...membersInOrder(state).flatMap((member) =>
      member.kind === "lead" || member.lastEnd === null ? [] : [member.lastEnd.at],
    ),
  );
  return { kind: "still", key: `still:${run.id}:${moved}`, open };
};

/**
 * A running run its lead left standing (`standing`): the lead was woken for that moment and its
 * turn ended, or it may be woken no more; a run with pieces that stand still and no lead to wake
 * is left so at once. Nothing moves the run on but the person, who reads the lead's last words and
 * tells it how to go on, or ends the run. The person's *Needs you* shows it only while nothing else
 * of the crew waits on them (`crewNeedsYou`).
 */
export const leftStanding = (
  state: CrewState,
):
  | {
      readonly kind: "plan" | "still";
      readonly lead: MemberRecord | undefined;
      readonly at: number;
    }
  | undefined => {
  const lead = leadOf(state);
  const run = runningRun(state);
  const moment = standing(state);
  if (run === undefined || moment === undefined) return undefined;
  // Nobody plans a run without a lead: its pieces come from the person.
  if (lead === undefined && moment.kind === "plan") return undefined;
  if (lead !== undefined && !wokenFor(state, moment.key) && run.leadWakes < LEAD_WAKES_MAX) {
    return undefined;
  }
  return { kind: moment.kind, lead, at: lead?.lastEnd?.at ?? run.startedAt };
};

/**
 * A running run whose planned work all landed (`allLanded`), and whose lead was woken to finish it
 * and is free again without having finished it (its finish refused, the landed work having moved),
 * or may be woken no more. Nothing finishes the run but the person, who reads the lead's last words
 * and tells it how to go on, finishes it, or stops it with what landed kept and reported. The
 * person's *Needs you* shows it only while nothing else of the crew waits on them (`crewNeedsYou`).
 */
export const leftUnfinished = (
  state: CrewState,
): { readonly lead: MemberRecord; readonly at: number; readonly run: RunRecord } | undefined => {
  const lead = leadOf(state);
  const run = runningRun(state);
  const done = allLanded(state);
  if (lead === undefined || run === undefined || done === undefined) return undefined;
  if (!isFree(state, lead.handle)) return undefined;
  if (!wokenFor(state, done.key) && run.leadWakes < LEAD_WAKES_MAX) {
    return undefined;
  }
  return { lead, at: lead.lastEnd?.at ?? run.startedAt, run };
};

/**
 * A piece of the run on that stopped, which its lead takes first: a crewmate's, with no failed step
 * the person's *Continue* goes on from, and not refused by its agent on the model its crewmate still
 * runs (another model is the person's to give). A pause holds it for the lead as it holds the
 * crew: the lead is woken for it once the run goes on (`renewLeadWakes`).
 */
const leadTakesStop = (state: CrewState, task: TaskRecord): boolean =>
  task.state === "parked" &&
  ofRunOn(state, task) &&
  leadOf(state) !== undefined &&
  state.members[task.owner]?.kind !== "lead" &&
  !state.attention.some(
    (entry) => entry.taskId === task.id && entry.operation?.redo !== undefined,
  ) &&
  !agentRefused(state, task);

/**
 * What the lead of the run on has before the person: it is woken for `key`, or will be, however
 * long its other work takes, and its turn for it has not ended. The person is asked only once that
 * turn ended with nothing moved, or when the lead can be woken no more: its wakes spent, or its
 * login holding it (`loginHold`).
 */
const withLead = (state: CrewState, key: string): boolean => {
  const lead = leadOf(state);
  const run = runOn(state);
  if (lead === undefined || run == null) return false;
  if (state.lead.serving?.key === key) return true;
  return (
    !wokenFor(state, key) && run.leadWakes < LEAD_WAKES_MAX && loginHold(state, lead.login) === null
  );
};

/** A stopped piece its lead holds (`withLead`). */
export const stopWithLead = (state: CrewState, task: TaskRecord): boolean =>
  leadTakesStop(state, task) && withLead(state, stopKey(task));

/** A finished piece of the run on that its lead has yet to judge (`withLead`). */
export const reviewWithLead = (state: CrewState, task: TaskRecord): boolean =>
  task.state === "review" && ofRunOn(state, task) && withLead(state, reviewKey(task));

/**
 * What the lead sees with a wake: the pictures a piece's report shows, and with a review those its
 * readers found. A wake for anything else carries none.
 */
const picturesOfWake = (state: CrewState, wake: LeadWake): ReadonlyArray<ChatAttachment> => {
  const task = wake.taskId === null ? undefined : state.tasks[wake.taskId];
  if (task === undefined || (wake.kind !== "review" && wake.kind !== "question")) return [];
  const readers = wake.kind === "review" ? reviewsOf(state, task) : [];
  return [
    ...(task.report?.pictures ?? []),
    ...readers
      .filter((reader) => verdictOn(reader, task) !== undefined)
      .flatMap((reader) => reader.report?.pictures ?? []),
  ].slice(0, CREW_PICTURES_MAX);
};

interface DueWake {
  readonly wake: LeadWake;
  readonly card: SentCard;
}

/** What the lead is to be woken for, in the order it takes it. */
function* dueWakes(state: CrewState, waitsOnPerson: boolean, now: number): Generator<DueWake> {
  const room = {
    used: fullestUsage(state)?.percent ?? null,
    stop: runningRun(state)?.options.stopAtUsagePercent ?? null,
  };
  for (const task of tasksInOrder(state)) {
    if (leadTakesStop(state, task) && !wokenFor(state, stopKey(task))) {
      yield {
        wake: { key: stopKey(task), kind: "stopped", taskId: task.id },
        card: stoppedCard(task),
      };
      continue;
    }
    if (
      task.state === "review" &&
      !wokenFor(state, reviewKey(task)) &&
      !reviewUnderWay(state, task) &&
      // A lead that wrote to the builder instead of a verdict hears of it again once that turn ends.
      (!wokenFor(state, noVerdictKey(task)) || !isWorking(state, task.owner))
    ) {
      yield {
        wake: { key: reviewKey(task), kind: "review", taskId: task.id },
        card: reviewCard(state, task, room),
      };
      continue;
    }
    if (
      task.state === "review" &&
      !wokenFor(state, earlyReviewKey(task)) &&
      reviewerElsewhere(state, task) !== undefined
    ) {
      yield {
        wake: { key: earlyReviewKey(task), kind: "review", taskId: task.id },
        card: reviewCard(state, task, room),
      };
      continue;
    }
    const question = task.report?.question;
    const key = questionKey(task);
    if (
      task.state === "blocked" &&
      state.members[task.owner]?.kind !== "lead" &&
      question != null &&
      // Asked of the Mate: neither the lead nor the person answers it.
      task.report?.needs !== "mate" &&
      !wokenFor(state, key) &&
      state.lead.escalated[key] === undefined
    ) {
      yield {
        wake: { key, kind: "question", taskId: task.id },
        card: questionCard(task, question),
      };
      continue;
    }
  }
  for (const task of tasksInOrder(state)) {
    if (task.tells === undefined || task.tells.unheard.length === 0 || !ofRunOn(state, task)) {
      continue;
    }
    const key = toldKey(task.id, task.tells.count);
    if (wokenFor(state, key)) continue;
    yield {
      wake: { key, kind: "told", taskId: task.id },
      card: toldCard(task, task.tells.unheard),
    };
  }
  for (const task of tasksInOrder(state)) {
    const long = longPiece(state, task, now);
    if (long === undefined || long.spans === 0) continue;
    const key = longPieceKey(task, long.spans);
    if (wokenFor(state, key)) continue;
    yield {
      wake: { key, kind: "long", taskId: task.id },
      card: longPieceCard(task, (long.spans * LONG_PIECE_MS) / 3_600_000),
    };
  }
  const done = allLanded(state);
  if (done !== undefined) {
    if (wokenFor(state, done.key)) return;
    yield {
      wake: { key: done.key, kind: "finish", taskId: null },
      card: finishCard(done.landed, room, leftAt(state, done.run, done.key)),
    };
    return;
  }
  const idle = waitsOnPerson ? undefined : standing(state);
  if (idle === undefined || wokenFor(state, idle.key)) return;
  yield {
    wake: { key: idle.key, kind: idle.kind, taskId: null },
    card: idle.kind === "plan" ? nothingPlannedCard() : standsStillCard(state, idle.open),
  };
}

/**
 * A wake that somebody's work caused and the lead has not been woken for: each comes once, so
 * waiting guards nothing. A key it was already woken for, and a run that stands (`standing`), can
 * repeat with nothing done between.
 */
const bringsNew = (state: CrewState, { wake }: DueWake): boolean =>
  wake.kind !== "plan" && wake.kind !== "still" && state.lead.woken[wake.key] === undefined;

/** Whose words of the run on `pieces` are: its asker's, or nobody's once one of them is not theirs. */
const askerOver = (run: RunRecord, pieces: ReadonlyArray<TaskRecord>): string | null =>
  run.askedBy != null && pieces.every((piece) => piece.askedBy === run.askedBy)
    ? run.askedBy
    : null;

/**
 * Wakes a free lead for the next review, question or stopped piece, or once per moment its run's
 * planned work all landed (`allLanded`), or once per moment it stands with nothing planned or
 * with pieces nothing moves while nothing waits on the person (`standing`), in a running run, at
 * most 30 times in a row (`countLeadWakesAfresh`). What is new to the lead goes at once and
 * first (`bringsNew`); any other wake waits until `LEAD_WAKE_SPACING_MS` after the last one. A
 * person's Start or Resume wakes it at once.
 */
export const wakeLead = (b: Builder, waitsOnPerson: boolean): void => {
  const lead = leadOf(b.state);
  const run = runningRun(b.state);
  if (lead === undefined || run === undefined || !isFree(b.state, lead.handle)) return;
  if (run.leadWakes >= LEAD_WAKES_MAX) return;
  // Its login holds it: no wake goes into that limit, nor replaces a turn it holds.
  if (loginHold(b.state, lead.login) !== null) return;
  const due = [...dueWakes(b.state, waitsOnPerson, b.now)];
  const fresh = due.find((wake) => bringsNew(b.state, wake));
  const next = fresh ?? due[0];
  if (next === undefined) return;
  const last = b.state.lead.lastWakeAt;
  if (fresh === undefined && last !== null && b.now < last + LEAD_WAKE_SPACING_MS) {
    b.arm(LEAD_WAKE, run.id, last + LEAD_WAKE_SPACING_MS, crewAs(run));
    return;
  }
  b.emit({
    _tag: "LeadUpdated",
    set: {
      woken: { ...b.state.lead.woken, [next.wake.key]: true },
      serving: next.wake,
      lastWakeAt: b.now,
    },
  });
  const left = next.wake.kind === "finish" ? leftAt(b.state, run, next.wake.key).pieces : [];
  b.emit({
    _tag: "RunUpdated",
    set: {
      leadWakes: run.leadWakes + 1,
      ...(left.length === 0
        ? {}
        : {
            leftGiven: {
              ...run.leftGiven,
              ...Object.fromEntries(left.map(({ id }) => [id, next.wake.key])),
            },
          }),
    },
  });
  const about = b.state.tasks[next.wake.taskId ?? ""];
  const as = withAsker(crewAs(run), askerOver(run, about === undefined ? [] : [about]));
  sendTurn(
    b,
    lead,
    next.card,
    as,
    "lead-wake",
    next.wake.taskId,
    picturesOfWake(b.state, next.wake),
  );
};

/**
 * The wakes a run takes up again when it starts, resumes or goes on after a restart: each review,
 * what a crewmate told the lead that it hasn't read, each question the lead has not passed on to the person, each piece still stopped, the moment its planned work all landed
 * and the moment it stands (`standing`), that the lead was woken for and no running turn of the
 * lead's serves — a pause, a stop or a restart cut that turn off, or it ended without an answer,
 * a plan or a finish.
 */
const leadWakesToRenew = (state: CrewState): ReadonlyArray<string> => {
  const lead = leadOf(state);
  if (lead === undefined) return [];
  const serving = isWorking(state, lead.handle) ? state.lead.serving?.key : undefined;
  return [
    ...tasksInOrder(state).map((task) =>
      task.state === "review"
        ? reviewKey(task)
        : task.state === "blocked"
          ? questionKey(task)
          : task.state === "parked"
            ? stopKey(task)
            : undefined,
    ),
    ...tasksInOrder(state).map((task) =>
      task.tells === undefined || task.tells.unheard.length === 0
        ? undefined
        : toldKey(task.id, task.tells.count),
    ),
    allLanded(state)?.key,
    standing(state)?.key,
  ].flatMap((key) =>
    key !== undefined &&
    wokenFor(state, key) &&
    state.lead.escalated[key] === undefined &&
    key !== serving
      ? [key]
      : [],
  );
};

export const renewLeadWakes = (b: Builder): void => {
  const renew = leadWakesToRenew(b.state);
  if (renew.length === 0) return;
  const woken = { ...b.state.lead.woken };
  for (const key of renew) woken[key] = "again";
  b.emit({ _tag: "LeadUpdated", set: { woken } });
};

/** A lead whose turn on a review ended with no verdict is asked for it once more, before the person is. */
const askVerdictAgain = (b: Builder, wake: LeadWake): void => {
  const task = wake.taskId === null ? undefined : b.state.tasks[wake.taskId];
  if (task?.state !== "review" || reviewKey(task) !== wake.key) return;
  if (wokenFor(b.state, noVerdictKey(task))) return;
  b.emit({
    _tag: "LeadUpdated",
    set: { woken: { ...b.state.lead.woken, [wake.key]: "again", [noVerdictKey(task)]: true } },
  });
};

const toldKey = (taskId: string, count: number): string => `told:${taskId}:${count}`;

/** The lead read what a crewmate told it, up to its wake; what was told since is still unheard. */
const heardTold = (b: Builder, wake: LeadWake): void => {
  const task = wake.taskId === null ? undefined : b.state.tasks[wake.taskId];
  if (task?.tells === undefined) return;
  const { count, unheard } = task.tells;
  const newer = count - Number(wake.key.slice(wake.key.lastIndexOf(":") + 1));
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: { tells: { count, unheard: newer === 0 ? [] : unheard.slice(-newer) } },
  });
};

/** The lead's turn ended: a question it was woken for gets the lead's reply as its answer. */
export const settleLead = (
  b: Builder,
  lead: MemberRecord,
  runId: RunId,
  completed: boolean,
): void => {
  const wake = b.state.lead.serving;
  if (wake === null) return;
  b.emit({ _tag: "LeadUpdated", set: { serving: null } });
  if (!completed) {
    b.emit({ _tag: "LeadUpdated", set: { woken: { ...b.state.lead.woken, [wake.key]: "again" } } });
    return;
  }
  if (wake.kind === "review") return askVerdictAgain(b, wake);
  if (wake.kind === "told") return heardTold(b, wake);
  if (wake.kind !== "question" || b.state.lead.escalated[wake.key] !== undefined) return;
  const note = lead.lastNote;
  const task = b.state.tasks[wake.taskId];
  if (note === null || note.runId !== runId || note.text.trim() === "") return;
  // The lead passed it to the Mate: the Mate's answer is the one that lets it go on.
  if (task === undefined || task.state !== "blocked" || task.report?.needs === "mate") return;
  mixAsker(b, task, b.state.run?.askedBy ?? null);
  continueTask(
    b,
    task,
    dispatchPrincipal(b.state, task),
    answerCard(task, { lead: lead.handle }, note.text),
    "answer",
  );
};

const stopTurn = (b: Builder, member: MemberRecord, runId: RunId, dropped = false): void => {
  deliver(
    b,
    member,
    { _tag: "Stop", runId, ...(dropped ? { dropped: true as const } : {}) },
    { purpose: "stop", taskId: null, principal: b.envelope.principal, text: null },
  );
};

/** Stops the running turns of `members`; `dropped`: with their work. */
export const interruptCrew = (
  b: Builder,
  members: ReadonlyArray<MemberRecord>,
  dropped = false,
): void => {
  for (const member of members) {
    if (member.active !== null) stopTurn(b, member, member.active.runId, dropped);
  }
};

const stopQueuedOrders = (b: Builder): void => {
  for (const [id, delivery] of Object.entries(b.state.deliveries)) {
    const { handle, runId } = delivery;
    if (handle === null) continue;
    const member = b.state.members[handle];
    if (member === undefined || member.active?.runId === runId) continue;
    const turn = sentTurnOf(delivery, delivery.purpose);
    if (turn !== null && !saysWords(turn)) {
      if (runId !== null) {
        stopTurn(b, member, runId);
        continue;
      }
      keepSaid(b, handle, delivery.taskId, turn, true);
      b.emit({
        _tag: "DeliveryRecorded",
        effectId: EffectId.make(id),
        delivery: { ...delivery, text: null, along: [] },
      });
    }
  }
};

/** Stop leaves a pending turn with no words to repeat until its run ID arrives. */
export const stoppedOrder = (delivery: DeliveryRecord): boolean =>
  delivery.text === null && isTurnPurpose(delivery.purpose);

export const linkTurn = (b: Builder, effectId: EffectId, runId: RunId): void => {
  const delivery = b.state.deliveries[effectId];
  if (delivery === undefined || delivery.runId !== null) return;
  b.emit({ _tag: "DeliveryLinked", effectId, runId });
  if (stoppedOrder(delivery) && delivery.handle !== null) {
    const member = b.state.members[delivery.handle];
    if (member !== undefined) stopTurn(b, member, runId);
  }
};

/**
 * Stops the running turns of `members`: each piece a stop interrupts is owed a carry-on told `why`,
 * which goes once the run runs and its crewmate is free and held by nothing (`advanceMember`).
 */
const stopTurns = (b: Builder, members: ReadonlyArray<MemberRecord>, why: string): void => {
  for (const member of members) {
    const taskId = member.active?.taskId ?? null;
    if (taskId !== null && b.state.tasks[taskId]?.state === "working") {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { carryOn: { why, as: null } },
      });
    }
  }
  interruptCrew(b, members);
};

export const pauseRun = (b: Builder, reason: CrewRunReason, detail: string | null): void => {
  b.move({ type: "pause", reason, detail });
  // Each task its pause interrupts goes on when the run does.
  stopTurns(b, membersInOrder(b.state), RUN_PAUSED);
};

const atStop = (state: CrewState, login: string): boolean =>
  loginHold(state, login)?.kind === "stop";

/**
 * A login's gauge moved: the reading stands. A login whose reading has just reached the running
 * run's usage stop holds the crewmates on it (`loginHold`): their running turns stop, as a pause
 * stops them, and the pieces they interrupt go on once it lifts; every other crewmate works on.
 */
export const usageRead = (b: Builder, login: string, windows: ReadonlyArray<UsageWindow>): void => {
  const was = atStop(b.state, login);
  if (JSON.stringify(b.state.usage[login]?.windows ?? []) !== JSON.stringify(windows)) {
    b.emit({ _tag: "PlanUsageRead", login, windows, at: b.now });
  }
  // A paused run runs only the person's own turns, which its stop leaves be.
  if (was || !atStop(b.state, login) || runningRun(b.state) === undefined) return;
  const held = membersInOrder(b.state).filter((member) => member.login === login);
  stopTurns(b, held, PLAN_AT_STOP);
};

/**
 * A login's hold is woken when the next of its renewals is due (`nextRenewal`), and let be while it
 * holds nobody.
 */
export const followRenewals = (b: Builder): void => {
  const logins = new Set(membersInOrder(b.state).map((member) => member.login));
  for (const login of logins) {
    const due = nextRenewal(b.state, login, b.now);
    if (due === null) b.cancel(USAGE_RENEWS, login, "not-held");
    else b.arm(USAGE_RENEWS, login, due, { kind: "engine" });
  }
};

/** The run's next piece to be at work for another `LONG_PIECE_MS` wakes the crew, and so its lead. */
export const followLongPieces = (b: Builder): void => {
  const run = b.state.run;
  if (run === null) return;
  const due =
    runningRun(b.state) === undefined || leadOf(b.state) === undefined
      ? []
      : tasksInOrder(b.state).flatMap((task) => longPiece(b.state, task, b.now)?.next ?? []);
  if (due.length === 0) b.cancel(PIECE_LONG, run.id, "none-at-work");
  else b.arm(PIECE_LONG, run.id, Math.min(...due), { kind: "engine" });
};

/** The wake of a held login's next renewal (`followRenewals`). */
export const USAGE_RENEWS = "usage-renews";

/**
 * Takes each renewal that came with nothing to take it (`usageRenewed`): the Mate was away as it
 * came, and what the crew hears first after that is not always its wake. A refusal or a reading
 * from after the time it names is no such renewal, and waits for a new one.
 */
export const takeRenewals = (b: Builder): void => {
  const renewed = (since: number, resetsAt: number | null) =>
    resetsAt !== null && since < resetsAt && resetsAt <= b.now;
  for (const login of new Set(membersInOrder(b.state).map((member) => member.login))) {
    const reading = b.state.usage[login];
    const due =
      reading?.windows.some((window) => renewed(reading.at, window.resetsAt)) === true ||
      b.state.attention.some(
        (row) => row.limit?.login === login && renewed(row.at, row.limit.resetsAt),
      );
    if (due) usageRenewed(b, login);
  }
};

/**
 * A held login's renewal is due: the plan's windows that renewed leave its reading, and the turns
 * its plan refused whose limit has lifted go again, their rows gone. What the hold kept goes on
 * once nothing holds the login any more (`advanceMember`).
 */
export const usageRenewed = (b: Builder, login: string): void => {
  const reading = b.state.usage[login];
  if (reading !== undefined) {
    const open = reading.windows.filter(
      (window) => window.resetsAt === null || window.resetsAt > b.now,
    );
    if (open.length !== reading.windows.length) {
      b.emit({ _tag: "PlanUsageRead", login, windows: open, at: reading.at });
    }
  }
  for (const row of b.state.attention) {
    const limit = row.limit;
    if (limit?.login !== login || limit.resetsAt === null || limit.resetsAt > b.now) continue;
    b.emit({ _tag: "AttentionCleared", id: row.id });
    if (row.handle !== null) continueLimited(b, row.handle, row.taskId, limit);
  }
};

/**
 * A turn on `login`, begun at `since`, ran to its end: the plan gives again, whatever it said when it
 * refused. The turns it refused before go again, their rows gone.
 */
export const planGave = (b: Builder, login: string, since: number): void => {
  for (const row of b.state.attention) {
    if (row.limit?.login !== login || row.at >= since) continue;
    b.emit({ _tag: "AttentionCleared", id: row.id });
    if (row.handle !== null) continueLimited(b, row.handle, row.taskId, row.limit);
  }
};

/**
 * A run that starts or resumes tries a plan again that refused a turn and is not known to renew
 * later: with no renewal said its row would hold the crew for good, and one that still refuses says
 * so anew. A piece goes on with the run's others, with what was said to its crewmate; any other
 * turn goes again as after a renewal (`continueLimited`).
 */
const tryPlansAgain = (b: Builder): void => {
  for (const row of b.state.attention) {
    const limit = row.limit;
    if (limit === undefined || (limit.resetsAt !== null && limit.resetsAt > b.now)) continue;
    b.emit({ _tag: "AttentionCleared", id: row.id });
    if (row.handle === null) continue;
    const task = row.taskId === null ? undefined : b.state.tasks[row.taskId];
    if (task?.state !== "working" || task.owner !== row.handle) {
      continueLimited(b, row.handle, row.taskId, limit);
    } else if (limit.turn !== null) {
      keepSaid(b, row.handle, task.id, limit.turn, limit.stopped);
    }
  }
};

/**
 * The turn a usage limit refused, sent again as it went: its open task goes on, or the lead's or a
 * crewmate's own turn goes again. A turn not the crew's to repeat leaves the crewmate free, and the
 * crew advances it as any free crewmate. A turn of a run the person stopped, and one the lead was
 * woken with, which it is woken for again (`wakeLead`), is not sent, nor is one of a piece that asks
 * something meanwhile, which waits for the answer, nor one of a piece that takes no turn now
 * (`takesTurn`): what it said is kept (`keepSaid`).
 */
export const continueLimited = (
  b: Builder,
  handle: string,
  taskId: string | null,
  limit: LimitFacts,
): void => {
  const turn = limit.turn;
  if (turn === null) return;
  const task = taskId === null ? undefined : b.state.tasks[taskId];
  const waits = task !== undefined && (task.state === "blocked" || !takesTurn(task));
  const alreadyBuilt =
    turn.card?.kind === "task" && task !== undefined && BUILT_STATES.has(task.state);
  if (limit.stopped === true || turn.purpose === "lead-wake" || waits || alreadyBuilt) {
    return keepSaid(b, handle, taskId, turn, limit.stopped);
  }
  keepAlong(b, handle, turn);
  const sent = { text: turn.text, card: turn.card };
  if (task !== undefined) {
    const purpose = saysWords(turn) ? turn.purpose : "continue";
    continueTask(b, task, turn.principal, sent, purpose, turn.attachments);
  } else {
    sendTurn(b, b.member(handle), sent, turn.principal, turn.purpose, null, turn.attachments);
  }
};

/**
 * A stopped run's turns the plan refused, or refuses as they stop, go again only when the person
 * continues them (`continueOn`). A piece such a turn was for stands stopped as its run's others do.
 */
const leaveRefused = (b: Builder): void => {
  for (const member of membersInOrder(b.state)) {
    if (member.active !== null) {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { active: { ...member.active, stopped: true } },
      });
    }
    endOrders(b, member.handle);
    leaveRow(b, member);
  }
};

const leaveRow = (b: Builder, member: MemberRecord): void => {
  const row = limitHeld(b.state, member.handle);
  if (row?.limit === undefined) return;
  b.emit({ _tag: "AttentionRaised", row: { ...row, limit: { ...row.limit, stopped: true } } });
  const task = openTaskOf(b.state, member.handle);
  if (task?.state !== "working" || task.midway !== null || task.checkpointing) return;
  if (isWorking(b.state, member.handle)) return;
  const { ending, detail } = midwayEnding(b.state, { kind: "stopped" }, member.login);
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: { midway: { since: b.now, why: detail, ending } },
  });
  unattended(b, b.task(task.id));
};

/**
 * A stopped run's refused orders whose rows no Stop marked, as before rows said so: a goal, or the
 * crew's own turn for the run or a piece of it. What a person wrote after the Stop goes again.
 */
export const leaveOldRefused = (b: Builder): void => {
  const run = b.state.run;
  if (run?.state !== "stopped") return;
  for (const member of membersInOrder(b.state)) {
    const row = limitHeld(b.state, member.handle);
    const turn = row?.limit?.turn;
    if (row === undefined || turn == null || row.limit?.stopped !== undefined) continue;
    const task = row.taskId === null ? undefined : b.state.tasks[row.taskId];
    const ofRun = task === undefined || task.runId === run.id;
    const crews = !saysWords(turn) && turn.principal.kind === "crew" && ofRun;
    if (turn.card?.kind === "goal" || crews) leaveRow(b, member);
  }
};

/**
 * Lets `login`'s crewmates go past the run's usage stop for the rest of the run, up to the plan's
 * own limit (*Keep going* on its row); every other login keeps the stop.
 */
export const passStop = (b: Builder, runId: string, login: string): void => {
  const run = requireRun(b, runId);
  if (!atStop(b.state, login)) throw wrongState("that plan is not at the crew's usage stop");
  b.emit({ _tag: "RunUpdated", set: { pastStop: [...(run.pastStop ?? []), login] } });
};

/**
 * A run that ends, stopped or finished, leaves no crewmate owed a carry-on: nothing goes on by
 * itself, and the next run's start takes up the tasks it left mid-way (`takeUpWaiting`).
 */
const endCarryOns = (b: Builder): void => {
  for (const member of membersInOrder(b.state)) {
    if (member.carryOn !== null) {
      b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { carryOn: null } });
    }
  }
};

/** The run's clock counts while the run runs and a crew turn runs; idle time is not its time. */
export const followClock = (b: Builder): void => {
  const run = runningRun(b.state);
  if (run === undefined) return;
  const counts = membersInOrder(b.state).some((member) => isWorking(b.state, member.handle));
  if (counts && run.since === null) {
    b.emit({ _tag: "RunUpdated", set: { since: b.now } });
  } else if (!counts && run.since !== null) {
    b.emit({ _tag: "RunUpdated", set: { keptMs: runElapsedMs(run, b.now), since: null } });
  }
};

/**
 * What a run takes up when it starts or resumes: the plans that refused a turn, tasks stopped
 * mid-way, and the lead's wakes.
 */
const takeUpWaiting = (b: Builder): void => {
  tryPlansAgain(b);
  for (const member of membersInOrder(b.state)) {
    const open = openTaskOf(b.state, member.handle);
    if (open?.state !== "working" || isWorking(b.state, member.handle) || member.carryOn !== null) {
      continue;
    }
    // Its refused turn goes again itself once its plan renews.
    const limit = limitHeld(b.state, member.handle)?.limit;
    if (limit !== undefined && limit.turn !== null && limit.stopped !== true) continue;
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { carryOn: { why: STOPPED_MIDWAY, as: null } },
    });
  }
  b.emit({ _tag: "LeadUpdated", set: { lastWakeAt: null } });
  countLeadWakesAfresh(b);
  renewLeadWakes(b);
};

const lanesReady = (state: CrewState): boolean =>
  membersInOrder(state).every(
    (member) =>
      member.lane === null ||
      (member.lane.state !== "creating" && member.lane.state !== "setting-up"),
  );

export const startRun = (
  b: Builder,
  options: CrewRunOptions,
  source: {
    readonly ask: string | undefined;
    readonly from: CrewRunFrom | undefined;
    readonly draft: CrewRunDraftKey | undefined;
    readonly whileSettingUp?: true;
    readonly goal?: NonNullable<StartingRun["goal"]>;
    /** Who the run acts as where it is not who sent this input: an up-next start's giver. */
    readonly as?: Principal;
  },
): void => {
  const { ask, from, whileSettingUp } = source;
  const { definition } = requireApplied(b);
  if (b.state.starting !== null)
    throw wrongState("the crew is getting its Draft's code", "at-work");
  if (nobodyTakesPieces(b.state)) throw new Rejected("invalid-definition", NOBODY_TAKES_PIECES);
  const active = runOn(b.state);
  if (active !== undefined) throw wrongState(`the run is ${active.state}`, "at-work");
  if (whileSettingUp !== true && !lanesReady(b.state))
    throw wrongState("the crewmates' copies are still being made", "copies");
  const decided = decideDraft("start", { draft: source.draft, changes: changesRead(b) });
  if (isStartRefusal(decided))
    throw wrongState(startRefusalWords(decided), startRefusalAbout(decided));
  const lands = decided.kind === "no-draft" ? landsOf(b) : [];
  clearDraftRows(b);
  const title = plannedTitle(plannedFor(b.state, { ...source, ask, from }));
  const as = source.as ?? b.envelope.principal;
  const run: RunRecord = {
    id: runIdOf(b.envelope.commandId),
    ...(title === undefined ? {} : { title }),
    state: "running",
    reason: null,
    reasonDetail: null,
    startedBy: userOf(as),
    askedBy: askerOf(as),
    startedAt: b.now,
    options,
    ...(definition.leadAsksFirst === true ? { leadAsksFirst: true } : {}),
    spentUsd: 0,
    keptMs: 0,
    since: null,
    leadWakes: 0,
    ...(ask === undefined ? {} : { ask }),
    ...(from === undefined
      ? {}
      : {
          from: {
            conversationId: ConversationId.make(from.conversationId),
            ...(from.task === undefined ? {} : { task: from.task }),
            ...takeNamed(from.take),
            ...(from.item === undefined ? {} : { item: from.item }),
            ...(from.itemId === undefined ? {} : { itemId: from.itemId }),
          },
        }),
  };
  if (decided.kind === "no-draft" && lands.length > 0) {
    b.emit({ _tag: "LeadUpdated", set: { landsOn: landsWords(lands) } });
  }
  const based: RunRecord =
    decided.kind === "no-draft"
      ? lands.length === 0
        ? run
        : { ...run, lands }
      : { ...run, draft: withoutTitle(decided.draft) };
  // Each pool writer gets its copy now: one with none asks for it, one kept goes to work again.
  copiesForRun(b);
  // The trees a run brings to its code first, every builder's: in a Draft, to its head; on main, a
  // pool copy's own tree, which an earlier run may have left on a Draft's code, and a dev service's
  // checked-out main (`landsVerdict`), which may still hold the last run's work, shipped to its
  // branch of its own, to the origin's main. A copy still being given back is asked for again once
  // it is gone (`copyReleased`).
  const trees = [...builderHosts(b.state)];
  // A copy whose tree moves first is set up again once it is there (`treeStarted`); a lease refused
  // before is asked for again, and the start waits for it as for any copy coming.
  setUpFailedCopies(
    b,
    (member) => member.host === null || !trees.some(([host]) => host === member.host),
  );
  const starting: StartingRun = {
    run: based,
    hosts: trees.map(([host]) => host),
    as,
    goal: source.goal ?? null,
  };
  if (beganOnceThere(b, starting) !== undefined) return;
  b.arm(RUN_START_WAKE, run.id, b.now + RUN_START_WAIT_MS, as);
  for (const [host, member] of trees) startTree(b, starting, host, member);
};

const withoutTitle = ({ title: _title, ...draft }: OpenDraft): NonNullable<RunRecord["draft"]> =>
  draft;

/** The trees builders' dev services hold and the Mate's changes, as last read. */
export interface LandsRead {
  readonly trees: Readonly<Record<string, LandTree>> | undefined;
  readonly changes: MateChangesRead;
}

/** Why a run in no Draft can't start on this dev service's tree; `null` where it can. */
export const treeOffMain = (
  host: string,
  { branch, settled }: LandTree,
  changes: MateChangesRead,
): string | null => {
  if (branch === null || branch === MAIN_BRANCH) return null;
  const draft = changes?.find((change) => change.state === "open" && change.branch === branch);
  if (draft !== undefined) return `${host} is on Draft #${draft.number}'s work`;
  return settled ? null : `${host} isn't on main`;
};

/**
 * Where a run in no Draft lands: each builder's dev service and the branch it lands on, as `read`
 * holds its tree (else as Apply read its branch). One writer at a time on a dev service: one
 * standing on an open Draft's branch refuses the start (`refusal`), as what the run lands would go
 * into that Draft though the run works in none; one on any other branch but main refuses it unless
 * it is settled, holding nothing main lacks (the Mate's working branch once its Draft merged): that
 * one lands on main, which the start moves it to (`treeStart`). Apply's read says nothing of
 * settled. One whose branch could not be read is not refused. The start press and the crew's
 * snapshot read this one verdict.
 */
export const landsVerdict = (
  state: CrewState,
  read: LandsRead,
): {
  readonly lands: ReadonlyArray<{ readonly host: string; readonly branch: string | null }>;
  readonly refusal: string | null;
} => {
  const trees = [...builderHosts(state)]
    .filter(([, member]) => member.pool === null)
    .map(([host]): { readonly host: string } & LandTree => {
      const tree = read.trees?.[host];
      return tree === undefined
        ? { host, branch: state.hosts[host]?.integration?.branch ?? null, settled: false }
        : { host, ...tree };
    });
  const lands = trees.map(({ host, branch, settled }) => ({
    host,
    branch: settled && branch !== null ? MAIN_BRANCH : branch,
  }));
  const refusal =
    trees.map(({ host, ...tree }) => treeOffMain(host, tree, read.changes)).find(Boolean) ?? null;
  return { lands, refusal };
};

/** Where this start in no Draft lands, refused by `landsVerdict`'s words. */
const landsOf = (
  b: Builder,
): ReadonlyArray<{ readonly host: string; readonly branch: string | null }> => {
  const input = b.envelope.input;
  const trees = input._tag === "Press" || input._tag === "YourTurn" ? input.trees : undefined;
  const verdict = landsVerdict(b.state, { trees, changes: changesRead(b) });
  if (verdict.refusal !== null) throw new Rejected("off-main", verdict.refusal);
  return verdict.lands;
};

/** Where a run in no Draft lands, as its lead is told. */
const landsWords = (
  lands: ReadonlyArray<{ readonly host: string; readonly branch: string | null }>,
): string =>
  `This run works in no Draft: what it lands goes into ${lands
    .map(({ host, branch }) =>
      branch === null
        ? `${host}'s tree, on the branch it has checked out`
        : `${host}'s tree on branch ${branch}`,
    )
    .join(", and ")}.`;

/**
 * A builder's tree brought to the Draft the starting run works in. Where pool trees share the
 * Draft, a tree holding the last run's landings in this Draft that the Draft lacks (one made with
 * no run on, or one a refusal kept out) hands them there first, so every landing that counts as in
 * the Draft when the run begins is there (`dependencyWait`).
 */
const startTree = (b: Builder, starting: StartingRun, host: string, member: MemberRecord): void => {
  const { draft } = starting.run;
  if (draft === undefined) {
    // On main: its head as the fetch brings it, and no landing of an earlier run counts as in it.
    b.effect(
      {
        kind: "crew.tree.start",
        handle: member.handle,
        host,
        pool: member.pool !== null,
        branch: MAIN_BRANCH,
        head: null,
        landed: [],
      },
      member.handle,
      { handle: member.handle, host },
      { run: starting.run.id, title: MAIN_BRANCH },
    );
    return;
  }
  const owed = owedAtStart(b.state, starting, host, member);
  if (owed.length > 0) {
    const title = draftTitle(draft, changesRead(b));
    return handTo(b, starting.run.id, { branch: draft.branch, title }, member, owed);
  }
  b.effect(
    {
      kind: "crew.tree.start",
      handle: member.handle,
      host,
      pool: member.pool !== null,
      branch: draft.branch,
      head: draft.head,
      landed: [...(landingsInDraft(b.state, draft).get(host) ?? [])],
    },
    member.handle,
    { handle: member.handle, host },
    { run: starting.run.id, title: draftTitle(draft, changesRead(b)) },
  );
};

/** The last run's landings on a pool tree its Draft, the starting run's own, does not hold yet. */
const owedAtStart = (
  state: CrewState,
  starting: StartingRun,
  host: string,
  member: MemberRecord,
): ReadonlyArray<string> => {
  const last = state.run;
  const draft = starting.run.draft;
  if (draft === undefined || member.pool === null || poolTrees(state) < 2) return [];
  if (last?.draft === undefined) return [];
  if (last.draft.number !== draft.number) return [];
  const handed = new Set(draft.handed);
  return unhandedOn(state, last, host).filter((commit) => !handed.has(commit));
};

/**
 * A pool builder whose copy is still being acquired, or still being given back before it is asked
 * for again: a starting run waits for it too.
 */
const copyComing = (state: CrewState): boolean =>
  membersInOrder(state).some(
    (member) =>
      member.pool !== null &&
      ((member.host === null && member.lane?.state === "creating") ||
        member.lane?.state === "releasing"),
  );

/**
 * The starting run begins once every builder's tree holds its Draft's code and no pool copy is
 * still coming; until then it waits as it stands. Returns it once it began.
 */
const beganOnceThere = (b: Builder, starting: StartingRun): StartingRun | undefined => {
  const ready = starting.hosts.length === 0 && !copyComing(b.state);
  if (ready) {
    b.cancel(RUN_START_WAKE, starting.run.id, "the run began");
    clearDraftRows(b);
  }
  const to =
    b.state.starting === null
      ? b.move({
          type: b.envelope.input._tag === "YourTurn" ? "turnFree" : "start",
          turn: ready ? "ready" : "setup",
          starting,
        })
      : b.move({ type: "copiesReady", ready, starting });
  if (to !== "running") return undefined;
  takeUpWaiting(b);
  return starting;
};

/** The wake that says a start in a Draft is taking longer than moving its copies can. */
const RUN_START_WAKE = "run-start";

/**
 * How long a start in a Draft waits before it says why it still waits. Each builder's copy move is
 * bounded on its own: zcp's fetch of the Draft and of the file contents the tree lacks 3 min each
 * (`LEASE_CALL_TIMEOUT`), reading the tree and two tries at moving it 2 min each and its copy
 * following 2 min per script (`INTEGRATION_SCRIPT_TIMEOUT`, `LANE_SCRIPT_TIMEOUT`, two for the
 * follow): 16 min at the very worst, seconds when it goes well. Past 20 min the move itself is
 * over; what is left is a wait on something else — earlier work in the copy's queue, a landing
 * holding its tree — which the person is told, with Stop. A timer only says so: the move's own
 * outcome still decides (engine rules), and the run begins if it comes.
 */
export const RUN_START_WAIT_MS = 20 * 60_000;

/** The row that says why a start in a Draft still waits, beside the card that started it. */
const startWaitsRow = (starting: StartingRun) => `draft-start:waiting:${starting.run.id}`;

/** Why a start in a Draft still waits past its bound, by the builders it waits for. */
export const startStillWaits = (b: Builder, runId: string): void => {
  const starting = b.state.starting;
  if (starting === null || starting.run.id !== runId) return;
  // A tree held on the Mate (`holdForMate`) waits on it, never on its copies.
  const heldHosts = new Set((starting.held ?? []).map((each) => each.host));
  const waiting = membersInOrder(b.state).filter(
    (member) =>
      (member.host !== null &&
        starting.hosts.includes(member.host) &&
        !heldHosts.has(member.host)) ||
      (member.pool !== null &&
        ((member.host === null && member.lane?.state === "creating") ||
          member.lane?.state === "releasing")),
  );
  if (waiting.length === 0 && heldHosts.size > 0) return;
  const why = waiting.map((member) => {
    const busy = Object.values(b.state.effects).some(
      (effect) =>
        effect.handle === member.handle &&
        COPY_EFFECTS.has(effect.kind) &&
        effect.kind !== "crew.tree.start" &&
        effect.kind !== "crew.copy.acquire",
    );
    return member.host === null || member.lane?.state === "releasing"
      ? `${member.displayName}'s copy is still being made`
      : busy
        ? `${member.displayName}'s copy is still busy with earlier work`
        : `${member.displayName}'s copy is still getting ${starting.run.draft === undefined ? "main's" : "the Draft's"} code`;
  });
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: startWaitsRow(starting),
      handle: waiting[0]?.handle ?? null,
      taskId: null,
      text: `The crew has waited ${RUN_START_WAIT_MS / 60_000} minutes for its copies: ${why.join("; ") || "they are still moving"}. Stop the start, or wait.`,
      at: b.now,
      ...(starting.run.ask === undefined ? {} : { ask: starting.run.ask }),
    },
  });
};

/**
 * Each builder's copy that could not be made or set up, made again as a run starts, once its tree
 * stands on the run's code (`where`): a run never leaves its pieces queued on a copy that failed
 * on older code.
 */
const setUpFailedCopies = (b: Builder, where: (member: MemberRecord) => boolean): void => {
  for (const member of membersInOrder(b.state)) {
    if (member.kind === "writer" && copyFailed(member) && where(member)) {
      setUpCopyAgain(b, member);
    }
  }
};

const clearStart = (
  b: Builder,
  starting: StartingRun,
  type: "startBlocked" | "stop" | "handBackFailed",
): void => {
  b.cancel(RUN_START_WAKE, starting.run.id, "the start was stopped");
  b.move(type === "startBlocked" ? { type, held: false } : { type });
  clearDraftRows(b);
};

/** The take number of a run's Board task, left out where its brief had none. */
const takeNamed = (take: number | undefined) => (take === undefined ? {} : { take });

/** A start its person stopped has no run to send its first and final progress to HQ. */
const stopStart = (b: Builder, starting: StartingRun): void => {
  clearStart(b, starting, "stop");
  const { from } = starting.run;
  if (from?.task === undefined) return;
  sendTaskWord(b, {
    kind: "crew.taskProgress",
    taskId: from.task,
    seq: b.state.headSeq,
    startedIn: from.conversationId,
    state: "stopped",
    done: 0,
    total: 0,
    ...takeNamed(from.take),
  });
};

/**
 * A pool builder's copy, acquired or not, while a run waits to start (each pool builder's copy is
 * asked for as its run starts): an acquired copy's tree is brought to the run's code too, the
 * Draft's head or main's, and a copy that failed is not waited for. Returns the run once it began.
 */
export const copySettledWhileStarting = (
  b: Builder,
  member: MemberRecord,
): StartingRun | undefined => {
  const starting = b.state.starting;
  if (starting === null) return undefined;
  if (member.host === null) return beganOnceThere(b, starting);
  const waiting = { ...starting, hosts: [...starting.hosts, member.host] };
  b.move({ type: "copiesReady", ready: false, starting: waiting });
  startTree(b, waiting, member.host, member);
  return undefined;
};

/** The run a start's command makes. */
const runIdOf = (commandId: string): string => `run-${commandId}`;

/**
 * Each dev service or leased copy the crew's builders land on, and the first builder there; a copy
 * being given back is none.
 */
const builderHosts = (state: CrewState): ReadonlyMap<string, MemberRecord> => {
  const hosts = new Map<string, MemberRecord>();
  for (const member of membersInOrder(state)) {
    if (member.kind !== "writer" || member.host === null || hosts.has(member.host)) continue;
    if (member.lane?.state === "releasing") continue;
    hosts.set(member.host, member);
  }
  return hosts;
};

/** What the last run landed on each host, when it worked in this very Draft. */
const landingsInDraft = (
  state: CrewState,
  draft: NonNullable<RunRecord["draft"]>,
): ReadonlyMap<string | null, ReadonlySet<string>> =>
  state.run?.draft?.number === draft.number
    ? pieceLandings(pieceTasks(state, state.run))
    : new Map();

/** The crew's name as its home names it now, for a record that keeps it; none for a crew without one. */
const crewNameOf = (state: Builder["state"]): { readonly crewName?: string } => {
  const name = state.applied?.definition.name.trim();
  return name === undefined || name === "" ? {} : { crewName: name };
};

/** What the crew works on (`crewWorkTitle`); none for a crew without a word of it. */
const goalOf = (state: Builder["state"]): { readonly goal?: string } => {
  const title = crewWorkTitle(state).trim();
  return title === "" ? {} : { goal: title };
};

/** The crew's brief whole, as its lead is given it; none for a crew without one. */
const briefOf = (state: Builder["state"]): { readonly brief?: string } => {
  const text = state.applied?.definition.brief.text.trim();
  return text === undefined || text === "" ? {} : { brief: text };
};

const changesRead = (b: Builder): MateChangesRead => {
  const input = b.envelope.input;
  return input._tag === "Press" || input._tag === "Tool" || input._tag === "YourTurn"
    ? (input.changes ?? null)
    : null;
};

/** The rows an earlier start or finish raised for its Draft: the new press answers for itself. */
const clearDraftRows = (b: Builder): void => {
  for (const { id } of b.state.attention) {
    if (isDraftRow(id)) b.emit({ _tag: "AttentionCleared", id });
  }
};

/** The step of a run in a Draft a row stands for: its start, its finish, or a tree following it. */
type DraftStep = "start" | "finish" | "follow";

/** A row a Draft refused a start, a finish or a tree's following with. */
export const isDraftRow = (id: string): boolean => /^draft-(?:start|finish|follow):/u.test(id);

/** The row a Draft refused a step on a host with. */
export const draftRowId = (step: DraftStep, host: string): string => `draft-${step}:${host}`;

/** The tree a row says can't follow its Draft, by host; `undefined` for any other row. */
export const followRowHost = (id: string): string | undefined => {
  const prefix = draftRowId("follow", "");
  return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
};

type DraftEffect = "crew.tree.start" | "crew.tree.handBack";

/** The extras a Draft effect keeps beside its payload until it settles. */
const draftAsked = <K extends DraftEffect>(pending: PendingEffect, _kind: K) =>
  pending.payload as Extract<CrewEffectPayload, { readonly kind: K }> & {
    readonly run: string;
    readonly title: string;
  };

const raiseDraftRow = (
  b: Builder,
  step: DraftStep,
  asked: { readonly handle: string; readonly host: string },
  text: string,
  /** The card whose start it refused: the card says it in place. */
  card?: string,
  /** The crew's earlier landings, in no Draft yet, refused it (`unshippedOf`). */
  unshipped?: true,
): void =>
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: draftRowId(step, asked.host),
      handle: asked.handle,
      taskId: null,
      text,
      at: b.now,
      ...(card === undefined ? {} : { ask: card }),
      ...(unshipped === undefined ? {} : { unshipped }),
    },
  });

/**
 * A builder's tree answered: the run starts once every tree holds its Draft's code, and one that
 * refused leaves it not started. Returns the first run's goal its lead is told now.
 */
export const treeStarted = (
  b: Builder,
  pending: PendingEffect,
  answer: PlaceDraftAnswer,
): StartingRun | undefined => {
  const asked = draftAsked(pending, "crew.tree.start");
  const starting = b.state.starting;
  if (starting === null || starting.run.id !== asked.run) {
    treeFollowed(b, asked, answer);
    return undefined;
  }
  const words = placeWords(b, asked, answer, starting.run.draft === undefined);
  if (words !== undefined) {
    const unshipped = unshippedOf(b, asked, answer, starting);
    // Work on a builder's copy no Draft has is the Mate's to land or discard: the start waits. A
    // dev service's own main is the Mate's checkout, which its refusal asks the Mate to ship.
    const onCopy = asked.pool || (answer.kind === "holds-work" && answer.copy !== undefined);
    if (answer.kind === "holds-work" && unshipped === undefined && onCopy) {
      if (holdForMate(b, starting, asked, answer)) return undefined;
    }
    clearStart(b, starting, "startBlocked");
    raiseDraftRow(b, "start", asked, words, starting.run.ask, unshipped);
    return undefined;
  }
  if (asked.pool) treeAt(b, asked.host, asked.head);
  // A copy whose setup failed is set up again on the code its tree now holds.
  setUpFailedCopies(b, (member) => member.host === asked.host);
  return beganOnceThere(b, {
    ...starting,
    hosts: starting.hosts.filter((host) => host !== asked.host),
  });
};

/**
 * A start on main a tree refused because it holds commits no Draft has: a pool tree the crew's own
 * earlier landings, a dev service's main any (another crew's, the Mate's own). Nothing of them is
 * dropped, and the Mate ships them (`unshipped`).
 */
const unshippedOf = (
  b: Builder,
  asked: { readonly pool: boolean },
  answer: PlaceDraftAnswer,
  starting: StartingRun,
): true | undefined =>
  starting.run.draft === undefined &&
  answer.kind === "holds-work" &&
  answer.commits.length > 0 &&
  ((!asked.pool && answer.copy === undefined) ||
    answer.commits.some((commit) =>
      tasksInOrder(b.state).some((task) => task.landedCommit === commit),
    ))
    ? true
    : undefined;

/**
 * A start a builder's copy (or its tree) refused because it holds work no Draft has waits on the
 * Mate, never on the person, who can neither land nor discard it: the tree stays among those the
 * start waits for, held (`StartingRun.held`), and the Mate's conversation the run reports to is
 * asked to land or discard the work, then to start again (`startAgain`). The start keeps its Board
 * task meanwhile. A run that reports to no conversation of the Mate's cannot ask it: `false`, and
 * the start is refused as before.
 */
const holdForMate = (
  b: Builder,
  starting: StartingRun,
  asked: { readonly title: string; readonly host: string; readonly handle: string },
  answer: Extract<PlaceDraftAnswer, { readonly kind: "holds-work" }>,
): boolean => {
  const to = reportsTo(b.state, starting.run);
  if (to === undefined) return false;
  const handle = answer.copy ?? asked.handle;
  const builder = b.state.members[handle]?.displayName ?? `@${handle}`;
  const work = heldWorkWords(answer, taskTitleOf(b));
  const held: StartHeld = { host: asked.host, handle, text: startHeldWords(builder, work) };
  b.move({
    type: "startBlocked",
    held: true,
    starting: {
      ...starting,
      held: [...(starting.held ?? []).filter((each) => each.host !== asked.host), held],
    },
  });
  const sent = crewStartHeldAsk({
    ...crewNameOf(b.state),
    goal: goalOf(b.state).goal ?? crewNameOf(b.state).crewName ?? "the crew's task",
    code: asked.title,
    handle,
    builder,
    host: asked.host,
    copy:
      answer.copy === undefined
        ? undefined
        : laneDirectory({ crew: crewIdOfOwner(b.state.ownerId), handle: answer.copy }),
    work,
  });
  tellMate(b, to, sent, crewAs(starting.run));
  return true;
};

/**
 * The Mate cleared the copies the start waited on (`holdForMate`): their trees go to the run's
 * code again, and a copy that still holds work holds the start again. Refused while none waits.
 */
export const startAgain = (b: Builder): void => {
  const held = b.state.starting?.held ?? [];
  b.move({ type: "retryStart", held: held.length > 0 });
  const moving = b.state.starting!;
  const trees = builderHosts(b.state);
  for (const { host } of held) {
    const member = trees.get(host);
    if (member !== undefined) startTree(b, moving, host, member);
  }
};

/** The title of the task that landed a commit, for words that name work. */
const taskTitleOf =
  (b: Builder) =>
  (commit: string): string | undefined =>
    tasksInOrder(b.state).find((task) => task.landedCommit === commit)?.title;

/** The row's words for a tree its Draft's code did not reach; `undefined` where it did. */
const placeWords = (
  b: Builder,
  asked: {
    readonly title: string;
    readonly host: string;
    readonly handle: string;
    readonly pool: boolean;
  },
  answer: PlaceDraftAnswer,
  onMain = false,
): string | undefined =>
  placeRefusalWords(answer, {
    onMain,
    devService: !asked.pool,
    title: asked.title,
    host: asked.host,
    // A copy on the tree that holds work is that crewmate's; else the tree's builder.
    crewmate: ((handle) => b.state.members[handle]?.displayName ?? `@${handle}`)(
      answer.kind === "holds-work" ? (answer.copy ?? asked.handle) : asked.handle,
    ),
    taskOf: taskTitleOf(b),
  });

/**
 * A head handed to the branch the run's pool trees share answered (a finishing run's in no Draft,
 * put on its branch of its own, `shipped`). Pushed, the branch holds it and every landing of its
 * tree, which stands there; a finishing run finishes once every head is in its Draft's branch. A
 * landing whose branch moved meanwhile was followed: its tree took in the branch's new head, and
 * that head is the branch's now. Refused otherwise, a finish stops and a landing's tree no longer
 * follows the branch this run, named on its row.
 */
export const treeHandedBack = (
  b: Builder,
  pending: PendingEffect,
  answer: TreeHandBackAnswer,
): void => {
  const asked = draftAsked(pending, "crew.tree.handBack");
  const starting = b.state.starting;
  if (starting?.run.id === asked.run) return handedWhileStarting(b, starting, asked, answer);
  const run = runOn(b.state);
  if (run === undefined || run.id !== asked.run) return;
  if (run.handBack != null) {
    if (!run.handBack.hosts.includes(asked.host)) return;
    // Finish queues its push last in the builder's Git lane. An earlier follow cannot answer for it.
    if (
      Object.values(b.state.effects).some(
        (effect) =>
          effect.kind === "crew.tree.handBack" &&
          effect.host === asked.host &&
          draftAsked(effect, "crew.tree.handBack").run === run.id,
      )
    )
      return;
  }
  if (run.draft === undefined && run.handBack != null) return shipped(b, run, asked, answer);
  const words = answer.kind === "followed" ? undefined : handBackRefusalWords(answer, asked.title);
  if (words !== undefined) {
    b.move({ type: "handBackFailed" });
    raiseDraftRow(b, run.handBack != null ? "finish" : "follow", asked, words);
    return;
  }
  const head = answer.kind === "followed" ? answer.head : asked.head;
  treeAt(b, asked.host, head);
  const handed = new Set(sharedBranch(b.state, run).handed);
  for (const commit of pieceLandings(pieceTasks(b.state, run)).get(asked.host) ?? []) {
    handed.add(commit);
  }
  if (run.draft === undefined) {
    b.emit({
      _tag: "RunUpdated",
      set: { branch: { name: asked.branch, head, handed: [...handed] } },
    });
    if (run.branch === undefined) askRunDraft(b, run, asked, head);
  } else {
    const draft = run.draft;
    b.emit({
      _tag: "RunUpdated",
      set: { draft: { ...draft, head, handed: [...handed] } },
    });
    followMateCopy(b, run.id, { ...draft, head });
  }
  if (run.handBack == null) {
    // The other pool trees' pieces under way take this code in at their report.
    const commits = new Set(asked.follow?.landed);
    const landed = tasksInOrder(b.state).filter(
      (task) => task.landedCommit !== null && commits.has(task.landedCommit),
    );
    tellLanded(b, landed, (member) => member.pool !== null && member.host !== asked.host);
    return;
  }
  // A head the tree took a moved Draft in at holds the verified one: the Draft names it now.
  const integrations = run.handBack.integrations.map((verified) =>
    verified.draft.host === asked.host
      ? { ...verified, draft: { ...verified.draft, head } }
      : verified,
  );
  finishPush(b, run, asked, integrations);
};

/** Whether a run in no Draft has all its work on its branch of its own: no dev service's main. */
const onBranchAlone = (run: RunRecord): boolean => (run.lands?.length ?? 0) === 0;

/**
 * The first landing of a run on main reached its branch of its own: its Mate opens the run's Draft
 * from it now, and the run works in that Draft once it did (`runDraftOpened`). A run nobody is told
 * of, or whose Mate opened none, gets its Draft at its finish.
 */
const askRunDraft = (
  b: Builder,
  run: RunRecord,
  asked: ReturnType<typeof draftAsked<"crew.tree.handBack">>,
  head: string,
): void => {
  const to = reportsTo(b.state, run);
  const pool = poolOf(b.state, asked.host);
  if (to === undefined || pool === null || !onBranchAlone(run)) return;
  tellMate(
    b,
    to,
    crewRunDraftAsk({
      ...crewNameOf(b.state),
      goal: goalOf(b.state).goal,
      branch: asked.branch,
      head,
      pool,
      task: run.from?.task,
    }),
    crewAs(run),
  );
};

/**
 * The Mate opened a Draft on the branch of a run on main: the run works in it from here, as one
 * started in an open Draft does, and the Mate's copy of it follows each landing.
 */
export const runDraftOpened = (
  b: Builder,
  opened: { readonly number: number; readonly branch: string },
): void => {
  const run = runningRun(b.state);
  if (run === undefined || run.draft !== undefined || run.handBack != null) return;
  if (run.branch?.name !== opened.branch || !onBranchAlone(run)) return;
  const { head, handed } = run.branch;
  const draft = { number: opened.number, branch: opened.branch, head, handed };
  b.emit({ _tag: "RunUpdated", set: { draft } });
  followMateCopy(b, run.id, draft);
};

/**
 * A tree's landings handed to the Draft of a run still starting answered: there, the Draft stands at
 * the head they went in at, holding them, and the tree is brought to it; refused, the start stops,
 * as a tree that could not be brought there stops it.
 */
const handedWhileStarting = (
  b: Builder,
  starting: StartingRun,
  asked: ReturnType<typeof draftAsked<"crew.tree.handBack">>,
  answer: TreeHandBackAnswer,
): void => {
  const refused =
    answer.kind === "followed" ? undefined : handBackRefusalWords(answer, asked.title);
  if (refused !== undefined) {
    clearStart(b, starting, "handBackFailed");
    raiseDraftRow(b, "start", asked, refused, starting.run.ask);
    return;
  }
  const draft = starting.run.draft!;
  const handed = [...new Set([...(draft.handed ?? []), ...(asked.follow?.landed ?? [])])];
  const at = answer.kind === "followed" ? answer.head : asked.head;
  const next = { ...starting, run: { ...starting.run, draft: { ...draft, head: at, handed } } };
  b.move({ type: "handBackOk", result: "follow", starting: next });
  followMateCopy(b, starting.run.id, { ...draft, head: at });
  const member = b.state.members[asked.handle];
  if (member !== undefined) startTree(b, next, asked.host, member);
};

/* ------------------------------------------------------------ a branch pool trees share */

/*
 * Builders on a pool's leases each land on their own tree, so one builder's landing reaches
 * another's tree only through a branch of the origin. Where two or more builders work on pool
 * trees, one branch is where their landings meet as the run goes: its Draft's, or for a run in no
 * Draft its branch of its own, which its finish ships (`shipRun`). Each landing is handed there at
 * once, one at a time (`shareLandings`), a task that depends on it waits until the branch holds it,
 * and a tree follows the branch before its builder's next task starts or its next landing is made,
 * so that landing goes onto the branch's head as a fast-forward. A crew with one such tree hands
 * its work over at the finish.
 */

/** The run whose builders' pool trees, two or more, share a branch. */
const sharedRun = (state: CrewState): RunRecord | undefined => {
  const run = runOn(state);
  return run !== undefined && poolTrees(state) > 1 ? run : undefined;
};

/** How many builders work on pool trees, one whose copy is still coming counted. */
const poolTrees = (state: CrewState): number =>
  membersInOrder(state).filter((member) => member.kind === "writer" && member.pool !== null).length;

/** The branch a run's pool trees share: its Draft's, else its branch of its own. */
const sharedBranch = (
  state: CrewState,
  run: RunRecord,
): {
  readonly branch: string;
  /** Where the crew last put it; `null` for a branch of its own no landing went to yet. */
  readonly head: string | null;
  readonly handed: ReadonlyArray<string>;
} =>
  run.draft !== undefined
    ? { branch: run.draft.branch, head: run.draft.head, handed: run.draft.handed ?? [] }
    : {
        branch: run.branch?.name ?? shipBranchOf(run, goalOf(state).goal),
        head: run.branch?.head ?? null,
        handed: run.branch?.handed ?? [],
      };

/** The shared branch as a row names it. */
const sharedTitle = (b: Builder, run: RunRecord): string =>
  run.draft === undefined
    ? `branch ${sharedBranch(b.state, run).branch}`
    : draftTitle(run.draft, changesRead(b));

/**
 * What `handle`'s task still waits for of a dependency, or `undefined` once it may start: the
 * dependency to land; where the run's pool trees share a branch, that branch to hold a landing of
 * this run on a pool tree (the tree follows it before the task starts, `draftHold`). A landing on
 * another builder's pool tree that no such branch of the run on holds waits for a run in the Draft
 * that holds it, the only way it reaches this builder's tree; in a Draft, an earlier landing is
 * there already (`owedAtStart`).
 */
export const dependencyWait = (
  state: CrewState,
  id: string,
  handle: string,
): "landing" | "draft" | "draft-run" | undefined => {
  const task = state.tasks[id];
  if (task !== undefined && CREW_NO_CODE_TASK_STATES.has(task.state)) return undefined;
  if (task?.state !== "landed") return "landing";
  if (task.landedCommit === null || task.landedHost === null) return undefined;
  const run = sharedRun(state);
  // Its builder's pool copy, which may have been given back since the landing.
  const pool = state.members[task.owner]?.pool != null;
  if (run !== undefined && pool && (task.landedAt ?? 0) >= run.startedAt) {
    return sharedBranch(state, run).handed.includes(task.landedCommit) ? undefined : "draft";
  }
  if (run?.draft !== undefined) return undefined;
  const member = state.members[handle];
  return member?.pool != null && member.host !== task.landedHost && pool ? "draft-run" : undefined;
};

/**
 * Why a pool builder's next task, the merge of its tree into its copy before a piece's check, or its
 * landing waits for its shared branch, or `undefined` when its tree holds the branch's head. A tree
 * behind it is brought there first, so a check runs on what other pieces landed meanwhile; a
 * landing also waits while another landing is on its way to the branch, so two never race onto it.
 * A tree holding its own landings the branch lacks waits for them to go there (`shareLandings`),
 * never left behind by a move. A tree that can't follow the branch holds its next task and landing,
 * never a merge: the piece is checked on what the tree has.
 */
export const draftHold = (
  b: Builder,
  member: MemberRecord,
  doing: "start" | "merge" | "land",
): string | undefined => {
  const run = sharedRun(b.state);
  const host = member.host;
  if (run === undefined || member.pool === null || host === null) return undefined;
  const there = run.draft === undefined ? "the run's branch" : "the Draft";
  const effects = Object.values(b.state.effects);
  if (
    effects.some(
      (effect) =>
        effect.host === host &&
        (effect.kind === "crew.tree.start" || effect.kind === "crew.tree.handBack"),
    )
  ) {
    return `its tree is on its way to ${there}`;
  }
  if (
    doing === "land" &&
    effects.some(
      (effect) =>
        effect.kind === "crew.tree.handBack" ||
        (effect.kind === "crew.land" &&
          effect.handle !== member.handle &&
          b.state.members[effect.handle ?? ""]?.pool != null),
    )
  ) {
    return `another builder's landing is on its way to ${there}`;
  }
  if (b.state.attention.some((row) => row.id === draftRowId("follow", host))) {
    return doing === "merge" ? undefined : `its tree can't follow ${there}`;
  }
  if (unhandedOn(b.state, run, host).length > 0) return `its tree is on its way to ${there}`;
  const shared = sharedBranch(b.state, run);
  if (shared.head === null || b.state.hosts[host]?.integration?.head === shared.head) {
    return undefined;
  }
  b.effect(
    {
      kind: "crew.tree.start",
      handle: member.handle,
      host,
      pool: true,
      branch: shared.branch,
      head: shared.head,
      // Its landings are there already: a tree holding one that is not stays where it is.
      landed: [],
    },
    member.handle,
    { handle: member.handle, host },
    { run: run.id, title: sharedTitle(b, run) },
  );
  return run.draft === undefined
    ? "its tree is getting the run's newest code"
    : "its tree is getting the Draft's newest code";
};

/**
 * Each pool tree's landings of the run its shared branch lacks go there, one tree at a time, at the
 * crew's next step: at once after a landing, and for one made before the branch was shared (a
 * second builder's pool tree joined the run, or an earlier build shared none on main). A tree whose
 * hand-back was refused waits for its row's *Try again*, which clears the row.
 */
export const shareLandings = (b: Builder): void => {
  const run = sharedRun(b.state);
  if (run === undefined || run.handBack != null) return;
  const effects = Object.values(b.state.effects);
  if (effects.some((effect) => effect.kind === "crew.tree.handBack")) return;
  for (const [host, member] of builderHosts(b.state)) {
    if (member.pool === null) continue;
    if (b.state.attention.some((row) => row.id === draftRowId("follow", host))) continue;
    if (effects.some((effect) => effect.host === host && effect.kind === "crew.tree.start")) {
      continue;
    }
    const landed = unhandedOn(b.state, run, host);
    if (landed.length === 0) continue;
    const { branch } = sharedBranch(b.state, run);
    return handTo(b, run.id, { branch, title: sharedTitle(b, run) }, member, landed);
  }
};

/**
 * What landed on a host since the run began and its shared branch does not hold yet, in the order
 * it landed: a landing made after the run ended waits for the next one to hand it over.
 */
const unhandedOn = (state: CrewState, run: RunRecord, host: string): ReadonlyArray<string> => {
  const handed = new Set(sharedBranch(state, run).handed);
  return tasksInOrder(state)
    .filter(
      (task) =>
        task.state === "landed" &&
        (task.runId === run.id || (task.landedAt ?? 0) >= run.startedAt) &&
        task.landedHost === host &&
        task.landedCommit !== null &&
        !handed.has(task.landedCommit),
    )
    .toSorted((one, other) => (one.landedAt ?? 0) - (other.landedAt ?? 0))
    .map((task) => task.landedCommit!);
};

/**
 * A tree's landings go to the shared branch as its newest one, which holds the others: a branch
 * that moved under them is followed once, over them all.
 */
const handTo = (
  b: Builder,
  runId: string,
  to: { readonly branch: string; readonly title: string },
  member: MemberRecord,
  landed: ReadonlyArray<string>,
): void => {
  const head = landed.at(-1);
  if (head === undefined || member.host === null) return;
  b.effect(
    {
      kind: "crew.tree.handBack",
      handle: member.handle,
      host: member.host,
      branch: to.branch,
      head,
      follow: { landed },
    },
    member.handle,
    { handle: member.handle, host: member.host },
    { run: runId, title: to.title },
  );
};

/**
 * A tree brought to its run's Draft as the run went: it stands at that head, a copy on it holding
 * its own work left as it is; a tree the head did not reach no longer follows the Draft this run.
 */
const treeFollowed = (
  b: Builder,
  asked: ReturnType<typeof draftAsked<"crew.tree.start">>,
  answer: PlaceDraftAnswer,
): void => {
  if (runOn(b.state)?.id !== asked.run) return;
  if (answer.kind === "holds-work" && answer.copy !== undefined) {
    return treeAt(b, asked.host, asked.head);
  }
  const words = placeWords(b, asked, answer);
  if (words === undefined) return treeAt(b, asked.host, asked.head);
  raiseDraftRow(b, "follow", asked, words);
};

/** Your tree on a host stands at `head`, as the crew moved it; `null`: a head it fetched itself. */
const treeAt = (b: Builder, host: string, head: string | null): void => {
  const integration = b.state.hosts[host]?.integration ?? null;
  if (head === null || integration?.head === head) return;
  b.emit({
    _tag: "HostUpdated",
    host,
    set: { integration: { branch: integration?.branch ?? null, head } },
  });
};

/**
 * A Draft effect that failed for good: its step refused, in plain words, as a refusal in Git's
 * words is; why stays with the effect (`failedForGood`), so its answer here carries none.
 */
export const draftEffectFailed = (b: Builder, pending: PendingEffect): boolean => {
  if (pending.kind === "crew.tree.start") {
    treeStarted(b, pending, { kind: "fetch-refused", detail: "" });
    return true;
  }
  if (pending.kind === "crew.tree.handBack") {
    treeHandedBack(b, pending, { kind: "push-refused", detail: "" });
    return true;
  }
  if (pending.kind === "crew.draft.copy") {
    const asked = copyAsked(pending);
    raiseCopyRow(
      b,
      asked,
      asked.branch,
      `${asked.title}'s address may still show older code: the Mate's copy did not follow it.`,
    );
    return true;
  }
  return false;
};

/* ------------------------------------------------------------ the Mate's copy of the Draft */

/*
 * The Draft's address is the Mate's own copy of it, its lease of the Draft's branch, and the Mate's
 * description of the Draft is written from that copy. Each head the crew hands the Draft goes there
 * too (`crew.draft.copy`): as the run goes, the Draft's address shows the Draft as it is.
 */

/** The extras a Mate's copy effect keeps beside its payload until it settles. */
type CopyAsked = Extract<CrewEffectPayload, { readonly kind: "crew.draft.copy" }> & {
  readonly run: string;
  readonly title: string;
};

const copyAsked = (pending: PendingEffect): CopyAsked => pending.payload as CopyAsked;

/** The row that says a Mate's copy (by alias), or all of them (by the Draft's branch), lags. */
const copyRowId = (key: string): string => `draft-copy:${key}`;

/** A row says the Mate's copy of a run's Draft lags behind it. */
export const isCopyRow = (id: string): boolean => id.startsWith(copyRowId(""));

/**
 * The Mate's copy stayed behind its Draft: the Mate sets it right, told once in the conversation
 * the run reports to while the row says the same; the person is asked only where none is known.
 */
const raiseCopyRow = (b: Builder, asked: CopyAsked, key: string, words: string): void => {
  const id = copyRowId(key);
  const run = runOn(b.state);
  const to = run === undefined ? undefined : reportsTo(b.state, run);
  const text = to === undefined ? `${words} Ask your Mate to set it right.` : words;
  if (b.state.attention.some((row) => row.id === id && row.text === text)) return;
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id,
      handle: leadOf(b.state)?.handle ?? null,
      taskId: null,
      text,
      at: b.now,
      ...(to === undefined ? {} : { withMate: true as const }),
    },
  });
  if (run !== undefined && to !== undefined) {
    const behind = { branch: asked.branch, head: asked.head, words };
    tellMate(b, to, crewMateCopyBehind(behind), crewAs(run), run.draft?.number);
  }
};

const clearCopyRow = (b: Builder, key: string): void => {
  const id = copyRowId(key);
  if (b.state.attention.some((row) => row.id === id)) b.emit({ _tag: "AttentionCleared", id });
};

/** A head the crew handed its run's Draft goes to the Mate's own copies of the Draft too. */
const followMateCopy = (
  b: Builder,
  runId: string,
  draft: NonNullable<RunRecord["draft"]>,
): void => {
  b.effect(
    { kind: "crew.draft.copy", branch: draft.branch, head: draft.head },
    "draft",
    {},
    { run: runId, title: draftTitle(draft, changesRead(b)) },
  );
};

/**
 * The Mate's copies after the crew brought them to a head it handed the Draft: a copy not there, or
 * whose dev servers did not restart, is the Mate's to set right (`raiseCopyRow`). Nobody is asked to
 * describe the Draft for a landing: the Mate hands it over once, when the run has finished.
 */
export const mateCopyFollowed = (
  b: Builder,
  pending: PendingEffect,
  answer: CrewEffectValues["crew.draft.copy"],
): void => {
  const asked = copyAsked(pending);
  clearCopyRow(b, asked.branch);
  for (const follow of answer.copies) {
    const words = mateCopyWords(follow, asked.title);
    if (words === undefined) clearCopyRow(b, follow.alias);
    else raiseCopyRow(b, asked, follow.alias, words);
  }
};

export const requireRun = (b: Builder, runId: string): RunRecord => {
  const run = b.state.run;
  if (run === null || run.id !== runId) throw wrongState("that run is over");
  return run;
};

export const resumeRun = (b: Builder, input: Extract<CrewCommand, { _tag: "resume" }>): void => {
  const run = requireRun(b, input.runId);
  const options: CrewRunOptions = {
    ...run.options,
    ...(input.landing === undefined ? {} : { landing: input.landing }),
  };
  b.move({ type: "resume", options });
  takeUpWaiting(b);
};

/**
 * A run a refused login paused goes on once its person answers the refusal: a sign-in, another
 * account for the crewmate, their Try again. A login that refuses still pauses it again.
 */
export const resumeRefused = (b: Builder): void => {
  const run = b.state.run;
  if (run?.state === "paused" && run.reason === "refused")
    resumeRun(b, { _tag: "resume", runId: run.id });
};

/**
 * A run's work is done by crewmates who take its pieces; its lead takes none. A crew with nobody
 * else (none at all, or its lead alone) has nobody to work a run.
 */
const nobodyTakesPieces = (state: CrewState): boolean =>
  membersInOrder(state).every((member) => member.kind === "lead");

/** Why a crew with nobody to take a piece starts no run. */
const NOBODY_TAKES_PIECES =
  "a crew needs a crewmate besides its lead to do the work: add one, then start it";

/**
 * A run needs a crewmate to work it: a crew left with nobody to take a piece (`nobodyTakesPieces`),
 * by the editor's save or a crewmate's removal, stops the run it had on, paused included, which
 * nothing could move on otherwise.
 */
export const stopRunOfNobody = (b: Builder): void => {
  const run = runOn(b.state);
  if (run !== undefined && nobodyTakesPieces(b.state)) stopRun(b, run.id);
};

/**
 * Why a run stopped that the person's own Stop did not stop, as its report says it: the person
 * dropped its whole plan.
 */
export type RunStopWhy = "plan-dropped";

export const stopRun = (b: Builder, runId: string, why?: RunStopWhy): void => {
  const starting = b.state.starting;
  if (starting !== null && runPhase(b.state) === "starting") {
    if (starting.run.id !== runId) throw wrongState("that run is over");
    return stopStart(b, starting);
  }
  const run = requireRun(b, runId);
  b.move({ type: "stop" });
  clearDraftRows(b);
  stopQueuedOrders(b);
  interruptCrew(b, membersInOrder(b.state));
  endCarryOns(b);
  leaveRefused(b);
  // A stopped crew holds no crew port: its builders' apps stop, those they ran themselves too.
  for (const member of membersInOrder(b.state)) {
    if (member.kind === "writer" && member.crewPort !== null) stopApp(b, member);
  }
  dropUnstarted(b, run);
  // Its report names what the run counts: an agreed piece it put down, never one only proposed.
  const tasks = pieceTasks(b.state, run);
  reportRun(b, run, tasks, decidePieceEnd(tasks, [], true), "stopped", why);
};

/**
 * A run owns the pieces made while it ran: one that ends unfinished drops those still proposed or
 * queued, a first turn on its way included, so no later run takes them up and none holds a built
 * piece's Accept for its review. A started piece stays its builder's open work.
 */
const dropUnstarted = (b: Builder, run: RunRecord): void => {
  for (const task of tasksInOrder(b.state)) {
    if (task.runId !== run.id || (task.state !== "proposed" && task.state !== "queued")) continue;
    const left = task.state === "queued" ? { leftByStop: true } : {};
    step(b, task, { type: "discard" }, { cantStart: null, starting: null, ...left });
  }
};

/** The run's tasks still on its plan. */
const runTasks = (state: CrewState, run: RunRecord): ReadonlyArray<TaskRecord> =>
  tasksOfRun(state, run).filter((task) => task.state !== "discarded" || task.leftByStop === true);

type PieceTask =
  | {
      readonly kind: "landed";
      readonly task: string;
      readonly host: string | null;
      readonly commit: string;
    }
  | { readonly kind: "read-only" }
  | {
      readonly kind: "in-copy";
      readonly task: string;
      readonly copy: string;
      readonly review?: true;
    }
  | {
      readonly kind: "unfinished";
      readonly task: string;
      readonly copy: string | null;
      /** It reviews another piece: nobody counts it as a piece of work (`crewCountsAsPiece`). */
      readonly review?: true;
    };

export const pieceTasks = (state: CrewState, run: RunRecord): ReadonlyArray<PieceTask> =>
  runTasks(state, run).map((task) => pieceOf(state, run, task));

/** Where one of the run's tasks stands for the run's work: landed, read only, or still held. */
const pieceOf = (state: CrewState, run: RunRecord, task: TaskRecord): PieceTask => {
  const member = state.members[task.owner];
  if (CREW_NO_CODE_TASK_STATES.has(task.state)) return { kind: "read-only" };
  if (task.state === "landed" && task.landedCommit !== null) {
    return { kind: "landed", task: task.title, host: task.landedHost, commit: task.landedCommit };
  }
  if (
    member?.kind === "reader" &&
    task.report?.status === "done" &&
    (task.state === "ready" || task.state === "review")
  ) {
    return { kind: "read-only" };
  }
  // A piece that never started holds nothing in its crewmate's copy.
  const copy =
    task.started && member?.lane != null && member.lane.state !== "missing"
      ? member.displayName
      : null;
  const waitsToLand =
    landsAs(task) !== null || state.heldLandings[task.id] !== undefined || runLands(run, task);
  const review = crewCountsAsPiece(task) ? {} : ({ review: true } as const);
  switch (task.state) {
    case "working":
    case "blocked":
    case "merging":
    case "checking":
    case "review":
    case "ready":
      if (copy !== null && task.counters.reworks === 0 && !waitsToLand) {
        return { kind: "in-copy", task: task.title, copy, ...review };
      }
      break;
  }
  return { kind: "unfinished", task: task.title, copy, ...review };
};

/** The run's tasks still to finish, a review among them: what its finish waits for. */
const tasksLeft = (tasks: ReadonlyArray<PieceTask>): ReadonlyArray<string> =>
  tasks.flatMap((task) =>
    task.kind === "in-copy" || task.kind === "unfinished" ? [task.task] : [],
  );

/** What a run's Mate tells HQ of the Board task it is for (`crew.taskProgress`). */
export interface RunProgress {
  readonly state: HqTaskProgressState;
  readonly done: number;
  readonly total: number;
}

/**
 * A run's progress on its Board task, its pieces as `runWorkOf` counts them. It waits on its person
 * while `needs` (the frame's *Needs you*, `crewNeedsYou`) holds a row, an ended run while one is on
 * a piece of its own; else an ended run says how it ended, and one still on is at work, or paused.
 */
export const runProgress = (
  state: CrewState,
  run: RunRecord,
  needs: ReadonlyArray<Pick<CrewAttention, "taskId">>,
): RunProgress => {
  const work = runWorkOf(state, run);
  const ended = run.state === "finished" || run.state === "stopped";
  // Its person's wait outranks how the run ended: a stopped run's built piece still waits on their
  // Accept, as its Needs you says. What waits beside an ended run is no more of it.
  const waits = ended
    ? needs.some((need) => need.taskId !== null && work.tasks.includes(need.taskId))
    : needs.length > 0;
  const progress = waits ? "waiting" : ended || run.state === "paused" ? run.state : "working";
  return { state: progress, done: work.done, total: work.counted.length };
};

const WORD_WAIT = 300_000;
const wordKey = (word: TaskProgressPayload) => `${word.taskId}/${word.take}`;
const newestWord = (
  older: TaskProgressPayload,
  newer: TaskProgressPayload,
): TaskProgressPayload => {
  const startedIn = older.startedIn ?? newer.startedIn;
  return {
    ...(older.seq > newer.seq ? older : newer),
    ...(startedIn === undefined ? {} : { startedIn }),
  };
};

export const sendTaskWord = (b: Builder, word: TaskProgressPayload): void => {
  if (word.take !== undefined) {
    const key = wordKey(word);
    const wake = b.state.wakes[wakeId(b.state.ownerId, "task-word", key)];
    const running = Object.values(b.state.effects).some(
      ({ payload }) =>
        payload.kind === "crew.taskProgress" && payload.afterExhaustion && wordKey(payload) === key,
    );
    if (wake?.word !== undefined || running) {
      b.arm(
        "task-word",
        key,
        wake?.dueAt ?? b.now + WORD_WAIT,
        { kind: "engine" },
        wake?.word === undefined ? word : newestWord(wake.word, word),
      );
      return;
    }
  }
  b.effect(word, word.taskId);
};

export const taskWordFailed = (
  b: Builder,
  { afterExhaustion: _retry, ...word }: TaskProgressPayload,
): void => {
  if (word.take === undefined) return;
  if (!Number.isSafeInteger(word.take) || word.take < 1) return;
  const key = wordKey(word);
  let latest: TaskProgressPayload = word;
  for (const [id, { payload }] of Object.entries(b.state.effects)) {
    if (payload.kind !== "crew.taskProgress" || wordKey(payload) !== key) continue;
    latest = newestWord(latest, payload);
    b.emit({
      _tag: "EffectOutcomeRecorded",
      effectId: EffectId.make(id),
      kind: payload.kind,
      outcome: { kind: "cut", reason: "The next Board update includes this progress." },
    });
  }
  const waiting = b.state.wakes[wakeId(b.state.ownerId, "task-word", key)]?.word;
  b.arm(
    "task-word",
    key,
    b.now + WORD_WAIT,
    { kind: "engine" },
    waiting === undefined ? latest : newestWord(latest, waiting),
  );
};

/**
 * The Board tasks the crew holds and how: its run's works while it has not ended; its start's waits,
 * getting its copies or up next, since HQ told that one works would believe it after a copy refused
 * it. A Board task one of a Mate's crews holds is that crew's to work. Last the take number the run
 * was begun with, where its brief had one.
 */
export const heldBoardTasks = (
  state: CrewState,
): ReadonlyArray<readonly [task: string, hold: CrewTaskHold, take?: number]> => {
  const working = runOn(state)?.from;
  const waiting: Array<readonly [{ task: string; take: number | undefined }, "waits"]> = [];
  // HQ can repeat a brief until it hears the start, even after the run ends.
  for (const word of [
    ...Object.values(state.effects).map((effect) => effect.payload),
    ...Object.values(state.wakes).map((wake) => wake.word),
  ]) {
    if (word?.kind !== "crew.taskProgress" || word.startedIn === undefined) continue;
    if (word.take === undefined && word.state !== "stopped") continue;
    if (working?.task === word.taskId && working.take === word.take) continue;
    waiting.push([{ task: word.taskId, take: word.take }, "waits"]);
  }
  return [
    ...waiting,
    [working, "works"] as const,
    [state.starting?.run.from, "waits"] as const,
    [state.upNext?.press.from, "waits"] as const,
  ].flatMap(([from, hold]) => {
    if (from?.task === undefined) return [];
    return [
      from.take === undefined
        ? ([from.task, hold] as const)
        : ([from.task, hold, from.take] as const),
    ];
  });
};

/**
 * HQ stopped the Board task or put it back on the Board: the crew holds it no more. A run that
 * works it is stopped as a person's Stop stops it, a start still getting its copies too; a start
 * up next for it is dropped, and the crew forgets any missed turn. A repeated stop changes nothing.
 * The crew drops unsent progress because it could stop the next take. A stop that names its take
 * leaves a hold of another one alone; a hold with no number is an older giving, which it ends.
 */
export const boardTaskStopped = (b: Builder, task: string, take?: number): void => {
  const ends = (held: { readonly take?: number | undefined }) =>
    take === undefined || held.take === undefined || held.take === take;
  const holds = (run: { readonly from?: CrewRunFrom | undefined } | null | undefined) =>
    run?.from?.task === task && ends(run.from);
  for (const [id, { kind, payload }] of Object.entries(b.state.effects)) {
    if (payload.kind !== "crew.taskProgress" || payload.taskId !== task || !ends(payload)) continue;
    const outcome = { kind: "cut", reason: "HQ ended the take" } as const;
    b.emit({ _tag: "EffectOutcomeRecorded", effectId: EffectId.make(id), kind, outcome });
  }
  for (const [id, wake] of Object.entries(b.state.wakes)) {
    if (wake.word?.taskId === task && ends(wake.word))
      b.emit({ _tag: "WakeCancelled", wakeId: WakeId.make(id), reason: "HQ ended the take" });
  }
  const starting = b.state.starting;
  if (starting != null && holds(starting.run)) clearStart(b, starting, "stop");
  const run = b.state.run;
  if (run != null && holds(run) && runOn(b.state) !== undefined) {
    stopRun(b, run.id);
  }
  const ended = b.state.run;
  if (ended != null && holds(ended) && runOn(b.state) === undefined && ended.takeEnded !== true) {
    b.emit({ _tag: "RunUpdated", set: { takeEnded: true } });
  }
  if (holds(b.state.upNext?.press)) {
    b.move({ type: "dropNext", matches: true });
  }
  if (holds(b.state.missedTurn)) b.emit({ _tag: "TurnMissed", missed: null });
};

/**
 * Tells HQ the progress of the run's Board task once it moved in this step: its state or either
 * count, against where the step began (a run new in this step always tells). A run for no task
 * tells nothing. Its `seq` is the crew log's head, which only rises, so HQ keeps the latest word
 * whatever order the words reach it in.
 */
export const tellTaskProgress = (
  b: Builder,
  before: CrewState,
  needsOf: (state: CrewState, now: number) => ReadonlyArray<CrewAttention>,
): void => {
  const run = b.state.run;
  const from = run?.from;
  const taskId = from?.task;
  if (run == null || from === undefined || taskId === undefined) return;
  // A word about a take HQ ended could reach the task's next take.
  if (run.takeEnded === true) return;
  const { input } = b.envelope;
  const wake = input._tag === "WakeFired" ? before.wakes[input.wakeId] : undefined;
  // An unattended task can start waiting on the person at the deadline, even if the wake fires later.
  const beforeAt = wake?.kind === "unattended" ? wake.dueAt - 1 : b.now;
  const now = runProgress(b.state, run, needsOf(b.state, b.now));
  const was =
    before.run?.id === run.id ? runProgress(before, before.run, needsOf(before, beforeAt)) : null;
  if (was !== null && was.state === now.state && was.done === now.done && was.total === now.total) {
    return;
  }
  // A run's first word also says where its task started: the conversation its card stands in.
  const started = was === null ? { startedIn: from.conversationId } : {};
  sendTaskWord(b, {
    kind: "crew.taskProgress",
    taskId,
    seq: b.state.headSeq,
    ...now,
    ...started,
    ...takeNamed(from.take),
  });
};

/** Both the Git read and the decision use the same scope for each integration tree. */
export const pieceLandings = (
  tasks: ReadonlyArray<PieceTask>,
): ReadonlyMap<string | null, ReadonlySet<string>> => {
  const byHost = new Map<string | null, Set<string>>();
  for (const task of tasks) {
    if (task.kind !== "landed") continue;
    const commits = byHost.get(task.host) ?? new Set<string>();
    commits.add(task.commit);
    byHost.set(task.host, commits);
  }
  return byHost;
};

/** How the run ended; `holding` counts pieces of work alone, as every surface counts them. */
export const decidePieceEnd = (
  tasks: ReadonlyArray<PieceTask>,
  integrations: ReadonlyArray<CrewPieceHead>,
  stopped = false,
): CrewRunEnd => {
  const holding = tasks.flatMap((task) =>
    (task.kind === "in-copy" || task.kind === "unfinished") && task.review !== true
      ? [{ task: task.task, copy: task.copy }]
      : [],
  );
  if (stopped || tasks.some((task) => task.kind === "unfinished")) {
    return { kind: "not-finished", holding };
  }
  const landed = pieceLandings(tasks);
  if (landed.size === 0) {
    return tasksLeft(tasks).length === 0 ? { kind: "no-draft" } : { kind: "not-finished", holding };
  }
  const [first, ...rest] = integrations;
  if (first === undefined || integrations.length !== landed.size) {
    return { kind: "not-finished", holding };
  }
  for (const [host, commits] of landed) {
    const verified = integrations.find(({ draft }) => draft.host === host);
    const checked = new Set(verified?.commits);
    if (checked.size !== commits.size || [...commits].some((commit) => !checked.has(commit))) {
      return { kind: "not-finished", holding };
    }
  }
  return { kind: "draft", drafts: [first.draft, ...rest.map(({ draft }) => draft)], holding };
};

/** A run in a Draft reports that Draft for the heads it handed there. */
const inDraft = (
  state: CrewState,
  run: RunRecord,
  end: Extract<CrewRunEnd, { readonly kind: "draft" }>,
): CrewRunEnd => {
  const { draft } = run;
  if (draft === undefined) return end;
  const [first, ...rest] = end.drafts;
  const named = (reported: CrewRunDraft): CrewRunDraft =>
    isPoolHost(state, reported.host)
      ? { ...reported, branch: draft.branch, number: draft.number }
      : reported;
  return { ...end, drafts: [named(first), ...rest.map(named)] };
};

/** The pool whose lease a builder's host is, `null` for a dev service. */
const poolOf = (state: CrewState, host: string): string | null =>
  builderHosts(state).get(host)?.pool ?? null;

const isPoolHost = (state: CrewState, host: string): boolean => poolOf(state, host) !== null;

const endRun = (
  b: Builder,
  run: RunRecord,
  tasks: ReadonlyArray<PieceTask>,
  end: CrewRunEnd,
  /** The branch of its own its work in no Draft went to (`shipRun`). */
  shippedTo?: string,
): void => {
  endCarryOns(b);
  reportRun(b, run, tasks, end, "finished", undefined, shippedTo);
};

/** Why a run whose landings its finish cannot verify cannot finish, and what ends it instead. */
export const FINISH_UNVERIFIABLE =
  "The code moved on since the crew's work went in, so the run can't finish: stop it instead, and its work is kept and reported.";

/**
 * Whether this finish's read of the branch heads cannot verify the run's landings, every piece
 * landed: the work moved since it landed (the Mate shipped it from the dev service, or a person
 * moved its branch), and no finish will verify it.
 */
export const finishUnverifiable = (b: Builder, run: RunRecord): boolean => {
  const input = b.envelope.input;
  const read = input._tag === "Press" || input._tag === "Tool" ? input.finishRead : undefined;
  if (run.handBack != null || (read !== undefined && read.runId !== run.id)) return false;
  const tasks = pieceTasks(b.state, run);
  const end = decidePieceEnd(tasks, read?.integrations ?? []);
  return end.kind === "not-finished" && tasksLeft(tasks).length === 0;
};

/**
 * The branch a finished run's work in no Draft goes to: its task's words and the moment it
 * started, so each run's is its own and reads as what it holds.
 */
const shipBranchOf = (run: Pick<RunRecord, "startedAt">, goal: string | undefined): string => {
  const words = (goal ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/gu, "");
  return `${words === "" ? "crew-work" : words}-${run.startedAt.toString(36)}`;
};

/**
 * Finishes the run, or first puts each builder's verified head where its Draft is opened from: for
 * a run in a Draft, the Draft's branch, a Draft that moved meanwhile followed once; for a run that
 * reports in no Draft, its branch of its own (`shipBranchOf`) for each dev service it landed on main
 * and each pool tree, so the Mate opens the Draft from that branch and never moves the dev service
 * the Mate's next crew builds on. It then finishes once they are there.
 */
export const finishRun = (b: Builder, run: RunRecord): "finished" | "handing-back" => {
  const finishing = runMove(runPhase(b.state), { type: "finish", push: false });
  if (finishing === "refused") throw wrongState(`the run is ${runOn(b.state)?.state ?? "none"}`);
  const input = b.envelope.input;
  const read = input._tag === "Press" || input._tag === "Tool" ? input.finishRead : undefined;
  if (read !== undefined && read.runId !== run.id) throw wrongState("that run is over");
  if (finishing === "stay") return "handing-back";
  const tasks = pieceTasks(b.state, run);
  const end = decidePieceEnd(tasks, read?.integrations ?? []);
  if (end.kind === "not-finished") {
    const left = tasksLeft(tasks);
    throw wrongState(
      left.length > 0
        ? `The crew still has work to finish: ${left.join(", ")}.`
        : FINISH_UNVERIFIABLE,
    );
  }
  clearDraftRows(b);
  const { draft } = run;
  const integrations = read?.integrations ?? [];
  if (draft === undefined) return shipRun(b, run, tasks, end, integrations);
  // A head whose landings the Draft holds already, handed as the run went, goes there no more.
  const handed = new Set(draft.handed);
  const toHand = integrations.filter(
    (verified) =>
      isPoolHost(b.state, verified.draft.host) &&
      !verified.commits.every((commit) => handed.has(commit)),
  );
  if (end.kind !== "draft" || toHand.length === 0) {
    b.move({ type: "finish", push: false });
    endRun(b, run, tasks, end);
    return "finished";
  }
  b.move({
    type: "finish",
    push: true,
    handBack: { hosts: toHand.map((verified) => verified.draft.host), integrations },
  });
  const title = draftTitle(draft, changesRead(b));
  const builders = builderHosts(b.state);
  for (const { draft: verified, commits } of toHand) {
    const { handle } = builders.get(verified.host)!;
    b.effect(
      {
        kind: "crew.tree.handBack",
        handle,
        host: verified.host,
        branch: draft.branch,
        head: verified.head,
        follow: { landed: commits.filter((commit) => !handed.has(commit)) },
      },
      handle,
      { handle, host: verified.host },
      { run: run.id, title },
    );
  }
  return "handing-back";
};

/**
 * A finishing run in no Draft: each dev service's verified head on main goes to its branch of its
 * own on origin first, and each pool tree's landings that branch lacks go there as a landing goes,
 * the branch followed where another tree moved it, where the run reports at all.
 */
const shipRun = (
  b: Builder,
  run: RunRecord,
  tasks: ReadonlyArray<PieceTask>,
  end: CrewRunEnd,
  integrations: ReadonlyArray<CrewPieceHead>,
): "finished" | "handing-back" => {
  const { branch, handed } = sharedBranch(b.state, run);
  const inBranch = new Set(handed);
  const toShip =
    end.kind !== "draft" || reportsTo(b.state, run) === undefined
      ? []
      : integrations.filter(({ draft: verified, commits }) =>
          isPoolHost(b.state, verified.host)
            ? commits.some((commit) => !inBranch.has(commit))
            : verified.branch === MAIN_BRANCH,
        );
  if (toShip.length === 0) {
    b.move({ type: "finish", push: false });
    endRun(b, run, tasks, onOwnBranch(b.state, run, end), run.branch?.name);
    return "finished";
  }
  b.move({
    type: "finish",
    push: true,
    handBack: { hosts: toShip.map((verified) => verified.draft.host), integrations },
  });
  const builders = builderHosts(b.state);
  for (const { draft: verified, commits } of toShip) {
    const { handle } = builders.get(verified.host)!;
    const landed = commits.filter((commit) => !inBranch.has(commit));
    b.effect(
      {
        kind: "crew.tree.handBack",
        handle,
        host: verified.host,
        branch,
        head: verified.head,
        ...(isPoolHost(b.state, verified.host) ? { follow: { landed } } : {}),
      },
      handle,
      { handle, host: verified.host },
      { run: run.id, title: branch },
    );
  }
  return "handing-back";
};

/**
 * A finishing run's head in no Draft put on its branch of its own answered: there, that tree's
 * work is on the branch (a pool tree's at the head it followed the branch to), and the run finishes
 * once every tree's is; refused, the finish stops with a row saying why, the work where it landed,
 * and Finish asks again.
 */
const shipped = (
  b: Builder,
  run: RunRecord,
  asked: ReturnType<typeof draftAsked<"crew.tree.handBack">>,
  answer: TreeHandBackAnswer,
): void => {
  if (run.handBack == null) return;
  const words = answer.kind === "followed" ? undefined : shipRefusalWords(answer, asked.branch);
  if (words !== undefined) {
    b.move({ type: "handBackFailed" });
    raiseDraftRow(b, "finish", asked, words);
    return;
  }
  // A pool tree's push followed a branch another tree moved: the branch stands at that head.
  const at = answer.kind === "followed" ? answer.head : asked.head;
  const integrations = run.handBack.integrations.map((verified) =>
    verified.draft.host === asked.host
      ? { ...verified, draft: { ...verified.draft, branch: asked.branch, head: at } }
      : verified,
  );
  finishPush(
    b,
    run,
    asked,
    integrations,
    asked.follow === undefined ? undefined : pushedTo(b.state, run, asked, at),
  );
};

const finishPush = (
  b: Builder,
  run: RunRecord,
  asked: ReturnType<typeof draftAsked<"crew.tree.handBack">>,
  integrations: ReadonlyArray<CrewPieceHead>,
  branch?: RunRecord["branch"],
): void => {
  const hosts = run.handBack!.hosts.filter((host) => host !== asked.host);
  if (hosts.length > 0) {
    b.move({ type: "handBackOk", result: "partial", handBack: { hosts, integrations }, branch });
    return;
  }
  const tasks = pieceTasks(b.state, run);
  const end = decidePieceEnd(tasks, integrations);
  const to = b.move({
    type: "handBackOk",
    result: end.kind === "draft" ? "complete" : "changed",
    branch,
  });
  if (to !== "none" || end.kind !== "draft") return;
  if (run.draft !== undefined) return endRun(b, run, tasks, inDraft(b.state, run, end));
  const ended = b.state.run!;
  endRun(b, ended, tasks, onOwnBranch(b.state, ended, end), asked.branch);
};

/** A run's branch of its own once a pool tree's landings went there at `head`. */
const pushedTo = (
  state: CrewState,
  run: RunRecord,
  asked: ReturnType<typeof draftAsked<"crew.tree.handBack">>,
  head: string,
): NonNullable<RunRecord["branch"]> => ({
  name: asked.branch,
  head,
  handed: [...new Set([...sharedBranch(state, run).handed, ...(asked.follow?.landed ?? [])])],
});

/**
 * A finished run in no Draft names its branch of its own once for its pool trees, which share it:
 * at the head the crew last put there, from the tree standing there.
 */
const onOwnBranch = (state: CrewState, run: RunRecord, end: CrewRunEnd): CrewRunEnd => {
  const own = run.branch;
  if (end.kind !== "draft" || run.draft !== undefined || own === undefined) return end;
  const pool = end.drafts.filter(({ host }) => isPoolHost(state, host));
  const [first, ...rest] = end.drafts.filter(({ host }) => !isPoolHost(state, host));
  const at = pool.find(({ host }) => state.hosts[host]?.integration?.head === own.head) ?? pool[0];
  if (at === undefined) return end;
  return {
    ...end,
    drafts: [
      { ...at, branch: own.name, head: own.head },
      ...(first === undefined ? [] : [first, ...rest]),
    ],
  };
};

/**
 * Where a run's landing stands now: in the run's Draft once handed there, or in a run's branch of
 * its own; on a pool builder's own tree the Draft lacks it from (its next run in the Draft hands it
 * there, `owedAtStart`); else in the dev service's tree it landed in.
 */
const landedPlace = (
  state: CrewState,
  run: RunRecord,
  piece: Extract<PieceTask, { readonly kind: "landed" }>,
): CrewLandedPlace => {
  const { draft } = run;
  if (draft?.handed?.includes(piece.commit) === true) {
    return { kind: "draft", number: draft.number, branch: draft.branch };
  }
  if (draft === undefined && run.branch?.handed.includes(piece.commit) === true) {
    return { kind: "tree", host: piece.host, branch: run.branch.name };
  }
  const builder = piece.host === null ? undefined : builderHosts(state).get(piece.host);
  if (draft !== undefined && builder !== undefined && builder.pool !== null) {
    return { kind: "copy", copy: builder.displayName, number: draft.number };
  }
  const branch =
    piece.host === null ? null : (state.hosts[piece.host]?.integration?.branch ?? null);
  return { kind: "tree", host: piece.host, branch };
};

/**
 * A pending effect that is a run's report, its `run-end` card: the other turns the crew sends to
 * no crewmate (a builder's Draft, a copy's ask of the Mate) carry no run's hand-over.
 */
export const isRunReport = (pending: PendingEffect): boolean => {
  const payload = pending.payload as CrewEffectPayload;
  return (
    payload.kind === "crew.deliver" &&
    payload.handle === null &&
    payload.command._tag === "Send" &&
    payload.command.card?.kind === "run-end"
  );
};

/**
 * Where the crew's ended run is in its hand-over to the conversation it reports to: its report is
 * still on its way (`telling`), or the report queued a run there (`shipping`), in which the Mate
 * ships what the crew landed and may move the dev services it landed on; `null` with neither, and
 * while the crew works (`isAtWork`). The Mate's crews take turns over those dev services, so a
 * crew's turn ends once its hand-over did: the layer asks the engine whether the `shipping` run
 * still runs.
 */
export const handOver = (
  state: Pick<CrewState, "run" | "starting" | "effects">,
):
  | { readonly kind: "telling" }
  | { readonly kind: "shipping"; readonly conversationId: ConversationId; readonly runId: RunId }
  | null => {
  if (state.run === null || isAtWork(state)) return null;
  if (state.run.reportOwed || Object.values(state.effects).some(isRunReport))
    return { kind: "telling" };
  const reported = state.run.reported;
  return reported === undefined ? null : { kind: "shipping", ...reported };
};

/** The report went: the run it queued there is the one its hand-over waits on (`handOver`). */
export const reportQueued = (b: Builder, to: ConversationId, runId: RunId | undefined): void => {
  const run = b.state.run;
  if (run === null || runId === undefined) return;
  b.emit({ _tag: "RunUpdated", set: { reported: { conversationId: to, runId } } });
};

/**
 * A run a crew-run card started tells the card's conversation once, as it ends, which of its
 * tasks landed and what ends the piece, as the person who started it, by command.
 * The ending happens once per run, and the delivery's receipt holds it to one across a restart.
 * Never to a conversation of the crew's own: the crew tracks every turn it sends a crewmate.
 */
/**
 * A piece of a stopped run that lands afterwards (the person's Accept) tells the run's conversation
 * again, with what landed now: the stop's report said nothing of it, and the Mate reads the newest
 * report to know what to put in a Draft.
 */
export const reportLateLanding = (b: Builder, task: TaskRecord): void => {
  const run = b.state.run;
  if (run === null || run.state !== "stopped") return;
  if (!runTasks(b.state, run).some(({ id }) => id === task.id)) return;
  const tasks = pieceTasks(b.state, run);
  issueReport(b);
  reportRun(b, run, tasks, decidePieceEnd(tasks, [], true), "stopped");
  if (b.report) sendReport(b, run, b.report);
  delete b.report;
};

/** The conversation a run reports to when it ends: its card's, never the crew's own; else none. */
const reportsTo = (state: CrewState, run: RunRecord): ConversationId | undefined => {
  const to = run.from?.conversationId;
  return to === undefined ||
    to === state.ownerId ||
    membersInOrder(state).some((member) => member.conversationId === to)
    ? undefined
    : to;
};

/**
 * The crew's own message to its Mate: a turn in that conversation, drawn as the crew's card; a
 * question joins the turn the Mate is at where that takes it (`into`, `askJoins`). One
 * about the run's Draft names it (`about`, its number): the Mate's turn on it works on that Draft.
 */
const tellMate = (
  b: Builder,
  to: ConversationId,
  {
    text,
    card,
    into,
  }: { readonly text: string; readonly card: CrewCard; readonly into?: CrewAskInto },
  principal: Principal,
  about?: number,
  shown: ReadonlyArray<ChatAttachment> = [],
): void => {
  b.effect(
    {
      kind: "crew.deliver",
      conversationId: to,
      handle: null,
      command: {
        _tag: "Send",
        text,
        card,
        principal,
        ...(about === undefined ? {} : { about }),
        ...(shown.length === 0 ? {} : { attachments: shown }),
        ...(into === undefined ? {} : { into }),
      },
      principal,
    },
    to,
  );
};

/**
 * The Mate's conversation a crewmate's ask of the Mate goes to: the one its run reports to while a
 * run is on, else the one a builder's own piece hands to. None (a run no card's conversation
 * started): its question goes the lead's and the person's way.
 */
const mateConversationOf = (state: CrewState, task: TaskRecord): ConversationId | undefined => {
  const run = runOn(state);
  if (run !== undefined) return reportsTo(state, run);
  return handsOver(state, task) ? task.handTo : undefined;
};

/** The crew knows the Mate's conversation a question of this piece goes to. */
export const mateAskable = (state: CrewState, task: TaskRecord): boolean =>
  mateConversationOf(state, task) !== undefined;

/**
 * A crewmate's question only its Mate can answer (a file or a tool closed to it, or what its copy
 * lacks of the platform) is told once to the Mate's conversation, in its turn there, for whom the
 * crewmate works: the Mate gives it and answers with `crew_answer`; neither the lead nor the person
 * is asked. Nothing goes where no conversation of the Mate's is known
 * (`mateAskable`).
 */
export const askMate = (
  b: Builder,
  task: TaskRecord,
  member: MemberRecord,
  question: string,
  /** The pictures the question is about. */
  shown: ReadonlyArray<ChatAttachment>,
): void => {
  const to = mateConversationOf(b.state, task);
  if (to === undefined) return;
  const principal = dispatchPrincipal(b.state, task);
  const sent = crewMateAsk({
    ...crewNameOf(b.state),
    taskId: task.id,
    number: task.number,
    title: task.title,
    handle: member.handle,
    builder: member.displayName,
    host: member.host,
    question,
  });
  tellMate(b, to, sent, principal, undefined, shown);
};

/**
 * Puts the lead's own question of the platform to the Mate's conversation the crew's run reports
 * to, over or not (a lead still answers after its run's end), which answers it with a message to
 * the lead; false where no such conversation is known.
 */
export const leadAsksMate = (
  b: Builder,
  lead: MemberRecord,
  question: string,
  shown: ReadonlyArray<ChatAttachment>,
): boolean => {
  const { run } = b.state;
  const to = run === null ? undefined : reportsTo(b.state, run);
  if (run === null || to === undefined) return false;
  const sent = crewLeadMateAsk({
    ...crewNameOf(b.state),
    handle: lead.handle,
    lead: lead.displayName,
    question,
  });
  tellMate(b, to, sent, withAsker(crewAs(run), leadAsker(b)), undefined, shown);
  return true;
};

/** The pool of each reported host that is a lease of one, by host; a dev service is absent. */
const leasedHosts = (
  state: CrewState,
  drafts: ReadonlyArray<CrewRunDraft>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    drafts.flatMap(({ host }) => {
      const pool = poolOf(state, host);
      return pool === null ? [] : [[host, pool]];
    }),
  );

/** What each of the run's readers found: its verdict and its report, on the piece they are about. */
const reviewsFound = (state: CrewState, run: RunRecord): ReadonlyArray<CrewFoundReview> =>
  tasksInOrder(state).flatMap((task) => {
    if (task.runId !== run.id || state.members[task.owner]?.kind !== "reader") return [];
    const on = reviewedWorkOf(state, task)?.task;
    const found = [task.verdict?.note, task.report?.summary].map((words) => words?.trim() ?? "");
    if (task.verdict === undefined && found.every((words) => words === "")) return [];
    return [
      {
        number: (on ?? task).number,
        title: (on ?? task).title,
        reader: state.members[task.owner]?.displayName ?? `@${task.owner}`,
        verdict: task.verdict?.verdict ?? null,
        found: found.filter((words) => words !== "").join(" "),
        earlier:
          on !== undefined && task.verdict !== undefined && verdictOn(task, on) === undefined,
      },
    ];
  });

/** Where the time of the run's built pieces went (`PieceTime`), added up. */
const runTook = (state: CrewState, run: RunRecord): { readonly took?: CrewRunTook } => {
  const pieces = tasksOfRun(state, run).flatMap((task) =>
    state.members[task.owner]?.kind === "writer" && task.took !== undefined && task.took.rounds > 0
      ? [task.took]
      : [],
  );
  if (pieces.length === 0) return {};
  const sum = (part: keyof PieceTime) => pieces.reduce((all, took) => all + took[part], 0);
  return {
    took: {
      pieces: pieces.length,
      rounds: sum("rounds"),
      building: formatCrewDuration(sum("building")),
      again: formatCrewDuration(sum("again")),
      waiting: formatCrewDuration(sum("waiting")),
    },
  };
};

const reportRun = (
  b: Builder,
  run: RunRecord,
  tasks: ReadonlyArray<PieceTask>,
  end: CrewRunEnd,
  ended: "finished" | "stopped",
  why?: RunStopWhy,
  shippedTo?: string,
): void => {
  const to = reportsTo(b.state, run);
  if (to === undefined) return;
  const landed = tasks.flatMap((task) => (task.kind === "landed" ? [task.task] : []));
  const places = tasks.flatMap((task) =>
    task.kind === "landed" ? [{ task: task.task, place: landedPlace(b.state, run, task) }] : [],
  );
  const sent = crewRunReport({
    run: run.id,
    ...(run.ask === undefined ? {} : { ask: run.ask }),
    ...(run.from?.task === undefined ? {} : { task: { id: run.from.task, ...briefOf(b.state) } }),
    crew: crewIdOfOwner(b.state.ownerId),
    ...crewNameOf(b.state),
    ...goalOf(b.state),
    ...(why === undefined ? {} : { why }),
    ...(shippedTo === undefined ? {} : { shippedTo }),
    // Only a finish speaks for the run: a stop's report says what the person stopped.
    ...(ended === "finished" && run.summary !== undefined ? { summary: run.summary } : {}),
    ...(end.kind === "draft" ? { pools: leasedHosts(b.state, end.drafts) } : {}),
    reviews: reviewsFound(b.state, run),
    ...runTook(b.state, run),
    // A finish names what it leaves in its lead's words; a stop loses what its lead never got.
    ...(ended === "finished"
      ? {}
      : {
          left: runTasks(b.state, run).flatMap((task) =>
            run.leftGiven?.[task.id] === undefined ? leftoversOf(b.state, task) : [],
          ),
        }),
    refused: refusalsOf(b.state, run),
    ended,
    end,
    landed,
    places,
  });
  const principal = withAsker(crewAs(run), askerOver(run, tasksOfRun(b.state, run)));
  b.report = { to, sent, principal };
};

/** The Mate hands over what a run in a Draft landed there: its turn works on that Draft. */
const sendReport = (
  b: Builder,
  run: RunRecord,
  { to, sent, principal }: NonNullable<Builder["report"]>,
): void => tellMate(b, to, sent, principal, run.draft?.number);

/** A run's report waits for the copies its end asked back, until its stored deadline at most. */
export const followReport = (b: Builder): void => {
  const run = b.state.run;
  if (!run) return;
  if (b.report) {
    const pending = Object.entries(b.state.effects);
    const copies = membersInOrder(b.state).flatMap((member) => {
      const release = pending.find(
        ([, effect]) =>
          effect.payload.kind === "crew.copy.release" &&
          effect.handle === member.handle &&
          effect.host === member.host &&
          (effect.payload.lease?.id ?? null) === member.leaseId,
      );
      return release ? [{ ref: release[0], handle: member.handle, name: member.displayName }] : [];
    });
    if (!copies.length) {
      return sendReport(b, run, b.report);
    }
    b.emit({
      _tag: "RunUpdated",
      set: { reportOwed: { ...b.report, copies, deadline: b.now + 120_000 } },
    });
  }
  const owed = b.state.run?.reportOwed;
  if (!owed) return;
  if (b.now < owed.deadline && owed.copies.some((copy) => copy.answer === undefined)) {
    b.arm("run-report", run.id, owed.deadline, { kind: "engine" });
  } else issueReport(b);
};

export const issueReport = (b: Builder): void => {
  const run = b.state.run;
  const owed = run?.reportOwed;
  if (!run || !owed) return;
  b.cancel("run-report", run.id, "The crew has finished its report.");
  b.emit({ _tag: "RunUpdated", set: { reportOwed: null } });
  if (run.reported || Object.values(b.state.effects).some(isRunReport)) return;
  const paragraphs = [owed.sent.text];
  for (const { handle, name, ref, answer } of owed.copies) {
    if (answer === "") continue;
    paragraphs.push(
      answer ??
        `The crew has not heard whether ${name}'s copy was given back. Check its current state before doing anything with it.`,
    );
    const member = b.state.members[handle];
    if (
      answer === undefined &&
      member?.lane?.state === "releasing" &&
      member.leaseId &&
      member.host &&
      b.state.effects[ref]
    ) {
      const retained = {
        run: run.id,
        ref: EffectId.make(ref),
        host: member.host,
        leaseId: member.leaseId,
      };
      b.emit({ _tag: "CrewmateUpdated", handle, set: { lane: { ...member.lane, retained } } });
    }
    if (answer && member && retainedCopy(member, run.id)?.ref === ref) {
      paragraphs.push(
        `Once its work is safe, call crew_return_copy with crew="${crewIdOfOwner(b.state.ownerId)}", run="${run.id}", handle="${handle}" and ref="${ref}". The crew will ask for that copy back again.`,
      );
    }
  }
  if (
    paragraphs.length > 1 ||
    owed.sent.card.runEnd?.end.kind === "draft" ||
    owed.sent.card.runEnd?.landed.length
  )
    paragraphs.push(
      "Before shipping, check whether this conversation already put the work into a Draft. Use that Draft if it did. If a head changed, leave it alone and say what changed. Never discard work to free a copy.",
    );
  sendReport(b, run, { ...owed, sent: { ...owed.sent, text: paragraphs.join("\n\n") } });
};

/**
 * The crew is starting: a copy is still coming or being set up, or a run waits for its Draft's
 * trees. A copy that failed is not waited for; its row says why.
 */
export const crewStarting = (state: CrewState): boolean =>
  (state.starting !== null &&
    // A start that waits on the Mate alone (`holdForMate`) lets its conversation go: the Mate is
    // asked there.
    state.starting.hosts.some(
      (host) => !(state.starting?.held ?? []).some((each) => each.host === host),
    )) ||
  membersInOrder(state).some(
    (member) => member.lane?.state === "creating" || member.lane?.state === "setting-up",
  );

/**
 * The conversation a press set the crew up from waits while the crew starts: what the person
 * writes there queues until its copies are ready, so the Mate's next turn sees the crew as it
 * stands. Never a conversation of the crew's own.
 */
export const holdWhileStarting = (b: Builder, from: CrewRunFrom | undefined): void => {
  if (from === undefined || b.state.holding !== null || !crewStarting(b.state)) return;
  const to = ConversationId.make(from.conversationId);
  const ours = membersInOrder(b.state).some((member) => member.conversationId === to);
  if (to === b.state.ownerId || ours) return;
  b.emit({ _tag: "HoldUpdated", holding: to });
  holdDelivery(b, to, true);
};

/** The crew started (every copy ready or failed, the run's trees placed): its hold lifts. */
export const releaseOnceStarted = (b: Builder): void => {
  const to = b.state.holding;
  if (to === null || crewStarting(b.state)) return;
  b.emit({ _tag: "HoldUpdated", holding: null });
  holdDelivery(b, to, false);
};

const holdDelivery = (b: Builder, to: ConversationId, held: boolean): void => {
  const principal: Principal = { kind: "engine" };
  b.effect(
    {
      kind: "crew.deliver",
      conversationId: to,
      handle: null,
      command: { _tag: "Hold", held },
      principal,
    },
    to,
  );
};
