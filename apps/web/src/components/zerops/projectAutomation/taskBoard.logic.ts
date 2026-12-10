import { WORK_EMPTY_WORDS, works, type LiveVersion } from "@t3tools/client-runtime/zerops";
import {
  workPhase,
  workWordWithoutTurn,
  FAILED_WORD,
  NOT_LIVE_WORD,
  showsWorkNumber,
  WORK_PHASE,
  WORK_PHASE_WORDS,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { RowStateView } from "@t3tools/client-runtime/zerops/work/rowState";
/**
 * An application's Board groups tasks and changes by phase, with Backlog before work starts
 * and History for tasks that ended. A row says what needs attention in its phase,
 * alongside its change number. The Board's head shows its automated Mates' faces and the
 * organization's spend this month against its budget as a meter (`monthSpend`).
 */
import { changeWorkKey } from "@t3tools/shared/hqWork";
import type { BoardMate } from "@t3tools/shared/zeropsPermissions";
import {
  workLiveSince,
  type BoardTaskOffer,
  type TaskSourceWrite,
  type TaskWriteAction,
  type WorkRows,
} from "@t3tools/client-runtime/data";
import { withWorkBuilds } from "@t3tools/client-runtime/zerops/work/workStep";

import {
  stageWorkStatus,
  type ChangeStatus,
  type WorkState,
  type ChangePlacement,
} from "@t3tools/client-runtime/zerops";
import { releasedStatus, shortAge } from "@t3tools/client-runtime/zerops/work/taskStatus";
import {
  countRecent,
  isEndedLane,
  laneOf,
  RECENT_SHOWN,
} from "@t3tools/client-runtime/zerops/work/boardLane";
import type {
  BoardChangeRow,
  BoardChanges,
  BoardHeadingsRead,
  BoardNeed,
  BoardRow,
  DetailChange,
  Lane,
} from "@t3tools/client-runtime/data/projections/work";

import { lineChangeKey } from "@t3tools/client-runtime/zerops/projectFlow";
import type { BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import type { TaskLife } from "../board/taskLife.logic";

/** Backlog, the change phases, then History: every task that ended, done or stopped. */
export const LANES: ReadonlyArray<{ readonly id: Lane; readonly name: string }> = [
  { id: "queued", name: WORK_PHASE_WORDS[0] },
  { id: "progress", name: WORK_PHASE_WORDS[1] },
  { id: "review", name: WORK_PHASE_WORDS[2] },
  { id: "merged", name: WORK_PHASE_WORDS[3] },
  { id: "live", name: WORK_PHASE_WORDS[4] },
  { id: "history", name: "History" },
];

/** The stop a lane stands for, whose glyph leads its heading; `null`: History. */
export const LANE_STOP: Readonly<Record<Lane, WorkStop | null>> = {
  queued: 0,
  progress: 1,
  review: 2,
  merged: 3,
  live: 4,
  history: null,
};

/**
 * The change in Mate a Board task's sheet is, wherever it opens — the Board's page, beside a
 * conversation: one piece of work, one sheet, its change's with the task's facts and folds; none,
 * where it made no change in Mate, and its own sheet stands.
 */
export const taskSheetChange = (
  row: Pick<BoardRow, "change" | "lane" | "status">,
): { readonly repo: string; readonly number: number } | undefined =>
  row.lane === "history" || row.status === "failed" ? undefined : row.change?.work;

/** A change on the Board: HQ's standing of it, and the task it became where the Board holds it. */
export interface BoardChangeItem {
  readonly kind: "change";
  readonly key: string;
  readonly change: BoardChangeRow;
  readonly task: BoardRow | null;
  /** The Work section it stands in: where its line is lit (`workLine`). */
  readonly work: WorkState;
  readonly age?: string;
  readonly stage?: ChangeStatus | undefined;
}

/**
 * The ask of HQ's a change's row answers with its own press, the reader's: Let its Mate try again
 * on a failed task's `retry`, Ask its Mate to fix it on a merged change's `fix` (its Stage or
 * release build failed). Every other move is pressed in the change's review, which the row opens.
 */
export function changeRowAsk(
  item: Pick<BoardChangeItem, "change" | "task" | "work">,
): "retry" | "fix" | null {
  const { need } = item.change;
  if (need === "retry" && item.task?.status === "failed") return "retry";
  if (need === "fix" && item.work === "merged") return "fix";
  return null;
}

export type BoardStages = ReadonlyMap<string, ChangeStatus>;

/**
 * Stage standing by change, shared by task-backed and standalone rows, with the Stage build each
 * change's `app-work` row records (`withWorkBuilds`).
 */
export function boardStagesOf(
  changes: ReadonlyArray<DetailChange> | undefined,
  placement: ChangePlacement,
  workRows?: WorkRows,
): BoardStages {
  const stages = new Map<string, ChangeStatus>();
  for (const change of changes ?? []) {
    const work = withWorkBuilds(
      change.work,
      workRows?.get(changeWorkKey(change.repo, change.number)),
    );
    const status = stageWorkStatus({ ...change, work }, placement);
    if (status === undefined) continue;
    const key = lineChangeKey({ repository: change.repo, number: change.number });
    stages.set(key, status);
  }
  return stages;
}

/** One row of a lane: a task, or a change with the task it became. */
export type BoardItem =
  | { readonly kind: "task"; readonly key: string; readonly row: BoardRow }
  | BoardChangeItem;

const taskItem = (row: BoardRow): BoardItem => ({ kind: "task", key: row.id, row });

/**
 * The Board as its page draws it: its lanes, each with its rows, a change and the task it became
 * one row, the task leaving the lane it stood in. Drafts lead In progress and accepted changes lead
 * In review; what waits on the reader stands in its stop's lane like any other. An ended lane
 * shows its latest few (`Board.shown`), the rest (`rest`) once the reader opens it (`opened`);
 * Merged and Live show the ones that merged this week, never fewer than their latest few, and
 * count the week's while they hold earlier ones too.
 *
 * Until the Board stands read (`boardRead`) no lane holds a row or a count, so nothing is drawn
 * that the read Board would take back. While its tasks read there is no lane at all: nothing else
 * says how many rows each will hold. Once the tasks are in, each lane stands with its heading and
 * a placeholder for each row it would show from what is in hand, an ended lane no more than its
 * latest few.
 *
 * Live holds every change HQ's Work answers live. With a version picked (`version`), it holds what
 * HQ says that release brought live (`stands.since`), whole: its changes and the tasks they came
 * from; one that brought none the Board lists says so. `brought` counts, by version, the rows Live
 * holds with that version picked, for the picker to show beside each.
 */
export function boardLanes(
  read: BoardView["read"],
  sections: BoardChanges | "reading" | undefined,
  opened: ReadonlySet<Lane>,
  nowMs = Date.now(),
  stages?: BoardStages,
  version?: PickedVersion | "reading",
  headings?: Exclude<BoardHeadingsRead, "reading">,
  failure?: string,
) {
  const known = boardRead(read, sections, version);
  const lanes = read.state === "known" ? read.board.lanes : undefined;
  const tasks = lanes === undefined ? [] : Object.values(lanes).flat();
  const held = sections === "reading" ? undefined : sections;
  const changes = [
    ...(held?.inProgress ?? []).map((row) => ({ row, lane: "progress" as const })),
    ...(held?.inReview ?? []).map((row) => ({ row, lane: "review" as const })),
    ...(held?.merged ?? []).map((row) => ({
      row,
      lane: "merged" as const,
      release: row.release,
    })),
  ].map((entry) => ({ ...entry, ...entry.row.pull }));
  // The release HQ's Work says brought each landed change live; `null`: none it attributes.
  const since = new Map(
    (held?.merged ?? []).map(({ pull }) => [lineChangeKey(pull), workLiveSince(pull)]),
  );
  const joined = works({
    tasks,
    changes,
    joins: (task, change) =>
      // A stopped or dropped task never stands in for its change.
      !(task.lane === "history" && task.status !== "done") &&
      (task.status !== "failed" ||
        (task.lane === change.lane &&
          task.change?.work?.repo === change.repository &&
          task.change.work.number === change.number)),
  });
  const taskItems = joined.flatMap((work) => (work.kind === "task" ? [work.task] : []));
  const inLane = (lane: Lane) =>
    joined.flatMap((work): BoardChangeItem[] =>
      work.kind === "change" && work.change.lane === lane
        ? [
            {
              kind: "change",
              key: lineChangeKey(work.change),
              change: work.change.row,
              task: work.task,
              work: work.change.row.state,
            },
          ]
        : [],
    );
  const progress = inLane("progress");
  const review = inLane("review");
  const merged = joined.flatMap((work) => {
    if (work.kind !== "change" || work.change.lane !== "merged") return [];
    const { row: change, release } = work.change;
    const key = lineChangeKey(change.pull);
    const status = releasedStatus("merged", release) ?? "merged";
    return [
      {
        lane: laneOf(status),
        at: change.pull.mergedAt ?? "",
        item: {
          kind: "change",
          key,
          change,
          task: work.task,
          work: status === "live" ? "live" : "merged",
          age: shortAge(change.pull.mergedAt ?? null, nowMs),
          stage: status === "live" ? undefined : stages?.get(key),
        } satisfies BoardChangeItem,
      },
    ];
  });
  const brought = new Map<string, number>();
  const listed = LANES.flatMap((lane) => {
    const tasks = taskItems.filter((row) => row.lane === lane.id);
    const landed = merged.filter((change) => change.lane === lane.id);
    const tasksInLane =
      landed.length === 0
        ? tasks.map(taskItem)
        : [...tasks.map((task) => ({ at: task.endedAt ?? "", item: taskItem(task) })), ...landed]
            .sort((left, right) => right.at.localeCompare(left.at))
            .map(({ item }) => item);
    const changes = lane.id === "progress" ? progress : lane.id === "review" ? review : [];
    const picked = lane.id === "live" && version !== "reading" ? version : undefined;
    const all = [...changes, ...tasksInLane];
    if (lane.id === "live")
      for (const item of all)
        for (const tag of broughtLiveBy(item, since)) brought.set(tag, (brought.get(tag) ?? 0) + 1);
    const items = all.filter(
      (item) => picked === undefined || broughtLiveBy(item, since).has(picked.tag),
    );
    if (!known) {
      const placeholders =
        read.state === "reading"
          ? 0
          : isEndedLane(lane.id)
            ? Math.min(items.length, RECENT_SHOWN)
            : items.length;
      if (placeholders === 0) return [];
      return [
        {
          ...lane,
          count: undefined,
          items: [],
          rest: [],
          open: false,
          earlier: 0,
          placeholders,
          more: false,
          heading: undefined,
        },
      ];
    }
    const heading = headings?.[lane.id];
    // A phase with no row stands only where its heading says something of it (In progress free).
    if (items.length === 0 && picked === undefined && heading?.standsEmpty !== true) return [];
    const weekly = picked === undefined && (lane.id === "merged" || lane.id === "live");
    // Merged and Live hold what merged this week, and never fewer than their latest few: a lane
    // that merged nothing this week still shows its last merges, never a heading over a Show more.
    const week =
      read.state !== "known" || !isEndedLane(lane.id)
        ? null
        : weekly
          ? countRecent([...tasks, ...landed.map(({ at }) => ({ endedAt: at }))], nowMs)
          : RECENT_SHOWN;
    const fold =
      week === null || picked !== undefined ? null : weekly ? Math.max(week, RECENT_SHOWN) : week;
    const more = fold !== null && items.length > fold;
    // HQ's read holds only the tasks that ended last, so History's heading never counts its rows once
    // it folds: it says how many ended this week, or nothing.
    const endedThisWeek = lane.id === "history" && more ? countRecent(tasks, nowMs) : null;
    return [
      {
        ...lane,
        // Merged and Live say how many merged this week while they hold earlier ones too.
        count:
          weekly && more && week !== null && week > 0
            ? `${String(week)} this week`
            : endedThisWeek !== null
              ? endedThisWeek > 0
                ? `${String(endedThisWeek)} this week`
                : undefined
              : items.length === 0
                ? undefined
                : String(items.length),
        items: more ? items.slice(0, fold) : items,
        // Past its latest few, the rest, opened in place while the reader asked for them (`open`).
        rest: more ? items.slice(fold) : [],
        open: opened.has(lane.id),
        earlier: more && fold !== null ? items.length - fold : 0,
        placeholders: 0,
        more,
        heading,
        ...(picked !== undefined && items.length === 0
          ? { note: WORK_EMPTY_WORDS.offBoard(picked.tag) }
          : {}),
      },
    ];
  });
  return {
    lanes: listed,
    known,
    brought: brought as ReadonlyMap<string, number>,
    // With no lane to draw: its read's failure, that it holds no task yet, or nothing while it reads.
    empty: emptyBoard({ known, tasks: read.state, failure }),
  };
}

/**
 * Whether the Board stands read: its tasks' read has answered (or failed, or is not the reader's),
 * and so have the application's changes with their Work and HQ's word on its releases, each
 * `"reading"` until it has. What a lane holds is decided only once all have answered.
 */
export function boardRead<Versions>(
  read: BoardView["read"],
  sections: BoardChanges | "reading" | undefined,
  versions: Versions | "reading" | undefined,
): boolean {
  return read.state !== "reading" && sections !== "reading" && versions !== "reading";
}

/** The version the reader picked over Live (`liveVersions`). */
export interface PickedVersion {
  readonly tag: string;
}

/**
 * The version Live is filtered by: the one the reader picked (`tag`) while Live still offers it;
 * none picked, none, and Live holds every change that is live. Production's own is no default.
 */
export function livePick(
  versions: ReadonlyArray<Pick<LiveVersion, "tag">>,
  tag: string | null,
): PickedVersion | undefined {
  return tag !== null && versions.some((each) => each.tag === tag) ? { tag } : undefined;
}

/**
 * The versions `item` went live with, by HQ's Work answer (`stands.since`): its change's
 * (`since` by `lineChangeKey`), or its task's own Work's and those of its changes the Board lists.
 * A change HQ attributes to no release runs on Production under no version.
 */
function broughtLiveBy(
  item: BoardItem,
  since: ReadonlyMap<string, string | null>,
): ReadonlySet<string> {
  const tags =
    item.kind === "change"
      ? [since.get(item.key)]
      : [item.row.liveSince, ...(item.row.changeKeys ?? []).map((key) => since.get(key))];
  return new Set(tags.filter((tag): tag is string => typeof tag === "string"));
}

/** A task's own mark, where no face carries its state. */
export type TaskGlyph =
  | "queued"
  | "held"
  | "merged"
  | "live"
  | "done"
  | "failed"
  | "stopped"
  | "closed"
  | "release";

/**
 * What leads a row: who holds the work now. The Mate that has it, wearing the task's state — at
 * work, asking, or at rest — a pool Mate or the Mate a person took it into (the work is the
 * Mate's); the person whose move a change waits on (`changeRowHolder`); a seat that waits for a role
 * (any merger, an Owner or Admin), named on hover; or, while nobody holds it — queued, waiting for
 * other tasks, merged, live or ended — its own mark for how it stands (`TaskGlyph`).
 */
export type RowLead =
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly state: "working" | "needs" | "idle";
    }
  | { readonly kind: "person"; readonly userId: string; readonly name: string }
  | { readonly kind: "seat"; readonly words: string }
  | { readonly kind: "glyph"; readonly glyph: TaskGlyph };

/**
 * The lead of a task's row (`RowLead`): its Mate while one has it, in the Backlog as under way;
 * else its mark — under Merged and Live theirs, under History how it ended, queued or waiting for
 * others.
 */
export function rowLead(
  row: Pick<BoardRow, "lane" | "status" | "holder" | "atWork" | "asks">,
): RowLead {
  const { holder } = row;
  if (row.status === "failed") return { kind: "glyph", glyph: "failed" };
  if (row.lane === "history")
    return { kind: "glyph", glyph: row.status === "done" ? "done" : "stopped" };
  if (row.lane === "merged" || row.lane === "live") return { kind: "glyph", glyph: row.lane };
  // A queued task's Mate is the one that dropped it, never one that holds it.
  if (holder === null || row.status === "queued" || row.status === "held")
    return { kind: "glyph", glyph: row.status === "held" ? "held" : "queued" };
  return {
    kind: "mate",
    projectId: holder.projectId,
    state: row.asks !== null ? "needs" : row.atWork ? "working" : "idle",
  };
}

/**
 * The lead of a change's row (`RowLead`): its Mate, in the needs mood where its move is the
 * reader's, as a task's row leads; the person HQ names next where it is someone else's; a seat
 * waiting for a role; and where nobody holds it, its mark for where it stands — merged, live,
 * ended — or its Mate while it is still open.
 */
export function changeLead(item: Pick<BoardChangeItem, "change" | "work">): RowLead {
  const { holder, pull } = item.change;
  const mate: RowLead = { kind: "mate", projectId: pull.mateProjectId, state: "idle" };
  switch (holder.kind) {
    case "mate":
      return mate;
    case "person":
      return holder.name === "you"
        ? { ...mate, state: "needs" }
        : { kind: "person", userId: holder.userId, name: holder.name };
    case "nobody":
      if (holder.words !== undefined) return { kind: "seat", words: holder.words };
      switch (item.work) {
        case "merged":
        case "live":
          return { kind: "glyph", glyph: item.work };
        case "ended":
          return { kind: "glyph", glyph: "closed" };
        case "notStarted":
          return { kind: "glyph", glyph: "queued" };
        case "making":
        case "checked":
          return mate;
      }
  }
}

/**
 * The lead of a task named beside another (a need, a task waiting on it): its row's where the
 * Board holds it, else its mark from where that need stands — met is done, waiting is queued, and
 * broken says how it ended.
 */
export function refLead(
  need: { readonly state?: BoardNeed["state"]; readonly ended?: string | null },
  row: BoardRow | undefined,
): RowLead {
  if (row !== undefined) return rowLead(row);
  if (need.state === "met") return { kind: "glyph", glyph: "done" };
  if (need.state === "broken")
    return {
      kind: "glyph",
      glyph: need.ended === "failed" ? "failed" : "stopped",
    };
  return { kind: "glyph", glyph: "queued" };
}

/** Show a linked Work's Stage result, with failure ahead of progress or arrival. */
export function taskStageWords(
  row: Pick<BoardRow, "changeKeys" | "onStage">,
  stages: BoardStages | undefined,
): { readonly words: string; readonly failed: boolean } | null {
  const linked = row.changeKeys?.map((key) => stages?.get(key)) ?? [];
  const failed = linked.find((status) => status?.kind === "failed");
  if (failed !== undefined) return { words: failed.word, failed: true };
  const underway = linked.find(
    (status) => status?.kind === "building" || status?.kind === "waiting",
  );
  if (underway !== undefined) return { words: underway.word, failed: false };
  if (
    row.onStage === true ||
    (linked.length > 0 && linked.every((status) => status?.kind === "arrived"))
  )
    return {
      words: linked[0]?.word ?? NOT_LIVE_WORD,
      failed: false,
    };
  return null;
}

/** Where a row's work stands, in its ink: quiet, or a failure's. Never the act it needs. */
export interface RowWord {
  readonly text: string;
  readonly tone: "failed" | "quiet";
}

/**
 * The phase mark, number and state of a Board row, the reader's mark on its phase mark where HQ
 * asks them, and at its end the colleague it waits on.
 */
export interface RowLook {
  readonly phase: WorkStop | null;
  /**
   * The row waits on the reader — HQ's ask of its Work (`need`), HQ naming them for the change's
   * move, or HQ's waiting list naming the task (`TaskLife.yours`): its phase mark wears their mark.
   */
  readonly asks: boolean;
  /** Its phase mark's ink: its stop's own, or a failure's, never the wait's. */
  readonly ink: "own" | "failed";
  readonly number: string | null;
  readonly word: RowWord | null;
  /** The row's named state as it draws it (`StateWord`): an open change's, a task's wait on a person. */
  readonly state: RowStateView | null;
  readonly reason: string | null;
  readonly said: string;
  /** A task's crew's count of pieces, where its Mate told HQ one (`TaskLife.crew`); a change has none. */
  readonly crew: TaskLife["crew"];
  /** It waits on the reader: a crew count it draws stands out with it. */
  readonly yours: boolean;
}

const capitalized = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/** A change's standing in its Work's shortest words (`workPhase`), capitalized; `null` where it says none. */
function standingWord(status: Pick<ChangeStatus, "word" | "summary">): string | null {
  const phase = workPhase(status);
  return phase === "" ? null : capitalized(phase);
}

/** Parts said one after another on a line's hover, each once, the empty ones left out. */
const saidOnce = (parts: ReadonlyArray<string | null | undefined>): string =>
  parts
    .filter((part): part is string => part != null && part !== "")
    .filter((part, at, all) => all.indexOf(part) === at)
    .join(" · ");

/**
 * A row's look (`RowLook`): a task's from its life (`taskLife`), a change's — a Draft with no task,
 * or the task it carries — from where the change stands. What waits on the reader (`RowLook.asks`)
 * is the reader's mark on its phase mark. An open change ends in its named state (`state`), whom
 * it waits on said in its words; a merged one by
 * where Stage stands with it; a task by the colleague it waits on as a mark, then its card's word
 * where it has one (`TaskLife.standing`). A failure says itself in its ink wherever it stands; a
 * press of the reader's under way, its word. Under a lane's heading (`heading`) its word never says that
 * heading's name again: its phase mark and number say it.
 */
export function rowLook(input: {
  readonly item:
    | {
        readonly kind: "task";
        readonly life: TaskLife;
        readonly press: RowPress;
        /** The task's row: its named state (`BoardRow.state`) and its view. */
        readonly row: TaskLookRow;
      }
    | Pick<BoardChangeItem, "kind" | "change" | "task" | "work" | "stage">;
  /** Merged, its changes' Stage build in a line's words (`taskStageWords`); none: not said. */
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
  readonly age: string;
  /** The name of the lane heading that stands over the row, on the Board; absent: none does. */
  readonly heading?: string | undefined;
}): RowLook {
  const look = itemLook(input);
  return look.word === null || look.word.text !== input.heading ? look : { ...look, word: null };
}

/** What of a task's row its look reads. */
export type TaskLookRow = Pick<BoardRow, "change" | "need" | "state" | "view">;

function itemLook(input: Omit<Parameters<typeof rowLook>[0], "heading">): RowLook {
  const { item } = input;
  if (item.kind === "change") {
    const { change } = item;
    const status = item.stage ?? change.status;
    const phase = WORK_PHASE[item.work];
    const failedTask = item.task?.status === "failed" ? item.task : null;
    // An open change says its named state (`BoardChangeRow.view`): whom it waits on is in its
    // words, never a face.
    const view = failedTask === null ? change.view : (failedTask.view ?? undefined);
    const failed =
      failedTask !== null ||
      (change.view === undefined ? change.tone === "failed" : change.view.tone === "danger");
    const landed = item.work === "merged" || item.work === "live" || item.work === "ended";
    // Where landed work stands: only by where Stage stands with it, or its failure.
    const standing =
      failedTask !== null
        ? view === undefined
          ? FAILED_WORD
          : null
        : change.view !== undefined || (landed && item.stage === undefined && !failed)
          ? null
          : failed
            ? capitalized(workWordWithoutTurn(status.word))
            : standingWord(status);
    return {
      phase,
      // Its amber state word says that it waits on the reader; its phase mark never repeats it.
      asks: change.view === undefined && change.need !== undefined,
      ink: failed ? "failed" : "own",
      number: showsWorkNumber(phase) ? change.numberLabel : null,
      reason: view === undefined ? (failedTask?.why ?? null) : null,
      word:
        standing === null
          ? null
          : { text: standing, tone: failed || status.kind === "failed" ? "failed" : "quiet" },
      state: view ?? null,
      crew: null,
      yours: change.button !== undefined,
      said: saidOnce([
        phase === null ? null : WORK_PHASE_WORDS[phase],
        change.who,
        showsWorkNumber(phase) ? change.numberLabel : null,
        failedTask === null ? (view?.word ?? status.word) : FAILED_WORD,
        failedTask?.why,
        input.age,
      ]),
    };
  }
  const { life, press, row } = item;
  const number =
    showsWorkNumber(life.phase) && row.change?.work !== undefined ? row.change.said : null;
  const pressWord: RowWord | null =
    press.kind === "refused"
      ? { text: press.words, tone: "failed" }
      : press.kind === "working"
        ? { text: press.words ?? "…", tone: "quiet" }
        : null;
  // Its named state where the task names it (`BoardRow.state`): whom it waits on ("Asks you",
  // "Waits on Ana"), what it waits for, No Draft yet, how it ended. A press under way says itself.
  const named = pressWord === null ? row.state : null;
  const view = named === null ? null : row.view;
  const state = view?.word == null ? null : view;
  const word: RowWord | null =
    named !== null
      ? null
      : (pressWord ??
        (input.stage?.failed === true
          ? { text: input.stage.words, tone: "failed" }
          : life.tone === "danger"
            ? { text: life.words, tone: "failed" }
            : input.stage != null
              ? { text: input.stage.words, tone: "quiet" }
              : life.standing !== null
                ? { text: life.standing, tone: "quiet" }
                : null));
  return {
    phase: life.phase,
    // Its amber state word says that it waits on the reader; its phase mark never repeats it.
    asks: named === null && (row.need !== undefined || life.yours),
    ink: word?.tone === "failed" || state?.tone === "danger" ? "failed" : "own",
    state,
    number,
    word,
    reason: named === null && life.words === FAILED_WORD ? life.fact : null,
    crew: life.crew,
    yours: life.yours,
    said: saidOnce([
      life.phase === null ? null : WORK_PHASE_WORDS[life.phase],
      number,
      life.words,
      life.fact,
      input.age,
    ]),
  };
}

/** Why a held task's needs broke, as its row and sheet say it. */
export function brokenWords(broken: ReadonlyArray<BoardNeed>): string {
  return listed(
    broken.map((need) => {
      const what = quoted(need.title);
      switch (need.ended) {
        case "failed":
          return `${what} failed`;
        case "stopped":
          return `${what} was stopped`;
        case "dropped":
          return `${what} was dropped`;
        default:
          return `${what} ended`;
      }
    }),
  );
}

/** “A”, “A and B”, “A, B and C”. */
export function listed(said: ReadonlyArray<string>): string {
  if (said.length <= 1) return said.join("");
  return `${said.slice(0, -1).join(", ")} and ${said.at(-1) ?? ""}`;
}

/**
 * The row the keyboard stands on, among the rows shown in order: the one it was moved to last,
 * else the task open in its panel, else the first; `step` moves it one row down (1) or up (-1),
 * held at the list's ends. Enter opens this row, never another.
 */
export function activeTask(
  shown: ReadonlyArray<string>,
  cursor: string | null,
  selected: string | null,
  step: -1 | 0 | 1 = 0,
): string | null {
  const at = [cursor, selected].find((id): id is string => id !== null && shown.includes(id));
  const from = at === undefined ? 0 : shown.indexOf(at);
  return shown[Math.min(shown.length - 1, Math.max(0, from + step))] ?? null;
}

/**
 * A taken task's presses, in the words every surface that offers them says — its Board row, its
 * panel, its conversation's header: Mark done, and Put back (on the Board's queue, for another).
 */
export const TAKEN_TASK_PRESSES = {
  done: "Mark done",
  release: "Put back",
  /** Put back's accessible name: where it goes. */
  releaseName: "Put back on the Board",
  /** What pressing a task's holder on its sheet does: its conversation opens. */
  conversation: "Open its conversation",
} as const;

/** A press the reader makes on a task. */
export type TaskVerb = "approve" | "drop" | "take" | "review" | "done" | "answer" | "retry";

/**
 * What the reader may do with a task, as its row and its panel offer it: the one press that is
 * their next act (`primary`) — Accept a task held for approval where HQ asks the reader that (and
 * beside it in the panel, Dismiss), Let its Mate try a failed run again where HQ asks the reader that,
 * Drop a need that broke, Take, Review its change, Mark done, Answer its Mate — and beside it in
 * the panel, the rest the rules let them: Put back, Mark done, Stop. A write under way offers
 * nothing until it lands.
 */
export function taskVerbs(input: {
  readonly row: BoardRow;
  /** The task's verbs as the rules offer them (`boardOffers`); `undefined`: none. */
  readonly offer: BoardTaskOffer | undefined;
  readonly press: RowPress;
}): {
  readonly primary: TaskVerb | null;
  readonly release: boolean;
  readonly done: boolean;
  readonly stop: boolean;
  /** Dismiss a task held for approval, beside its Accept. */
  readonly dismiss: boolean;
  /** The Mates its ··· Hand to… offers; empty, none. */
  readonly handTo: ReadonlyArray<BoardMate>;
  /** Its ··· Move to the top of Backlog. */
  readonly top: boolean;
} {
  const { row, offer, press } = input;
  if (offer === undefined || press.kind === "working")
    return {
      primary: null,
      release: false,
      done: false,
      stop: false,
      dismiss: false,
      handTo: [],
      top: false,
    };
  const answersOnBoard = row.answer !== undefined && row.question !== null;
  // Only HQ's ask says who may accept a task from outside the team.
  const approves = row.status === "approval" && row.need === "approve";
  const primary: TaskVerb | null = approves
    ? "approve"
    : row.status === "failed" && row.need === "retry"
      ? "retry"
      : offer.dropNeed && row.broken.length > 0
        ? "drop"
        : offer.takeInto.length > 0
          ? "take"
          : row.status === "review" && row.change !== null
            ? "review"
            : offer.done && row.answered
              ? "done"
              : answersOnBoard
                ? "answer"
                : null;
  return {
    primary,
    release: offer.release,
    done: offer.done && primary !== "done",
    stop: offer.stop && row.status !== "stopping",
    dismiss: approves,
    handTo: offer.handTo,
    top: offer.top,
  };
}

/** “Set up the database”, or “a task that ended” where the read no longer holds it. */
const quoted = (title: string | null) => (title === null ? "a task that ended" : `“${title}”`);

/** What a write to a task under way says in its row. */
const UNDER_WAY: Readonly<Partial<Record<TaskSourceWrite["kind"], string>>> = {
  "task-stop": "Stopping…",
  "task-need-drop": "Dropping the need…",
  "task-take": "Taking it…",
  "task-release": "Releasing…",
  "task-done": "Marking it done…",
  "task-approve": "Accepting…",
  "task-dismiss": "Dismissing…",
  "task-hand": "Handing it on…",
  "task-top": "Moving it to the top…",
  "task-retry": "Asking it to try again…",
};

/**
 * Where a row's press stands: its Stop asking in the row, this account's write to the task under
 * way, or refused in HQ's words. Otherwise it rests.
 */
export function taskRowPress(input: {
  readonly taskId: string;
  /** The row whose Stop asks now; `null`: none. */
  readonly asking: string | null;
  /** This account's latest write to the task (`appTaskWrites`); absent: none. */
  readonly action: TaskWriteAction | undefined;
}): RowPress {
  if (input.asking === input.taskId) return { kind: "asking" };
  // An edit's save stands in its own fields (`taskWordsPress`).
  const action =
    input.action?.kind === "working" && input.action.verb === "task-edit"
      ? undefined
      : input.action;
  if (action?.kind === "working") return { kind: "working", words: UNDER_WAY[action.verb] ?? "…" };
  if (action?.kind === "failed" || action?.kind === "unresolved")
    return { kind: "refused", words: action.words };
  return { kind: "idle" };
}

/**
 * What a Board with no lane to draw shows: its read failure, where its tasks' read failed or its
 * changes' read failed or is not whole (`failure`), since what was not read is never "nothing";
 * else, once everything is read, that it holds no task yet; else nothing while it reads.
 */
export function emptyBoard(input: {
  readonly known: boolean;
  readonly tasks: "reading" | "known" | "failed" | "none";
  readonly failure: string | undefined;
}): "failed" | "none" | "reading" {
  if (input.tasks === "failed" || input.failure !== undefined) return "failed";
  return input.known && input.tasks === "known" ? "none" : "reading";
}

/** A Board with no task yet: what a task is for, how one gets here and how it gets done. */
export const NO_TASKS_WORDS = {
  name: "Tasks",
  none: "Nothing on the Board yet. Write a task in a Mate's chat: it goes from Backlog through review to Production here.",
} as const;

/**
 * Where a task's words stand in its panel: read; edited in place (`editing`, its save under way or
 * refused in HQ's words since it was sent); or its message box open to tell its Mate (`telling`).
 */
export type WordsPress =
  | { readonly kind: "reading" }
  | { readonly kind: "editing"; readonly saving: boolean; readonly refused: string | null }
  | { readonly kind: "telling" };

/**
 * A task's words as its panel draws them: the reader's open edit or message box (`open`, this
 * tab's own, the task it is on and whether a save was sent since it opened) over this account's
 * latest write to the task (`appTaskWrites`).
 */
export function taskWordsPress(input: {
  readonly taskId: string;
  readonly open: {
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null;
  readonly action: TaskWriteAction | undefined;
}): WordsPress {
  const { open, action } = input;
  if (open === null || open.taskId !== input.taskId) return { kind: "reading" };
  if (open.kind === "telling") return { kind: "telling" };
  // Since its save was sent, the task's latest write is that save.
  const edit = open.sent ? action : undefined;
  return {
    kind: "editing",
    saving: edit?.kind === "working" && edit.verb === "task-edit",
    refused: edit?.kind === "failed" || edit?.kind === "unresolved" ? edit.words : null,
  };
}
