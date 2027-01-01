/**
 * Work the Mate proposed for the application's Board (`zerops_board_propose`): its card shows the
 * title and the brief, editable, and its Put on board is the person's own write to HQ, after which
 * the engine hears the task's id. The card's state is the engine's record and this card's put
 * (`appTaskPut`); the tab holds nothing else.
 */
import {
  BOARD_ASK_ACTIVITY_KIND,
  type BoardAskActivityPayload,
  type TaskWriteAction,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import type { MateBoardPut } from "@t3tools/client-runtime/data/projections/work";
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";
import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import { type AskState, answeredWords, notNowWords } from "../../ask/ask.logic";
import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import type { BoardAnswerState } from "./BoardTaskRow";

/**
 * Where its putter's answer to the question asked at `at` stands, from this account's latest write
 * to the task (`appTaskWrites`): another write, or the answer to an earlier question, says nothing
 * of it.
 */
export function boardAnswerState(write: TaskWriteAction | undefined, at: string): BoardAnswerState {
  if (write === undefined || write.kind === "idle" || write.askedAt !== at) return { kind: "idle" };
  if (write.kind === "working") return { kind: "sending" };
  if (write.kind === "done") return { kind: "sent" };
  return { kind: "refused", words: write.words };
}

/** Why words past their limit cannot go, `null` within it; `what` holds them: "an answer". */
export const pastLimitWords = (length: number, max: number, what: string): string | null =>
  length <= max
    ? null
    : `${oneOrMany(length - max, "1 character", `${(length - max).toLocaleString("en")} characters`)} past the ${max.toLocaleString("en")} ${what} holds.`;

/** Why a task cannot go as written, its title first; `null` while both fit. */
export const taskPastLimitWords = (title: string, brief: string): string | null =>
  pastLimitWords(title.trim().length, BOARD_TITLE_MAX, "a title") ??
  pastLimitWords(brief.trim().length, BOARD_BRIEF_MAX, "a brief");

/** Where a board ask stands in the timeline: the run card it was asked in, and the task it put. */
export interface BoardAskPlace {
  readonly requestId: string;
  readonly turnId: TurnId;
  readonly createdAt: string;
  /** HQ's id of the one task it put (`taskAskHeads`); `null` while not put, or for a plan. */
  readonly taskId: string | null;
  /** HQ's ids of every task it put, its one or its plan's: their cards are the ask's. */
  readonly put: ReadonlyArray<string>;
}

/** The timeline row that holds a board ask's card. */
export const boardAskRowId = (requestId: string): string => `board-request:${requestId}`;

/**
 * The thread's board asks as one string — a line each: its request, run card, time and the task it
 * put — so a change elsewhere in the thread draws nothing new in the timeline; an ask settling
 * draws anew only once it names its task.
 */
export function boardAskPlacesKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): string {
  return (activities ?? [])
    .flatMap((activity) => {
      if (activity.kind !== BOARD_ASK_ACTIVITY_KIND || activity.turnId === null) return [];
      const payload = activity.payload as BoardAskActivityPayload;
      const put = payload.taskIds ?? (payload.taskId === null ? [] : [payload.taskId]);
      return [
        [
          payload.requestId,
          activity.turnId,
          activity.createdAt,
          payload.taskId ?? "",
          put.join(","),
        ].join("\t"),
      ];
    })
    .join("\n");
}

/** The places back from their string: a card per ask. */
export function boardAskPlaces(key: string): ReadonlyArray<BoardAskPlace> {
  if (key === "") return [];
  return key.split("\n").map((line) => {
    const [requestId = "", turnId = "", createdAt = "", taskId = "", put = ""] = line.split("\t");
    return {
      requestId,
      turnId: turnId as TurnId,
      createdAt,
      taskId: taskId === "" ? null : taskId,
      put: put === "" ? [] : put.split(","),
    };
  });
}

/**
 * A selector of one board ask of the thread: its payload, the same object while its revision —
 * where the ask stands, who answered when, the tasks it put — is the same, so a change elsewhere
 * in the thread draws nothing new on the card. Its title, brief and plan never change once asked.
 */
export function boardAskSelector(
  requestId: string,
): (
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
) => BoardAskActivityPayload | null {
  let last: { readonly revision: string; readonly payload: BoardAskActivityPayload } | null = null;
  return (activities) => {
    const activity = (activities ?? []).find(
      (candidate) =>
        candidate.kind === BOARD_ASK_ACTIVITY_KIND &&
        (candidate.payload as BoardAskActivityPayload).requestId === requestId,
    );
    if (activity === undefined) {
      last = null;
      return null;
    }
    const payload = activity.payload as BoardAskActivityPayload;
    const revision = [
      payload.state,
      payload.answer?.at ?? "",
      payload.taskId ?? "",
      (payload.taskIds ?? []).join(","),
    ].join("\t");
    if (last?.revision !== revision) last = { revision, payload };
    return last.payload;
  };
}

/** A Board task, as a press opens it beside its conversation (the side panel's `task` tab). */
export interface OpenedTask {
  readonly groupId: string;
  readonly taskId: string;
}

/**
 * What a conversation's press on a Board task opens beside it: the task, once it is on the Board
 * (HQ named its id) and its application is known. A proposal not put yet has no task to open: its
 * card offers no such press, and its title is words only.
 */
export function taskBeside(appId: string | null, taskId: string | null): OpenedTask | null {
  if (appId === null || taskId === null) return null;
  return { groupId: appId, taskId };
}

/** The pressed Put on board's words while HQ takes it. */
const PUTTING_ON_BOARD = "Putting on board…";

/**
 * What a card says where HQ answers that its work was on the Board before this press, whoever put it;
 * `edited`: the reader changed its words, which that work does not hold.
 */
export function alreadyWords(of: "task" | "plan", edited: boolean): string {
  const there =
    of === "task" ? "This task is already on the Board." : "These tasks are already on the Board.";
  if (!edited) return there;
  return `${there} What you wrote here isn't in ${of === "task" ? "it" : "them"}.`;
}

/**
 * The card's work was on the Board without this window's words: HQ answered its press with it
 * (`found`), or another window put it while the reader had changed the words here.
 */
export function workAlreadyThere(input: {
  /** What HQ answered this window's press; `null`: no answer came here. */
  readonly answered: "made" | "found" | null;
  readonly recorded: BoardAskActivityPayload["state"];
  readonly put: TaskWriteAction;
  readonly edited: boolean;
}): boolean {
  if (input.answered !== null) return input.answered === "found";
  if (input.recorded !== "put") return false;
  // A press still under way here may be the one that put it.
  return input.edited && (input.put.kind === "idle" || input.put.kind === "failed");
}

/** A plan card's done line once its tasks are on the Board. */
const ON_THE_BOARD = "On the Board";

/**
 * Why the reader may not put a task proposed for another Mate on that Mate's Board, in their words;
 * `null` where nothing stops it (ready, or still read: Put on board waits held).
 */
function forRefusal(put: MateBoardPut, mateName: string): string | null {
  switch (put.kind) {
    case "ready":
    case "reading":
      return null;
    case "gone":
      return `${mateName} is gone, so this task has no Board to go on.`;
    case "unplaced":
      return `${mateName} is in no project now, so it has no Board.`;
    case "notDeveloper":
      return `Only people who develop in ${put.appName ?? `${mateName}'s project`} put tasks on its Board.`;
  }
}

/**
 * The card's state: a press HQ answered with the work the card made before (`already`) keeps the
 * reader's draft and says so; else the engine's record first (put, declined, closed), then this card's put to
 * HQ as it stands — working, refused (its words), or answered with the engine not told yet; before
 * any press, a task proposed for another Mate the reader may not put says why (`forPut`).
 */
export function boardAskState(input: {
  readonly state: BoardAskActivityPayload["state"];
  readonly put: TaskWriteAction;
  /** HQ answered this card's press with work it had made before. */
  readonly already?: boolean | undefined;
  /** The reader changed the card's words before that press. */
  readonly edited?: boolean | undefined;
  /** The engine refused the card's answer, in its words. */
  readonly refusal: string | null;
  /** Proposed for another Mate: that Mate's name and whether the reader may put it there. */
  readonly forPut?: { readonly mateName: string; readonly put: MateBoardPut } | undefined;
  /** Who answered and when, in the reader's words; `null` where unknown. */
  readonly by: string | null;
  readonly at: string | null;
}): AskState {
  if (input.already === true)
    return { kind: "already", words: alreadyWords("task", input.edited === true) };
  switch (input.state) {
    case "put":
      // Where the task stands is its line's to say (`taskLife`): these words only say it went there.
      return { kind: "done", words: answeredWords(ON_THE_BOARD, input.by, input.at), told: null };
    case "declined":
      return { kind: "notNow", words: notNowWords(input.by, input.at) };
    case "closed":
      return { kind: "replaced", words: "This proposal was closed." };
    case "open":
      break;
  }
  if (input.refusal !== null) return { kind: "failed", words: input.refusal };
  switch (input.put.kind) {
    case "working":
      return input.put.checking === true
        ? { kind: "working", words: CHANGE_PRESS_WORDS.checking, pressed: null }
        : { kind: "working", words: PUTTING_ON_BOARD, pressed: "main" };
    case "failed":
    case "unresolved":
      return { kind: "failed", words: input.put.words };
    case "done":
      return { kind: "working", words: PUTTING_ON_BOARD, pressed: "main" };
    case "idle": {
      const refused =
        input.forPut === undefined ? null : forRefusal(input.forPut.put, input.forPut.mateName);
      return refused === null ? { kind: "waiting" } : { kind: "othersToAnswer", words: refused };
    }
  }
}

/**
 * What a plan's task needs, in the plan's own numbers: "After task 1", "After tasks 1 and 3"; a need on a
 * task already on the Board (by id, not a key of the plan) says so. `null`: it needs none. It is
 * the plan's order, said the same once on the Board, where each task's row says where it stands.
 */
export function planNeedsWords(
  needs: ReadonlyArray<string>,
  keys: ReadonlyArray<string>,
): string | null {
  if (needs.length === 0) return null;
  const numbers = needs.flatMap((need) => {
    const at = keys.indexOf(need);
    return at === -1 ? [] : [String(at + 1)];
  });
  const outside = needs.length - numbers.length;
  const said = [
    ...numbers,
    ...(outside === 0 ? [] : [oneOrMany(outside, "a task on the Board", "tasks on the Board")]),
  ];
  const listed = listWords(said);
  // "#" names a change; a plan's own numbers are its tasks.
  return numbers.length === 0
    ? `After ${listed}`
    : `After ${oneOrMany(numbers.length, "task", "tasks")} ${listed}`;
}

/**
 * A plan card's state: the engine's record first, its done line following the plan's tasks on the
 * Board — quiet once every one of them stopped or failed — else this card's put to HQ as it stands.
 */
export function boardPlanState(input: {
  readonly state: BoardAskActivityPayload["state"];
  readonly put: TaskWriteAction;
  readonly already?: boolean | undefined;
  readonly edited?: boolean | undefined;
  readonly refusal: string | null;
  readonly by: string | null;
  readonly at: string | null;
  /** The plan's tasks as the Board reads them, in its order; `null` for one not read. */
  readonly tasks: ReadonlyArray<BoardRow | null>;
}): AskState {
  if (input.already === true)
    return { kind: "already", words: alreadyWords("plan", input.edited === true) };
  if (input.state === "put") {
    const words = answeredWords(ON_THE_BOARD, input.by, input.at);
    const read = input.tasks.filter((row) => row !== null);
    return read.length > 0 &&
      read.length === input.tasks.length &&
      read.every((row) => row.status === "failed" || row.status === "stopped")
      ? { kind: "replaced", words }
      : { kind: "done", words, told: null };
  }
  const single = boardAskState(input);
  return single.kind === "working" && single.pressed !== null
    ? { ...single, words: "Putting the plan on the Board…" }
    : single;
}
