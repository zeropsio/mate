/**
 * The crew feed's frame from the crew owner's state: pure, state plus the facts the crew does not
 * own (the Mate's logins by name, its dev services, memory counts, the live context gauge, what
 * *Deliver* sent) in, a {@link CrewSnapshot} out, at a gapless revision.
 *
 * Wire rules it keeps: the lead first, then the crew home's order; `readOnly` is
 * `kind !== "writer"` and exactly such a crewmate has no lane and no app; `jobVersion` is
 * `promptVersions.current.job`; a crewmate's open task is the one it works on and its queued
 * tasks come oldest first. A crewmate talks in one conversation, so `currentThreadId` repeats its
 * `conversationId`, `stints` is empty and `sessions` says how many sessions it has had and why the
 * last one opened. The board is bounded: each crewmate's finished work beyond its newest few is
 * paged through `crew.taskPage`.
 *
 * @module crew/engine/project
 */
import {
  CREW_FINISHED_TASK_STATES,
  crewIdOfOwner,
  ThreadId,
  type CrewAttention,
  type CrewCheck,
  type CrewDevHost,
  type CrewLaneState,
  type CrewLanding,
  type CrewLogin,
  type CrewOperation,
  type CrewRun,
  type CrewRunStarting,
  type CrewSnapshot,
  type CrewTask,
  type CrewTaskPage,
  type CrewTaskPageInput,
  type CrewTint,
  type Crewmate,
} from "@t3tools/contracts";
import { crewTints } from "@t3tools/shared/crewHome";
import * as DateTime from "effect/DateTime";

import { CREW_OFF_SNAPSHOT } from "../crewSnapshot.ts";
import { laneBranch } from "../crewLanes.ts";
import { crewAccept, UNATTENDED_MS } from "./decide.land.ts";
import {
  dependencyWait,
  followRowHost,
  isCopyRow,
  isDraftRow,
  landsVerdict,
  leftStanding,
  leftUnfinished,
  reviewWithLead,
  stopWithLead,
  type LandsRead,
} from "./decide.run.ts";
import { attemptsOf, INDEX_LOCK } from "./decide.step.ts";
import { pieceStands } from "./pieceStands.ts";
import { crewProgressOf, crewPulseOf, crewSaidOf, crewTurnsOf } from "./pulse.ts";
import { runPhase } from "./runPhase.ts";
import { runWorkOf } from "./runWork.ts";
import { landingsToRead } from "./shipReads.ts";
import {
  upNextKey,
  agentRefused,
  hostFrozen,
  isOpenTask,
  leadAnswers,
  copyBeingRemoved,
  isCopyUnreadRow,
  isDeliveryRow,
  crewWorkTitle,
  plannedFor,
  plannedTitle,
  leadOf,
  loginHold,
  membersInOrder,
  earlyReviewKey,
  leadReplyKey,
  questionKey,
  reviewKey,
  runLands,
  runningRun,
  reviewUnderWay,
  reviewsUnderWay,
  shownStateOf,
  tasksInOrder,
  fullestUsage,
  isAtWork,
  isWorking,
  personStopped,
  waitsSilently,
  type AttentionRecord,
  type CrewState,
  type MemberRecord,
  type StartingRun,
  type TaskRecord,
  accepted,
} from "./state.ts";

/** What the crew does not own but its frame shows. */
export interface CrewView {
  /** The Mate's crews, in their order: the feed of each names them all. */
  readonly crews: ReadonlyArray<string>;
  /** The crews removed that still keep a copy (`keepsCopy`). */
  readonly crewsKept?: ReadonlyArray<string>;
  /** The clock at this frame, for how long a question or a task has waited. */
  readonly nowMs: number;
  /** When the crew's log began (`crewEpochOf`): a client compares it before the sequence. */
  readonly epoch: number;
  /** A crewmate's login as the section names it, by handle. */
  readonly logins: Readonly<Record<string, CrewLogin>>;
  /** The dev services this Mate mounts: whether each reaches a database, `null` until read. */
  readonly devHosts: Readonly<Record<string, boolean | null>>;
  /** Each crewmate's memory: its entries and its unfiled lessons. */
  readonly memory: Readonly<Record<string, { readonly entries: number; readonly unfiled: number }>>;
  /** A crewmate's live context against its window, from the gauge. */
  readonly context: Readonly<Record<string, { readonly tokens: number; readonly window: number }>>;
  /** The builders' branches and the Mate's changes as last read (`landsVerdict`); none yet. */
  readonly lands?: LandsRead;
  /** The crew whose turn a start up next waits out, by its name (`turnHolder`); none unknown. */
  readonly behind?: string;
  /**
   * The effects the Mate's update holds back now, of every owner (`MateUpdateDrain.held`): a
   * crewmate whose delivery is among them waits for the update. None while no update holds any.
   */
  readonly heldForUpdate?: ReadonlyArray<string>;
}

/** A crewmate's finished tasks the board keeps; older ones page through `crew.taskPage`. */
const FINISHED_ON_BOARD = 20;
const TASK_PAGE_DEFAULT = 20;
const DEFAULT_CONTEXT_WINDOW = 200_000;

const iso = (millis: number): string => DateTime.formatIso(DateTime.makeUnsafe(millis));

const firstLines = (text: string, count: number): string =>
  text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, count)
    .join("\n");

/**
 * What the Mate last read of a landed task's own landing commit on the copy's origin: whether it
 * went out, and on which branch; `undefined` while that commit was never read, which claims
 * nothing either way.
 */
const shipReadOf = (task: TaskRecord): NonNullable<TaskRecord["shipRead"]> | undefined =>
  task.state !== "landed" ||
  task.landedCommit === null ||
  task.shipRead?.commit !== task.landedCommit
    ? undefined
    : task.shipRead;

/** Whether a landed task's landing went out, as `shipReadOf` read it. */
const shipped = (task: TaskRecord): boolean | undefined => shipReadOf(task)?.shipped;

/**
 * A check as its frame carries it: a failed one with the line its output ended on, which the
 * person is told, any other with none. The whole tail went out with every piece on every frame,
 * and landed work's build output made a long crew's frame 0.94 MB (2026-12-24).
 */
const checkShown = (check: CrewCheck): CrewCheck => ({
  state: check.state,
  output:
    check.state === "failed"
      ? (check.output
          .split("\n")
          .map((line) => line.trim())
          .findLast((line) => line.length > 0) ?? "")
      : "",
});

/** The branch a landed task's landing went out on, where it went out. */
const deliveredOn = (task: TaskRecord): { readonly deliveredOn?: string } => {
  const read = shipReadOf(task);
  return read?.shipped === true && read.on !== undefined ? { deliveredOn: read.on } : {};
};

const devHostsOf = (view: CrewView): ReadonlyArray<CrewDevHost> =>
  Object.entries(view.devHosts)
    .map(([host, database]) => ({ host, database }))
    .toSorted((a, b) => a.host.localeCompare(b.host));

const laneState = (
  state: CrewState,
  member: MemberRecord,
  open: TaskRecord | undefined,
): { readonly state: CrewLaneState; readonly detail: string | null } => {
  const lane = member.lane!;
  // A copy being given back, or kept for its work, still stands where it is until it goes.
  if (lane.state === "unheld") return { state: "unheld", detail: null };
  if (
    lane.state === "creating" ||
    lane.state === "setting-up" ||
    lane.state === "failed" ||
    lane.state === "waiting"
  ) {
    return { state: lane.state, detail: lane.detail };
  }
  if (hostFrozen(state, member.host)) return { state: "frozen", detail: null };
  if (lane.state === "missing") return { state: "missing", detail: null };
  if (open?.wait?.on === "conflict") return { state: "conflicts", detail: null };
  return { state: "ready", detail: null };
};

/** The lead's turn running now is the one it was woken into for `task`. */
const leadServes = (state: CrewState, task: TaskRecord): boolean =>
  state.lead.serving?.taskId === task.id && leadOf(state)?.active != null;

/** That turn is for its review of the version built now, early or not; not to hear of its progress. */
const leadJudgesNow = (state: CrewState, task: TaskRecord): boolean =>
  leadServes(state, task) &&
  [reviewKey(task), earlyReviewKey(task)].includes(state.lead.serving?.key ?? "");

const toTask = (
  state: CrewState,
  task: TaskRecord,
  needs: ReadonlyArray<CrewAttention>,
  held?: ReadonlyArray<string>,
): CrewTask => {
  const stats = state.members[task.owner]?.lane?.stats ?? null;
  const standing = pieceStands(state, task, needs, held);
  const accept = crewAccept(state, task);
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    owner: task.owner,
    state: shownStateOf(task),
    standing,
    source: task.source,
    createdBy: task.createdBy,
    ...(task.pressId === undefined ? {} : { pressId: task.pressId }),
    createdAt: iso(task.createdAt),
    dependsOn: task.dependsOn,
    fresh: task.fresh,
    brief: task.card.brief,
    doneWhen: task.card.doneWhen,
    note: task.card.note,
    attempts: attemptsOf(task),
    reason:
      task.state === "rework" || task.state === "parked" || task.state === "discarded"
        ? (task.wait?.reason ?? null)
        : null,
    question: task.state === "blocked" ? (task.report?.question ?? null) : null,
    ...(task.state === "parked" && stopWithLead(state, task) ? { withLead: true as const } : {}),
    ...(task.state === "blocked" && task.report?.needs === "mate"
      ? { waitsFor: "mate" as const }
      : {}),
    ...(waitsSilently(task) ? { waitsForWord: true as const } : {}),
    waitingOn: task.state === "waiting-on-you" ? (task.wait?.paths ?? []) : [],
    diffStat:
      isOpenTask(task.state) && stats !== null && stats.ahead > 0
        ? { insertions: stats.insertions, deletions: stats.deletions }
        : null,
    // Only a review's report is read, as its reviewer's notes on the piece it reviews.
    report: task.reviews === undefined ? null : (task.report?.summary ?? null),
    check:
      task.check === null
        ? null
        : {
            ...checkShown(task.check),
            // It came to its check with its last move.
            ...(task.state === "checking" ? { startedAt: iso(task.updatedAt) } : {}),
          },
    review: reviewShown(task),
    version: task.version?.number ?? 0,
    accept,
    landedCommit: task.landedCommit,
    landedAt: task.state === "landed" && task.landedAt !== null ? iso(task.landedAt) : null,
    delivered: shipped(task) === true,
    ...deliveredOn(task),
    ...(task.acceptedAt === undefined ? {} : { acceptedAt: iso(task.acceptedAt) }),
    ...(task.handTo === undefined ? {} : { direct: true as const }),
    ...(task.answered === undefined
      ? {}
      : {
          answered: {
            question: task.answered.question,
            answer: task.answered.answer,
            at: iso(task.answered.at),
          },
        }),
    ...attemptStart(task),
    ...(task.reviews === undefined ? {} : { reviews: task.reviews }),
    ...(task.verdict === undefined
      ? {}
      : {
          verdict: {
            verdict: task.verdict.verdict,
            note: task.verdict.note,
            ...(task.verdict.version === undefined ? {} : { version: task.verdict.version }),
            // One given before its time was kept: a reported review's last move is its verdict's.
            ...(task.verdict.at !== undefined
              ? { at: iso(task.verdict.at) }
              : task.state === "reviewed"
                ? { at: iso(task.updatedAt) }
                : {}),
          },
        }),
    ...(accept !== null && "not" in accept && accept.not === "reviewers"
      ? { reviewing: [...new Set(reviewsUnderWay(state, task).map((review) => review.owner))] }
      : {}),
    ...(task.state === "review" && (standing === "lead-reviews" || leadJudgesNow(state, task))
      ? { leadAtIt: leadJudgesNow(state, task) }
      : {}),
  };
};

/** Its last verdict; an accept only of the version it is at, as one of another says nothing of it. */
const reviewShown = (task: TaskRecord): CrewTask["review"] => {
  if (task.review === null) return null;
  const { verdict, note, by } = task.review;
  return verdict === "accept" && task.version !== undefined && !accepted(task)
    ? null
    : { verdict, note, by };
};

/** When its first attempt started and when its latest did, where an attempt started. */
const attemptStart = (task: TaskRecord): Pick<CrewTask, "begunAt" | "startedAt"> => {
  const row = task.attemptRows?.findLast((attempt) => attempt.attempt === task.counters.attempt);
  if (row === undefined) return {};
  const first = task.attemptRows?.[0] ?? row;
  return { begunAt: iso(first.startedAt), startedAt: iso(row.startedAt) };
};

/** A question's offered answers, on its row; nothing where it offers none. */
const choicesOf = (choices: ReadonlyArray<string> | undefined): Pick<CrewAttention, "choices"> =>
  choices === undefined || choices.length === 0 ? {} : { choices };

/**
 * The run the person stopped settles what its pieces asked: a crewmate's question, a piece stopped
 * mid-way or sent back, a review waited on. Only a built piece still waits on them, for its Accept.
 */
const settledByStop = (state: CrewState, task: TaskRecord): boolean =>
  state.run?.state === "stopped" &&
  task.runId !== null &&
  task.state !== "ready" &&
  task.state !== "waiting-on-you";

/** Why a piece waits on its crewmate's copy that failed, in the copy's own words. */
const copyNotSetUpWords = (detail: string | null): string =>
  detail === null || detail.trim() === ""
    ? "its copy isn't set up"
    : `its copy isn't set up (${detail.trim()})`;

/**
 * A piece whose crewmate its login holds (`loginHold`): it goes on once the hold lifts, which the
 * login's own row says, so it raises no row of its own for a turn the hold stopped.
 */
const heldOwner = (state: CrewState, task: TaskRecord): boolean => {
  const login = state.members[task.owner]?.login;
  return login !== undefined && loginHold(state, login) !== null;
};

/** One *Needs you* row per task that needs the person, in board order. */
const taskAttention = (
  state: CrewState,
  task: TaskRecord,
  nowMs: number,
): CrewAttention | undefined => {
  if (settledByStop(state, task)) return undefined;
  const row = (
    kind: CrewAttention["kind"],
    fields: Partial<Pick<CrewAttention, "text" | "paths" | "at">> = {},
  ): CrewAttention => ({
    id: `${kind}:${task.id}`,
    kind,
    handle: task.owner,
    taskId: task.id,
    text: fields.text ?? null,
    paths: fields.paths ?? [],
    host: null,
    at: fields.at ?? iso(task.updatedAt),
  });
  const wait = task.wait;
  switch (task.state) {
    case "blocked":
      // Asked of the Mate, it waits on nobody here: the Mate gives its copy what it needs.
      if (task.report?.needs === "mate") return undefined;
      // The lead takes the question first; the person sees it only once the lead passes it on.
      return leadAnswers(state) && state.lead.escalated[questionKey(task)] === undefined
        ? undefined
        : {
            ...row("question", { text: task.report?.question ?? null }),
            replyKey: questionKey(task),
            ...choicesOf(task.report?.choices),
          };
    case "ready": {
      // What its builder changes now is reported again: an Accept is refused meanwhile (`landHold`).
      if (isWorking(state, task.owner)) return undefined;
      // The person accepted it: it lands by itself once its hold clears.
      const accept = crewAccept(state, task);
      if (accept && "not" in accept && accept.not === "accepted") return undefined;
      // Its run lands it by itself once nothing holds it, unless only another press moves it on.
      const run = runningRun(state);
      return run !== undefined && runLands(run, task) && state.heldLandings[task.id] !== INDEX_LOCK
        ? undefined
        : row("ready-to-land");
    }
    case "waiting-on-you":
      return row("landing-wait", { paths: wait?.paths ?? [] });
    case "parked": {
      // Its lead has it first (`stopWithLead`): the person is asked once the lead could not move it.
      if (stopWithLead(state, task)) return undefined;
      // A step of its way that failed for good: its row continues it from that step.
      const failed = state.attention.find(
        (entry) => entry.taskId === task.id && entry.operation?.redo !== undefined,
      );
      const operation = failed === undefined ? undefined : operationOf(state, failed);
      return {
        ...row("parked", { text: wait?.reason ?? null }),
        ...(operation === undefined ? {} : { operation }),
        ...(agentRefused(state, task) ? { agentRefused: true as const } : {}),
      };
    }
    case "rework":
      // A running run hands a piece sent back to its builder itself (`carryOn`), whatever sent it
      // back: nobody is asked, and one that keeps failing stops for its lead (`stopWithLead`).
      if (runningRun(state) !== undefined || heldOwner(state, task)) return undefined;
      if (wait?.on === "conflict") return row("conflict", { paths: wait.paths });
      if (wait?.on === "review") return row("sent-back", { text: wait.reason });
      if (wait?.on === "check-failed") {
        const last = (task.check?.output ?? "").trimEnd().split("\n").at(-1)?.trim();
        return row("check-failed", { text: last === undefined || last === "" ? null : last });
      }
      return undefined;
    case "working": {
      // Its queue waits behind it: after a few idle minutes the person sees why. In a run it may
      // wait for another piece, whose landing starts it: the person is asked once nobody works. One
      // a person stopped waits on a person from that moment.
      const stopped = task.midway;
      if (
        runningRun(state) !== undefined &&
        waitsSilently(task) &&
        membersInOrder(state).some((member) => isWorking(state, member.handle))
      )
        return undefined;
      if (stopped !== null && personStopped(task))
        return row("stalled", { text: stopped.why, at: iso(stopped.since) });
      return stopped === null || nowMs - stopped.since < UNATTENDED_MS || heldOwner(state, task)
        ? undefined
        : row("stalled", { text: stopped.why, at: iso(stopped.since) });
    }
    case "review": {
      // The lead waits for a review it planned (`reviewUnderWay`): that review's own row says what
      // holds it (its question to you, its plan to start), never a second need here.
      // In a run its lead judges it in its turn, however long that takes (`reviewWithLead`).
      return leadServes(state, task) ||
        reviewWithLead(state, task) ||
        reviewUnderWay(state, task) ||
        nowMs - task.updatedAt < UNATTENDED_MS
        ? undefined
        : row("review-wait");
    }
    case "queued": {
      // A dependency that was dropped holds it for good. One that stopped, or a piece to review
      // that stopped, only holds it until that piece goes on: the stopped piece's own row is the
      // one problem, never a second here (a writer's refused model read as the reviewer's too).
      const dependencyGone = task.dependsOn.some((id) => state.tasks[id]?.state === "discarded");
      if (dependencyGone) return row("dependency-gone");
      const elsewhere = task.dependsOn.find(
        (id) => dependencyWait(state, id, task.owner) === "draft-run",
      );
      if (elsewhere !== undefined) {
        return row("dependency-elsewhere", { text: state.tasks[elsewhere]?.title ?? null });
      }
      // Its copy could not be made or set up: it waits for *Try again* to make it again.
      const copy = state.members[task.owner]?.lane;
      if (copy?.state === "failed") {
        return row("cant-start", { text: copyNotSetUpWords(copy.detail) });
      }
      return task.cantStart === null
        ? undefined
        : row("cant-start", { text: task.cantStart.text, at: iso(task.cantStart.at) });
    }
    default:
      return undefined;
  }
};

/** The lead's rows: its own questions, and its plan while tasks wait as proposed. */
const leadAttention = (
  state: CrewState,
  tasks: ReadonlyArray<TaskRecord>,
): ReadonlyArray<CrewAttention> => {
  const lead = leadOf(state)?.handle ?? null;
  const row = (
    id: string,
    kind: CrewAttention["kind"],
    handle: string | null,
    text: string | null,
    at: number,
  ): CrewAttention => ({
    id,
    kind,
    handle,
    taskId: null,
    text,
    paths: [],
    host: null,
    at: iso(at),
  });
  const proposed = tasks.filter((task) => task.state === "proposed");
  // A stopped run's questions are settled by its stop, as its pieces' are (`settledByStop`).
  const questions = state.run?.state === "stopped" ? [] : Object.entries(state.lead.questions);
  return [
    ...questions.map(([handle, question]) => ({
      ...row(`question:${handle}`, "question", handle, question.text, question.at),
      replyKey: leadReplyKey(state, handle),
      ...choicesOf(question.choices),
    })),
    ...(proposed.length === 0
      ? []
      : [
          row(
            `plan:${lead ?? "crew"}`,
            "plan",
            lead,
            null,
            Math.max(...proposed.map((task) => task.createdAt)),
          ),
        ]),
  ];
};

/** The operation a row stands for, in the shape V1's operations take. */
const operationOf = (state: CrewState, entry: AttentionRecord): CrewOperation | undefined => {
  const facts = entry.operation;
  if (facts === undefined) return undefined;
  const member = entry.handle === null ? undefined : state.members[entry.handle];
  return {
    id: entry.id,
    crew: state.ownerId.replace(/^crew\//u, ""),
    handle: entry.handle ?? "",
    taskId: entry.taskId,
    kind: facts.kind,
    stage: facts.stage,
    confirmedStage: facts.confirmedStage,
    status: facts.status,
    startedBy: facts.startedBy,
    resumeState: facts.resumeState,
    targets: {
      host: member?.host ?? null,
      path: null,
      ref: null,
      threadId: member?.conversationId ?? null,
      commandId: null,
      attempt: facts.attempt,
    },
    result: null,
    detail: entry.text,
    startedAt: iso(entry.at),
    updatedAt: iso(entry.at),
  };
};

/**
 * One row per login that holds its crewmates (`loginHold`), never one per crewmate or per piece: the
 * login, when it lifts, how full its plan is and the run's stop it reached (none: its plan refused a
 * turn), and every crewmate it holds, in the crew's order. Since when: its first refusal, or the
 * reading that holds it.
 */
const limitAttention = (state: CrewState): ReadonlyArray<CrewAttention> => {
  const members = membersInOrder(state);
  const refusals = state.attention.filter((entry) => entry.limit !== undefined);
  const logins = new Set([
    ...members.map((member) => member.login),
    ...refusals.map((entry) => entry.limit!.login),
  ]);
  return [...logins].flatMap((login): ReadonlyArray<CrewAttention> => {
    const hold = loginHold(state, login);
    if (hold === null) return [];
    const refused = refusals.filter((entry) => entry.limit!.login === login);
    const handles = members
      .filter(
        (member) =>
          member.login === login || refused.some((entry) => entry.handle === member.handle),
      )
      .map((member) => member.handle);
    const since =
      hold.kind === "plan"
        ? Math.min(...refused.map((entry) => entry.at))
        : (state.usage[login]?.at ?? state.run?.startedAt ?? 0);
    return [
      {
        id: `usage-limit:${login}`,
        kind: "usage-limit",
        handle: handles[0] ?? null,
        taskId: null,
        // A usage limit's words are the client's, from its facts.
        text: null,
        limit: {
          login,
          resetsAt: hold.resetsAt === null ? null : iso(hold.resetsAt),
          ...(hold.kind === "stop" ? { percent: hold.percent, stop: hold.stop } : {}),
          handles,
        },
        paths: [],
        host: null,
        at: iso(since),
      },
    ];
  });
};

/** Rows the crew raised itself: an effect that failed for good, a copy gone, a redeploy unread. */
const crewAttention = (state: CrewState): ReadonlyArray<CrewAttention> => [
  ...membersInOrder(state)
    .filter((member) => member.lane?.state === "missing")
    .map((member): CrewAttention => ({
      id: `copy-missing:${member.handle}`,
      kind: "copy-missing",
      handle: member.handle,
      taskId: null,
      text: null,
      paths: [],
      host: member.host,
      at: iso(member.session.startedAt),
    })),
  ...limitAttention(state),
  // A refusal at a plan's limit is its login's row (`limitAttention`).
  ...state.attention
    .filter(
      (entry) =>
        entry.operation?.row !== false &&
        entry.withMate !== true &&
        entry.limit === undefined &&
        entry.kept === undefined,
    )
    .map((entry): CrewAttention => ({
      id: entry.id,
      kind: entry.id.startsWith("deploy-unreadable:")
        ? "deploy-unreadable"
        : followRowHost(entry.id) !== undefined
          ? "draft-follow-refused"
          : isDraftRow(entry.id)
            ? "draft-refused"
            : isCopyRow(entry.id)
              ? "draft-copy-behind"
              : isDeliveryRow(state, entry.id)
                ? "delivery-failed"
                : "interrupted",
      ...(entry.operation === undefined ? {} : { operation: operationOf(state, entry)! }),
      handle: entry.handle,
      taskId: entry.taskId,
      text: entry.text,
      ...(entry.ask === undefined ? {} : { ask: entry.ask }),
      ...(entry.unshipped === undefined ? {} : { unshipped: entry.unshipped }),
      ...(entry.redeliver === undefined && !isCopyUnreadRow(entry.id)
        ? {}
        : { retry: true as const }),
      paths: [],
      host: entry.id.startsWith("deploy-unreadable:")
        ? entry.id.slice("deploy-unreadable:".length)
        : null,
      at: iso(entry.at),
    })),
];

/**
 * The copies kept as their crewmates left, applied or not: the crew waits for none of them, so
 * they are no need of its run (`crewNeedsYou`). One being dropped is not asked about again.
 */
const keptCopies = (state: CrewState): Pick<CrewSnapshot, "copiesKept"> => {
  const copies = state.attention.flatMap(({ id, handle, at, kept }) =>
    kept === undefined || handle === null || copyBeingRemoved(state, handle)
      ? []
      : [
          {
            id,
            handle,
            displayName: kept.displayName,
            host: kept.host,
            files: kept.files,
            commits: kept.commits ?? 0,
            ...(kept.commits === null ? { commitsUnread: true as const } : {}),
            at: iso(at),
          },
        ],
  );
  return copies.length === 0 ? {} : { copiesKept: copies };
};

const toCrewmate = (
  state: CrewState,
  member: MemberRecord,
  tasks: ReadonlyArray<TaskRecord>,
  view: CrewView,
  tint: CrewTint,
): Crewmate => {
  const own = tasks.filter((task) => task.owner === member.handle);
  const open = own.find((task) => isOpenTask(task.state));
  const readOnly = member.kind !== "writer";
  const lastCheck = own.findLast((task) => task.check !== null);
  const context = view.context[member.handle];
  const briefVersion = state.applied?.briefVersion ?? 1;
  const seat = state.applied?.definition.members.find((spec) => spec.handle === member.handle);
  const part = readOnly || seat?.pinned !== true ? undefined : (seat.pool ?? seat.host);
  return {
    handle: member.handle,
    displayName: member.displayName,
    tint,
    kind: member.kind,
    jobFirstLine: member.jobFirstLine,
    jobVersion: member.jobVersion,
    promptVersions: {
      running: member.session.running,
      current: { brief: briefVersion, job: member.jobVersion },
    },
    login: view.logins[member.handle] ?? { id: member.login, label: member.login },
    model: member.model,
    effort: member.effort,
    persona: seat?.persona ?? null,
    readOnly,
    host: readOnly ? null : member.host,
    ...(part === undefined ? {} : { part }),
    currentThreadId: ThreadId.make(member.conversationId),
    stints: [],
    conversationId: member.conversationId,
    sessions: { count: member.session.count, lastReason: member.session.lastReason },
    context:
      context === undefined
        ? null
        : { tokens: context.tokens, window: context.window || DEFAULT_CONTEXT_WINDOW },
    compactions: member.session.compactions,
    memory: view.memory[member.handle] ?? { entries: 0, unfiled: 0 },
    openTaskId: open?.id ?? null,
    queuedTaskIds: own.filter((task) => task.state === "queued").map((task) => task.id),
    lane:
      readOnly || member.lane === null
        ? null
        : {
            branch: laneBranch({ crew: crewIdOfOwner(state.ownerId), handle: member.handle }),
            ahead: member.lane.stats?.ahead ?? 0,
            insertions: member.lane.stats?.insertions ?? 0,
            deletions: member.lane.stats?.deletions ?? 0,
            dirty: member.lane.stats?.dirty ?? false,
            check: lastCheck?.check == null ? null : checkShown(lastCheck.check),
            ...laneState(state, member, open),
            ...(member.lane.startedAt === undefined
              ? {}
              : { startedAt: iso(member.lane.startedAt) }),
            ...(member.lane.stoodAt === undefined ? {} : { stoodAt: iso(member.lane.stoodAt) }),
          },
    ...(member.claimLapsed == null
      ? {}
      : { claimLapsed: { host: member.claimLapsed.host, at: iso(member.claimLapsed.at) } }),
    ...(member.showFailure == null ? {} : { showFailure: member.showFailure }),
    ...((view.heldForUpdate ?? []).some((effectId) => {
      const held = state.effects[effectId];
      return held?.kind === "crew.deliver" && held.handle === member.handle;
    })
      ? { heldForUpdate: true as const }
      : {}),
    app: readOnly
      ? null
      : {
          // One its crewmate runs itself runs, a run command or not.
          state:
            member.app === "running" ? "running" : member.runCommand === null ? "none" : member.app,
          port: member.crewPort,
          url: null,
          ...(typeof member.appFailure === "string" ? { failure: member.appFailure } : {}),
        },
  };
};

const toRun = (state: CrewState): CrewRun | null => {
  const run = state.run;
  if (run === null) return null;
  const usage = fullestUsage(state);
  return {
    id: run.id,
    // Only the frame says `finishing`. A refused push lets the same run continue.
    state: runPhase(state) === "wrapping-up" ? "finishing" : run.state,
    reason: run.reason,
    reasonDetail: run.reasonDetail,
    startedBy: run.startedBy,
    startedAt: iso(run.startedAt),
    ...(run.ask === undefined ? {} : { ask: run.ask }),
    ...(run.from === undefined ? {} : { from: run.from }),
    ...(run.draft === undefined
      ? {}
      : {
          draft: { number: run.draft.number, branch: run.draft.branch },
        }),
    ...(run.lands === undefined ? {} : { lands: run.lands }),
    // The time kept and since when it counts on: the same at every read of one step, so reading a
    // step again while a turn runs publishes no frame.
    elapsedMs: run.keptMs,
    countingFrom: run.since === null ? null : iso(run.since),
    ...(run.state === "paused" && run.pausedAt != null ? { pausedAt: iso(run.pausedAt) } : {}),
    spentUsd: run.spentUsd,
    usagePercent: usage?.percent ?? null,
    ...(usage === null ? {} : { usageLogin: usage.login }),
    options: run.options,
  };
};

/**
 * The board as the frame carries it: everything open, everything of the run, and each crewmate's
 * newest finished.
 */
const boardTasks = (state: CrewState): ReadonlyArray<TaskRecord> => {
  const tasks = tasksInOrder(state);
  const kept = new Set<string>();
  const finishedBy = new Map<string, number>();
  for (const task of tasks.toReversed()) {
    if (
      !CREW_FINISHED_TASK_STATES.has(task.state) ||
      (state.run !== null && task.runId === state.run.id)
    ) {
      kept.add(task.id);
      continue;
    }
    const count = finishedBy.get(task.owner) ?? 0;
    if (count < FINISHED_ON_BOARD) kept.add(task.id);
    finishedBy.set(task.owner, count + 1);
  }
  return tasks.filter((task) => kept.has(task.id));
};

/** A frame's content, its revision aside: a commit that changes nothing shown moves no frame. */
export const crewFrameContent = (frame: CrewSnapshot): string => {
  const { seq: _seq, revision: _revision, ...shown } = frame;
  return JSON.stringify(shown);
};

/**
 * The frame to publish after `published`, or none when it shows nothing new. A frame whose showing
 * moved at a step a frame already stands at (the published one, or `latest`, the unpublished frame
 * of a step that showed nothing new, which a client subscribing meanwhile starts from) comes with
 * its view moved past both, so a client that takes only newer frames takes it.
 */
export const nextCrewFrame = (
  published: CrewSnapshot,
  frame: CrewSnapshot,
  latest: CrewSnapshot = published,
): CrewSnapshot | null => {
  if (crewFrameContent(published) === crewFrameContent(frame)) return null;
  const now = frame.revision;
  if (now === undefined) return frame;
  const viewAt = (other: CrewSnapshot): number | undefined =>
    other.revision !== undefined &&
    other.revision.epoch === now.epoch &&
    other.revision.seq === now.seq
      ? (other.revision.view ?? 0)
      : undefined;
  const seen = [viewAt(published), viewAt(latest)].filter((view) => view !== undefined);
  if (seen.length === 0) return frame;
  return { ...frame, revision: { ...now, view: Math.max(...seen) + 1 } };
};

/**
 * Which wait of several the crew names first, on every surface: what holds the most of its work.
 * A kind not here comes after them, in board order.
 */
const WAIT_ORDER: ReadonlyArray<CrewAttention["kind"]> = [
  "usage-limit",
  "plan",
  "question",
  "show-on-dev",
  "ready-to-land",
  "review-wait",
  "landing-wait",
];

const byWait = (rows: ReadonlyArray<CrewAttention>): ReadonlyArray<CrewAttention> => {
  const rank = (row: CrewAttention): number => {
    const at = WAIT_ORDER.indexOf(row.kind);
    return at === -1 ? WAIT_ORDER.length : at;
  };
  return rows.toSorted((a, b) => rank(a) - rank(b));
};

/**
 * What the crew waits on its person for at `nowMs`, one row each, what it waits for first first
 * (`WAIT_ORDER`): its tasks', its lead's, its dev-address claims', its own; with none of these, a running run its lead left
 * standing (`leftStanding`: with nothing planned, or with pieces nothing moves) or with all landed
 * and unfinished (`leftUnfinished`). The frame's *Needs you* and the run's progress on its Board
 * task (`runProgress`) both read this list, so the Board never says a crew is at work while the
 * menu says it waits on you.
 */
export const crewNeedsYou = (state: CrewState, nowMs: number): ReadonlyArray<CrewAttention> => {
  const all = tasksInOrder(state);
  const needs: ReadonlyArray<CrewAttention> = byWait([
    ...all.flatMap((task) => taskAttention(state, task, nowMs) ?? []),
    ...leadAttention(state, all),
    ...Object.entries(state.claims)
      .filter(([, claim]) => claim.state === "requested")
      .map(([host, claim]): CrewAttention => ({
        id: `show-on-dev:${host}`,
        kind: "show-on-dev",
        handle: claim.handle,
        taskId: null,
        text: claim.reason,
        paths: [],
        host,
        at: iso(claim.requestedAt),
      })),
    ...crewAttention(state),
  ]);
  if (needs.length > 0) return needs;
  // With nothing else waiting on the person, a run its lead left standing, or with everything
  // landed and unfinished, does: the lead's last words, which the person answers, or the run ends.
  const stands = leftStanding(state);
  const unfinished = stands === undefined ? leftUnfinished(state) : undefined;
  const left = stands ?? unfinished;
  if (left === undefined) return needs;
  const kind =
    stands === undefined
      ? "finish-left"
      : stands.kind === "plan"
        ? "nothing-planned"
        : "stands-still";
  const note = left.lead?.lastNote?.text.trim() ?? "";
  return [
    {
      id: `${kind}:${left.lead?.handle ?? "crew"}`,
      kind,
      handle: left.lead?.handle ?? null,
      taskId: null,
      text: note === "" ? null : note,
      paths: [],
      host: null,
      ...(unfinished?.run.finishRefused === true ? { unverified: true as const } : {}),
      ...(left.lead === undefined ? {} : { replyKey: leadReplyKey(state, left.lead.handle) }),
      at: iso(left.at),
    },
  ];
};

/** Whether the crew runs, how far its run is, and its crewmates' newest finished words. */
const pulseOf = (
  state: CrewState,
  view: CrewView,
  needs: ReadonlyArray<CrewAttention>,
): Pick<CrewSnapshot, "pulse" | "turns" | "progress" | "said"> => {
  const pulse = crewPulseOf(state, {
    needs,
    held: view.heldForUpdate ?? [],
    behind: view.behind,
  });
  const progress = crewProgressOf(state, needs);
  const said = crewSaidOf(state);
  return {
    ...(pulse === undefined
      ? { turns: crewTurnsOf(state).map((member) => member.handle) }
      : { pulse }),
    ...(progress === undefined ? {} : { progress }),
    ...(said === undefined ? {} : { said }),
  };
};

export const crewSnapshotOf = (state: CrewState, view: CrewView): CrewSnapshot => {
  const revision = { epoch: view.epoch, seq: state.headSeq };
  const applied = state.applied;
  const crewId = crewIdOfOwner(state.ownerId);
  // A start on the lead's plan is called by it, as its run will be.
  const waitsOn =
    state.upNext === null
      ? undefined
      : (state.upNext.press.goal ?? plannedTitle(plannedFor(state, state.upNext.press)));
  const upNextKeyNow = state.upNext === null ? undefined : upNextKey(state.upNext);
  const upNext =
    state.upNext === null
      ? {}
      : {
          upNext: {
            at: iso(state.upNext.at),
            ...(waitsOn === undefined ? {} : { task: waitsOn }),
            ...(state.upNext.press.from === undefined ? {} : { from: state.upNext.press.from }),
            ...(state.upNext.press.ask === undefined ? {} : { ask: state.upNext.press.ask }),
            ...(state.upNext.press.draft === undefined
              ? {}
              : { draft: { number: state.upNext.press.draft.number } }),
            ...(view.behind === undefined ? {} : { behind: view.behind }),
            ...(upNextKeyNow === undefined ? {} : { key: upNextKeyNow }),
          },
        };
  const missed = state.missedTurn;
  const missedTurn =
    missed === null
      ? {}
      : {
          missedTurn: {
            at: iso(missed.at),
            ...(missed.why === undefined ? {} : { why: missed.why }),
            ...(missed.ask === undefined ? {} : { ask: missed.ask }),
            ...(missed.from === undefined ? {} : { from: missed.from }),
          },
        };
  const crewsKept = view.crewsKept?.length ? { crewsKept: view.crewsKept } : {};
  if (applied === null) {
    return {
      ...CREW_OFF_SNAPSHOT,
      crewId,
      crews: view.crews,
      status: "none",
      seq: state.headSeq,
      turns: [],
      revision,
      devHosts: devHostsOf(view),
      ...keptCopies(state),
      ...crewsKept,
      lastError: state.lastError?.text ?? null,
    };
  }
  const tasks = boardTasks(state);
  const all = tasksInOrder(state);
  const members = membersInOrder(state);
  const tints = crewTints(members);
  const needs = crewNeedsYou(state, view.nowMs);
  return {
    crewId,
    crews: view.crews,
    ...upNext,
    ...missedTurn,
    status: "applied",
    seq: state.headSeq,
    revision,
    crew: {
      name: applied.definition.name,
      briefTitle: crewWorkTitle(state),
      briefVersion: applied.briefVersion,
      briefExcerpt: firstLines(applied.definition.brief.text, 2),
      ...(applied.createdAt === undefined ? {} : { createdAt: iso(applied.createdAt) }),
      ...(applied.definition.ask === undefined ? {} : { ask: applied.definition.ask }),
      ...(applied.definition.leadAsksFirst === true ? { leadAsksFirst: true } : {}),
    },
    crewmates: members.map((member) =>
      toCrewmate(state, member, all, view, tints.get(member.handle)!),
    ),
    hosts: Object.entries(state.hosts)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([host, record]) => {
        const claim = state.claims[host];
        return {
          host,
          integration: record.integration,
          crewPorts: record.crewPorts,
          served:
            record.served.by === "crewmate" &&
            (claim?.state !== "held" || claim.handle !== record.served.handle)
              ? { by: "unknown" }
              : record.served,
          claim: {
            state: claim?.state ?? "none",
            handle: claim?.handle ?? null,
            grantWaiting: claim?.grantWaiting ?? false,
            ...(claim?.requestId === undefined ? {} : { requestId: claim.requestId }),
            ...(claim?.refusal === undefined ? {} : { refusal: claim.refusal }),
          },
        };
      }),
    board: { tasks: tasks.map((task) => toTask(state, task, needs, view.heldForUpdate)) },
    phase: runPhase(state),
    open: isAtWork(state),
    run: toRun(state),
    ...(state.run === null ? {} : { work: runWorkOf(state, state.run) }),
    ...(state.starting === null ? {} : { starting: startingOf(state, state.starting) }),
    attention: needs,
    ...keptCopies(state),
    ...crewsKept,
    ...pulseOf(state, view, needs),
    operations: state.attention.flatMap((entry) => operationOf(state, entry) ?? []),
    devHosts: devHostsOf(view),
    landedNotDelivered: all.filter((task) => shipped(task) === false).length,
    landedUnread: [...landingsToRead(state, view.nowMs).values()]
      .flat()
      .filter((task) => shipped(task) === undefined).length,
    ...(view.lands === undefined ? {} : { landing: landingOf(state, view.lands) }),
    lastError: state.lastError?.text ?? null,
  };
};

/** Where a run started now in no Draft lands, by the start's own verdict. */
const landingOf = (state: CrewState, read: LandsRead): CrewLanding => {
  const verdict = landsVerdict(state, read);
  return { hosts: [...verdict.lands], refusal: verdict.refusal };
};

/** A run waiting for its copies, as the card that started it reads it. */
const startingOf = (state: CrewState, starting: StartingRun): CrewRunStarting => {
  const { run } = starting;
  const coming = membersInOrder(state).filter(
    (member) =>
      member.pool !== null &&
      ((member.host === null && member.lane?.state === "creating") ||
        member.lane?.state === "releasing"),
  ).length;
  const held = starting.held ?? [];
  return {
    run: run.id,
    ...(run.ask === undefined ? {} : { ask: run.ask }),
    ...(run.draft === undefined ? {} : { draft: { number: run.draft.number } }),
    ...(run.from?.task === undefined ? {} : { task: run.from.task }),
    waiting: starting.hosts.length + coming,
    ...(held.length === 0 ? {} : { held: held.map(({ handle, text }) => ({ handle, text })) }),
  };
};

/**
 * A crewmate's finished work, newest first, before a cursor: what the board no longer carries.
 * The cursor is the last task's `#N`, opaque to the client.
 */
export const crewTaskPage = (state: CrewState, input: CrewTaskPageInput): CrewTaskPage => {
  const before = input.before === null ? Number.POSITIVE_INFINITY : Number(input.before);
  const limit = input.limit ?? TASK_PAGE_DEFAULT;
  const finished = tasksInOrder(state)
    .filter((task) => task.owner === input.handle && CREW_FINISHED_TASK_STATES.has(task.state))
    .filter((task) => task.number < before)
    .toReversed();
  const page = finished.slice(0, limit);
  return {
    tasks: page.map((task) => toTask(state, task, [])),
    next: finished.length > limit ? String(page.at(-1)!.number) : null,
  };
};
