/**
 * The Board's task rows (docs/architecture/project-board.md §2): each of an application's tasks in
 * its lane, with its state, its people and its history, from HQ's tasks and what the Board reads
 * beside them (`BoardFacts`). The work door's `boardRows` reads those facts from their owners.
 */
import { changeRoutePath } from "@t3tools/shared/hqChanges";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { taskWorkKey } from "@t3tools/shared/hqWork";

import { pullRequestName } from "../../../zerops/phaseWords.ts";
import { lineChangeKey } from "../../../zerops/projectFlow.ts";
import { changeNumberLabel } from "../../../zerops/standingTable.ts";
import {
  countRecent,
  isEndedLane,
  RECENT_SHOWN,
  workLane,
  type Lane,
} from "../../../zerops/work/boardLane.ts";
import { originOf, personWords, type BoardNames } from "../../../zerops/work/boardOrigin.ts";
import {
  costWords,
  endedWords,
  pullRequestLink,
  releasedStatus,
  shortAge,
  taskConversationRoute,
  taskStatusWords,
  taskWorkChange,
  workedWords,
  type ReleaseStanding,
  type TaskStatus,
} from "../../../zerops/work/taskStatus.ts";
import {
  answeredByItsMate,
  recordStatus,
  taskInHand,
  taskWorkStep,
} from "../../../zerops/work/taskWork.ts";
import { workLiveSince } from "../stageStanding.ts";
import type { WORK_ASK_PRESSES } from "../../../zerops/work/workStep.ts";
import { rowStateView, taskRowState, type RowWho } from "../../../zerops/work/rowState.ts";
import type { BoardWait } from "../boardWaits.ts";
import type { Board, BoardEvent, BoardHolder, BoardNeed, BoardRow, BoardTaskRef } from "./index.ts";

/**
 * A task's work, as the Board links it: its change in Mate (`taskWorkChange`), else its pull
 * request on GitHub where it has nothing else. A pull request HQ names beside a change is that
 * change's on GitHub (`pullRequestLink`), never its work.
 */
function changeLink(task: HqAppTask, context: BoardFacts): BoardRow["change"] {
  const change = taskWorkChange(task);
  if (change === null) {
    if (task.pullRequest === null) return null;
    const label = pullRequestName(task.pullRequest);
    return { label, said: label, href: task.pullRequest.url, external: true };
  }
  const key = lineChangeKey({ repository: change.repo, number: change.number });
  return {
    label: context.changeLabels?.get(key) ?? changeNumberLabel(change.number, undefined),
    said: `#${String(change.number)}`,
    href: changeRoutePath(context.appId ?? "", change.repo, change.number),
    external: false,
    work: { repo: change.repo, number: change.number },
  };
}

/**
 * Where a live task stands, with what HQ's navigation says of it (a stop taken, a question), and a
 * merged one with where its change stands in production; merged while HQ has not answered that.
 */
function liveStatus(
  task: HqAppTask,
  live: HqNavigationMateTask | undefined,
  released: ((task: HqAppTask) => ReleaseStanding | undefined) | undefined,
): TaskStatus {
  if (live?.stopping === true || task.state === "stopping") return "stopping";
  if (live?.waiting === true) return "waiting";
  const status = recordStatus(task);
  return releasedStatus(status, released?.(task) ?? "merged") ?? status;
}

/** What the Board reads besides HQ's tasks: the names it says and what HQ's navigation says now. */
export interface BoardFacts extends BoardNames {
  readonly appId?: string;
  /** What navigation says of the tasks the pool is on now, by id. */
  readonly live?: ReadonlyMap<string, HqNavigationMateTask>;
  /** Numbered labels from HQ's standing, keyed by repository and number. */
  readonly changeLabels?: ReadonlyMap<string, string>;
  /**
   * Where a merged task's change stands in production (`useReleaseStanding`); `undefined`, or
   * none given: merged, claiming nothing about production.
   */
  readonly released?: (task: HqAppTask) => ReleaseStanding | undefined;
  /** Whether every change of a merged task runs on the stage (`useStageStanding`). */
  readonly onStage?: (task: HqAppTask) => boolean;
  /**
   * An automated Mate takes the Board's queued tasks in their order: a queued row says its place
   * in line. `false`: none does, there is no line, and a queued task waits for someone to take it.
   */
  readonly inLine?: boolean;
  readonly answers?: ReadonlyArray<BoardWait> | undefined;
  readonly waitingTasks?: ReadonlySet<string> | undefined;
  /** HQ's Work asks of the reader, by Work key (`workAsksOf`): a task's is its own Work's key's. */
  readonly asks?: ReadonlyMap<string, { readonly kind: keyof typeof WORK_ASK_PRESSES }> | undefined;
  /** Whether a Mate works now, as the menu draws its face; none: not known, and no task is answered. */
  readonly working?: (projectId: string) => boolean;
  /** Whether the reader may mark a task done, by its id (`BoardTaskOffer.done`); none: they may not. */
  readonly mayMarkDone?: (taskId: string) => boolean;
  /** Whether a Mate opens for the reader, as HQ says it (`shownMateVisibilityAtom`); none: it does not. */
  readonly mateOpens?: (projectId: string) => boolean;
}

const nobody = () => undefined;

/** Who has a task: the person who took it, else the pool's Mate HQ handed it to. */
function holderOf(task: HqAppTask, context: BoardFacts): BoardHolder | null {
  const taker = task.taker;
  if (taker?.kind === "person")
    return {
      kind: "person",
      userId: taker.userId,
      name: personWords(taker.userId, context),
      called: (context.personName ?? nobody)(taker.userId) ?? null,
      projectId: taker.mateProjectId,
      mate: (context.mateName ?? nobody)(taker.mateProjectId) ?? null,
    };
  if (taker?.kind === "pool")
    return {
      kind: "pool",
      projectId: taker.mateProjectId,
      name: task.mate?.projectId === taker.mateProjectId ? task.mate.name : null,
    };
  return task.mate === null
    ? null
    : { kind: "pool", projectId: task.mate.projectId, name: task.mate.name };
}

/** "Sol · 12m": whose, and how long or when; either alone where the other is not known. */
const whoWords = (name: string | null, time: string): string =>
  [name, time === "—" ? null : time].filter((part) => part !== null).join(" · ");

/** The person a task waits on, by their Zerops user id: the reader's name is theirs, said "you" by the view. */
function personWho(userId: string, context: BoardNames): RowWho {
  return { kind: "person", person: { id: userId, name: personWords(userId, context) } };
}

/** Whom a person's put names where no person put it: its putter's role. */
const A_PERSON: RowWho = { kind: "role", words: "a person" };

/**
 * The person a task waits on, as the Board knows it: the putter to drop a need that broke; the
 * reader where HQ asks them its question (`waits`), else its putter; a taken task's taker while
 * its crew waits on an answer. `null`: it waits on nobody.
 */
function waitsOnOf(
  task: HqAppTask,
  status: TaskStatus,
  broken: boolean,
  waits: boolean,
  holder: BoardHolder | null,
  context: BoardFacts,
): RowWho | null {
  const source = task.source;
  const putter = source?.kind === "conversation" || source?.kind === "board" ? source.putBy : null;
  if (broken) return putter === null ? A_PERSON : personWho(putter, context);
  if (status === "waiting") {
    if (waits && context.viewerId !== undefined) return personWho(context.viewerId, context);
    return putter === null || putter === context.viewerId ? A_PERSON : personWho(putter, context);
  }
  if (
    (status === "taken" || status === "working") &&
    holder?.kind === "person" &&
    task.progress?.state === "waiting"
  )
    return personWho(holder.userId, context);
  return null;
}

/**
 * The Board's rows from HQ's tasks of the application, as of `nowMs`, each in its lane: a live
 * pool task's cost, time and state from HQ's navigation (`context.live`), so they move as each
 * report lands without the Board read again; a taken task's time since it was taken.
 */
export function boardRowsOf(
  tasks: ReadonlyArray<HqAppTask>,
  nowMs: number,
  context: BoardFacts,
): Board {
  const lanes: Record<Lane, Array<BoardRow>> = {
    queued: [],
    progress: [],
    review: [],
    merged: [],
    live: [],
    history: [],
  };
  const live = context.live ?? new Map<string, HqNavigationMateTask>();
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const waiters = waitersOf(tasks, byId);
  const answers = new Map(context.answers?.map((wait) => [wait.taskId, wait]));
  const inHand = new Map<string, string | null>();
  const inHandOf = (projectId: string) => {
    if (!inHand.has(projectId)) inHand.set(projectId, taskInHand(tasks, projectId));
    return inHand.get(projectId);
  };
  for (const task of tasks) {
    const now = live.get(task.id);
    const status = liveStatus(task, now, context.released);
    const linkedStanding =
      status === "review" || status === "failed"
        ? task.work?.state === "checked" || task.work?.state === "making"
          ? task.work.state
          : undefined
        : undefined;
    const needs = needsOf(task, byId);
    const broken = status === "held" ? needs.filter((need) => need.state === "broken") : [];
    // A held task whose need broke waits on a person: drop that need, or stop the task.
    const holder = holderOf(task, context);
    const change = changeLink(task, context);
    const briefQueued = nextOnItsMate(task);
    const atWork =
      holder?.kind === "pool"
        ? status === "working"
        : holder?.kind === "person" &&
          context.working?.(holder.projectId) === true &&
          inHandOf(holder.projectId) === task.id;
    // Only a reader who knows whether its Mate works can tell that its Mate answered it.
    const answered =
      context.working === undefined
        ? null
        : answeredByItsMate({
            status,
            change: taskWorkChange(task),
            briefQueued,
            workingOnIt: atWork,
            crew: task.progress?.state,
            mayMarkDone: context.mayMarkDone?.(task.id) === true,
          });
    const step = taskWorkStep(
      status,
      status === "failed" ? (linkedStanding ?? task.work) : (task.work ?? linkedStanding),
      (holder?.kind === "person" ? holder.mate : holder?.name) ?? undefined,
    );
    const waits = context.waitingTasks?.has(task.id) ?? step.waits;
    // HQ's ask of the task's own Work: its change's once a Draft of it exists.
    const need = context.asks?.get(task.work?.key ?? taskWorkKey(task.id))?.kind;
    const work = step.state;
    const lane = workLane(status, work);
    const changeKeys = (
      task.change === null ? (task.changes ?? []) : [task.change, ...(task.changes ?? [])]
    ).map(({ repo, number }) => lineChangeKey({ repository: repo, number }));
    const liveSince = workLiveSince(task);
    const workedMs = now?.workedMs ?? task.workedMs;
    const time =
      lane === "queued"
        ? shortAge(task.createdAt, nowMs)
        : isEndedLane(lane)
          ? (endedWords(task.endedAt, nowMs) ?? "—")
          : // How long its holder has had it, on the history's clock: since a person took it, or
            // since HQ handed it to a pool Mate.
            shortAge((holder?.kind === "person" ? task.takenAt : task.startedAt) ?? null, nowMs);
    const age = isEndedLane(lane) ? shortAge(task.endedAt, nowMs) : time;
    const holderName = holder?.kind === "person" ? holder.mate : (holder?.name ?? null);
    const why =
      status === "failed" || status === "stopped" || status === "closed" || status === "done"
        ? task.detail
        : null;
    // Its one named state (`taskRowState`): whom it waits on, what it waits for, how it ended.
    const state = taskRowState({
      status,
      work,
      drafted: change?.work !== undefined,
      atWork,
      answered,
      waitsFor: needs
        .filter((need) => need.state === "waiting")
        .map((need) => need.title ?? "another task"),
      waitsOn: waitsOnOf(task, status, broken.length > 0, waits, holder, context),
      endedAt: task.endedAt ?? null,
      why,
      forMate:
        task.forMate == null
          ? null
          : ((context.mateName ?? nobody)(task.forMate) ?? "another Mate"),
    });
    lanes[lane].push({
      id: task.id,
      lane,
      work,
      ...(task.work?.reach === undefined ? {} : { reach: task.work.reach }),
      status,
      ...(linkedStanding === undefined ? {} : { linkedStanding }),
      title: task.title,
      origin: originOf(task, context),
      holder,
      position:
        lane === "queued" && status === "queued"
          ? (task.position ?? (context.inLine === false ? null : lanes.queued.length + 1))
          : null,
      state,
      view: state === null ? null : rowStateView(state, context.viewerId),
      asks: waits || answered?.yours === true ? "you" : null,
      who: whoWords(holderName, time),
      time: time === "—" ? "" : time,
      age: age === "—" ? "" : age,
      endedAt: task.endedAt ?? undefined,
      // A pool Mate's own count of the minutes it worked, which its panel says as such.
      worked: holder?.kind === "pool" && workedMs != null ? workedWords(workedMs) : null,
      ...(workedMs == null ? {} : { workedMs }),
      // Nothing spent while queued; a person's own Mate spends their subscription, never the
      // organization's budget.
      cost:
        lane === "queued" || holder?.kind === "person"
          ? ""
          : costWords(now?.spentUsd ?? task.spentUsd),
      // Where this page holds the conversation a person took it into, the view joins it
      // (`takenConversationRoute`).
      route: taskConversationRoute(task, undefined),
      briefQueued,
      atWork,
      answered: answered !== null,
      change,
      pullRequest: pullRequestLink(task.pullRequest),
      ...(changeKeys.length === 0 ? {} : { changeKeys }),
      ...(liveSince === null ? {} : { liveSince }),
      ...(status === "unreleased" && context.onStage?.(task) === true ? { onStage: true } : {}),
      why,
      // A task whose need broke asks nothing: it waits on its putter to drop the need or stop it.
      question: status === "waiting" ? task.detail : null,
      answer: answers.get(task.id),
      ...(need === undefined ? {} : { need }),
      needs,
      broken,
      waiters: waiters.get(task.id) ?? [],
      brief: task.brief ?? null,
      result: task.result ?? null,
      history: historyOf(
        task,
        status,
        holder,
        holderName,
        nowMs,
        context,
        task.stoppedFor?.kind === "replaced" ? byId.get(task.stoppedFor.task)?.title : undefined,
      ),
      crew:
        holder?.kind === "person" && task.progress != null
          ? {
              state: task.progress.state,
              done: task.progress.done,
              total: task.progress.total,
              projectId: holder.projectId,
              opens: context.mateOpens?.(holder.projectId) === true,
            }
          : null,
    });
  }
  // A held task stands after every task the queue hands out, in the order HQ answered them.
  const placeOf = (row: BoardRow) => row.position ?? Number.MAX_SAFE_INTEGER;
  lanes.queued.sort((a, b) => placeOf(a) - placeOf(b));
  // Done and stopped tasks share History, the one that ended last first.
  lanes.history.sort((a, b) => Date.parse(b.endedAt ?? "") - Date.parse(a.endedAt ?? ""));
  return {
    lanes,
    shown: {
      merged: countRecent(lanes.merged, nowMs),
      live: countRecent(lanes.live, nowMs),
      history: RECENT_SHOWN,
    },
  };
}

/** How a task ended, in the word a broken need says it with; `null` while it has not. */
function endedWord(task: HqAppTask | undefined): string | null {
  if (task === undefined) return null;
  switch (task.state) {
    case "failed":
      return "failed";
    case "stopped":
      return "stopped";
    case "closed":
      return "dropped";
    default:
      return null;
  }
}

/** A task's needs in the Board's words: each task it needs by title, as HQ names it or the read holds it. */
function needsOf(task: HqAppTask, byId: ReadonlyMap<string, HqAppTask>): ReadonlyArray<BoardNeed> {
  return (task.needs ?? []).map((need) => {
    const needed = byId.get(need.taskId);
    return {
      taskId: need.taskId,
      title: need.title ?? needed?.title ?? null,
      state: need.state,
      ended: need.state === "broken" ? endedWord(needed) : null,
    };
  });
}

/** The tasks that wait for each task, by its id: every task whose need on it is not met yet. */
function waitersOf(
  tasks: ReadonlyArray<HqAppTask>,
  byId: ReadonlyMap<string, HqAppTask>,
): ReadonlyMap<string, ReadonlyArray<BoardTaskRef>> {
  const waiting = new Map<string, Array<BoardTaskRef>>();
  for (const task of tasks)
    for (const need of task.needs ?? [])
      if (need.state === "waiting" && byId.has(need.taskId)) {
        const those = waiting.get(need.taskId) ?? [];
        those.push({ taskId: task.id, title: task.title });
        waiting.set(need.taskId, those);
      }
  return waiting;
}

/**
 * What happened to a task so far, from what the Board's read carries, oldest first: where it came
 * from, its needs met, a person taking it or HQ handing it to a pool Mate, each question its Mate
 * asked and each answer its putter gave (who, never what), each edit of its words (who), and how it
 * ended: a stopped one, by whom (`stoppedBy`) or the task that replaced it (`stoppedFor`), by its
 * title where the read holds it (`replacedBy`).
 */
function historyOf(
  task: HqAppTask,
  status: TaskStatus,
  holder: BoardHolder | null,
  holderName: string | null,
  nowMs: number,
  context: BoardNames,
  /** The title of the task that replaced it, where the Board's read holds it. */
  replacedBy: string | undefined,
): ReadonlyArray<BoardEvent> {
  const events: Array<{ readonly event: BoardEvent; readonly ms: number }> = [];
  const add = (kind: BoardEvent["kind"], words: string, iso: string | null | undefined) => {
    const at = endedWords(iso ?? null, nowMs);
    if (at === null || iso == null) return;
    events.push({ event: { kind, words, at }, ms: Date.parse(iso) });
  };
  const source = task.source;
  add(
    "put",
    source?.kind === "conversation" || source?.kind === "board"
      ? `Put on board by ${personWords(source.putBy, context)}`
      : `Came from ${task.label}`,
    task.createdAt,
  );
  if (holder?.kind === "person")
    add(
      "taken",
      `Taken by ${holder.name}${holder.mate === null ? "" : ` into ${holder.mate}`}`,
      task.takenAt,
    );
  else if (task.startedAt !== null)
    add("handed", `Handed to ${holderName ?? "a Mate"}`, task.startedAt);
  const putter =
    source?.kind === "conversation" || source?.kind === "board"
      ? personWords(source.putBy, context)
      : "someone";
  for (const event of task.history ?? []) {
    if (event === undefined) continue;
    if (event.kind === "asked")
      add("asked", `${task.mate?.name ?? "Its Mate"} asked: ${event.question}`, event.at);
    else if (event.kind === "answered")
      add("answered", `${putter.charAt(0).toUpperCase()}${putter.slice(1)} answered`, event.at);
    else if (event.kind === "edited")
      add("edited", `Edited by ${personWords(event.by, context)}`, event.at);
    else add("ready", "Its needs were met", event.at);
  }
  const ended = taskStatusWords(status === "review" ? "done" : status);
  // A stopped one names the task that replaced it, else who stopped it.
  add(
    "ended",
    status !== "stopped"
      ? ended
      : task.stoppedFor?.kind === "replaced"
        ? `${ended} · became ${replacedBy === undefined ? "a new task" : `“${replacedBy}”`}`
        : task.stoppedBy == null
          ? ended
          : `${ended} by ${personWords(task.stoppedBy, context)}`,
    task.endedAt,
  );
  // Oldest first; moments at one time keep the order they happen in (a stable sort).
  return [...events].sort((a, b) => a.ms - b.ms).map(({ event }) => event);
}
