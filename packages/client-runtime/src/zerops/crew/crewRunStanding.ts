import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { HourClock } from "@t3tools/shared/dateWords";
import {
  CREW_NO_CODE_TASK_STATES,
  crewNeedKind,
  type CrewAttention,
  type CrewLandingMode,
  type CrewRun,
  type CrewRunEndReceipt,
  type CrewRunOptions,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS, type MateMarkState } from "@t3tools/shared/brand";
import { crewCountsAsPiece, crewOffPlan, crewTaskOfRun } from "@t3tools/shared/crewPieces";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";

import { matePose } from "../matePose.ts";
import { crewAcceptWaits, crewLeadJudges } from "./builderWork.ts";
import { mateCrews } from "./crewLineUp.ts";
import { crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import {
  CREW_BROKE_WORDS,
  CREW_COPIES_READYING,
  CREW_PIECE_HISTORY_WORDS,
  CREW_COPY_READYING,
  CREW_MINI_NEEDS_WORD,
  CREW_MODE_PRESS,
  CREW_MODE_PRESS_LINES,
  CREW_PROCESS_WORDS,
  CREW_WAITING_ON_YOU,
  CREW_YOUR_ROW,
  CREW_WORKING_WITH_YOU,
  CREW_WORKS_WHEN_ASKED,
  CREW_WRAPPING_UP,
  crewAskedLeadWord,
  crewStoppedWithLeadWord,
  crewLeadFinishesWords,
  crewBrokenCopyWord,
  crewBrokeWords,
  crewInCodeWord,
  crewLineAsksWord,
  crewLineBrokenWord,
  crewLineNeedsWord,
  crewLineReadyWord,
  crewJobLine,
  crewHeldPhrase,
  crewLimitAgent,
  crewLimitWords,
  crewTaskName,
  crewCopyWithMate,
  crewNamingTheMate,
  crewNeedAct,
  crewNeedSentence,
  crewOnItsOwnWord,
  crewPieceWords,
  crewPossessive,
  crewReviewAct,
  crewReadyWords,
  crewPlanLeft,
  crewRunKeepsWords,
  crewRunLimitParts,
  crewStoppedWords,
  formatCrewDuration,
  crewClaimLapsedWords,
  crewShowOnDevAsk,
  crewAcceptWaitsWords,
  crewShowFailedWords,
  CREW_PULSE_WORDS,
} from "./phrases.ts";

export type CrewRunPhase =
  | "proposed"
  | "unavailable"
  | "elsewhere"
  | "starting"
  | "late"
  | "refused"
  | "planning"
  | "running"
  | "paused"
  | "finishing"
  | "stopped"
  | "ended";

export interface CrewRunDetail {
  readonly snapshot: Pick<
    CrewSnapshot,
    "status" | "board" | "crewmates" | "attention" | "hosts" | "starting" | "operations"
  > | null;
  /** Omit for the crew's current run. A card can also name an older run or a proposal. */
  readonly card?: {
    readonly ask: string;
    readonly proposes: boolean;
    readonly report?: Pick<CrewRunEndReceipt, "run">;
    /** A proposal that cannot tell which of the Mate's crews it is for: the person picks first. */
    readonly picks?: true;
  };
  readonly mateName: string;
  readonly nowMs: number;
  /** The reader's clock, which a time of day on the run is said on. */
  readonly clock: HourClock;
  readonly working: ReadonlySet<string>;
  /** Resolved thread faces, if the consumer has joined the crew's conversations. */
  readonly faces?: ReadonlyMap<string, MateMarkState>;
  readonly meter: CrewMeter;
  readonly plan?: string;
  readonly acts: boolean;
  readonly watching?: boolean;
  /** The attention row's action owner has an action that can carry the piece on. */
  readonly canFix: (need: CrewAttention) => boolean;
  /** An offered action on the Board, after its access and currentness decision. */
  readonly boardAction?: (need: CrewAttention) => "review" | "answer" | "ask" | null;
}

/**
 * A run's count of its pieces in its Mate's code, where a count says something: a run of more
 * than one piece. A run of one piece has none, its piece's own mark and word say where it is: an
 * empty meter and "0/1" beside a building piece, or a full one beside a piece in, say nothing more.
 * Every surface that counts a run's pieces in its Mate's code reads it: the work card's Build, the
 * run's card, the Crew tab's task, the Board's row.
 */
export function crewPiecesCounted(
  done: number,
  total: number,
): { readonly done: number; readonly total: number } | null {
  return total > 1 ? { done, total } : null;
}

export interface CrewRunOverview {
  readonly overview: CrewDigest;
  readonly mine: boolean;
  readonly current: boolean;
}

/** The first of the pieces `ids` names that is not in yet: what a piece waits for. */
export const crewPieceAfter = (
  ids: ReadonlyArray<string>,
  tasksById: ReadonlyMap<string, CrewTask>,
): CrewTask | undefined =>
  ids
    .map((id) => tasksById.get(id))
    .find(
      (task) =>
        task !== undefined && task.state !== "landed" && !CREW_NO_CODE_TASK_STATES.has(task.state),
    );

type CrewPiece =
  | { readonly lane: "off"; readonly kind: null }
  | { readonly lane: "code"; readonly kind: "added" }
  | { readonly lane: "plan"; readonly kind: "next" }
  | { readonly lane: "review"; readonly kind: "ready" | "theirs" }
  /** `byLead`: its lead judges it (`crewLeadJudges`); else its reviewers or its check do. */
  | { readonly lane: "review"; readonly kind: "checking"; readonly byLead?: true }
  | { readonly lane: "build"; readonly kind: "asks" | "theirs" | "broke" | "builds" | "waits" };

type PlacedPiece = CrewPiece & {
  readonly task: CrewTask;
  readonly need?: CrewAttention | undefined;
  readonly after?: CrewTask | undefined;
};

type WaitAbout =
  | { readonly kind: "plan" | "copy" | "paused" | "late" }
  /**
   * A piece that broke, its checks failing or otherwise: on whom it stands, and its row's kind
   * (`crewNeedKind`) where a row says what broke it; `null` for none.
   */
  | { readonly kind: "fails" | "stuck"; readonly who: string; readonly row: string | null }
  | { readonly kind: "review"; readonly pieces: number }
  | { readonly kind: "asks"; readonly who: string }
  /** The lead planned nothing and nothing else moves the run: its last words wait on the reader. */
  | { readonly kind: "idle"; readonly who: string }
  /**
   * Its pieces stand with nobody at work and nothing under way, and its lead, woken for it, left it
   * so (or it has no lead): its lead's last words wait on the reader.
   */
  | { readonly kind: "still"; readonly who: string | null }
  /** Every piece is in and there is no lead to finish the run. */
  | { readonly kind: "finish" }
  /** Every piece is in and the lead did not finish the run: its last words wait on the reader. */
  | {
      readonly kind: "unfinished";
      readonly who: string;
      /** Its landed work moved, so no finish verifies it: Stop keeps what landed. */
      readonly moved: boolean;
    }
  /** A crewmate asks to show its work on the shared dev site; no piece needs to stand for it. */
  | { readonly kind: "dev"; readonly who: string }
  /**
   * A login holds its crewmates' work (its `usage-limit` row): its plan used up, or at the run's
   * usage stop with some of it `left`. `held`: the crewmates it holds, by name; `handles`: the same.
   */
  | {
      readonly kind: "held";
      readonly held: ReadonlyArray<string>;
      readonly handles: ReadonlyArray<string>;
      readonly agent: string;
      /** What is left of the plan at the run's usage stop ("17%"); `null` where it is used up. */
      readonly left: string | null;
    };

type WaitTarget = {
  readonly face?: string | null | undefined;
  readonly task?: CrewTask | undefined;
  readonly need?: CrewAttention | undefined;
};

const BUILDING: ReadonlySet<CrewTask["state"]> = new Set([
  "working",
  "rework",
  "merging",
  "checking",
  "landing",
]);
const REVIEWING: ReadonlySet<CrewTask["state"]> = new Set(["review", "ready", "waiting-on-you"]);
const BROKE: ReadonlySet<string> = new Set(Object.keys(CREW_BROKE_WORDS));
const REVIEW_WAIT: ReadonlySet<CrewAttention["kind"]> = new Set([
  "ready-to-land",
  "review-wait",
  "landing-wait",
]);
/**
 * A crew piece as its own sheet tells it: how long its builder took to build it, from its latest
 * attempt's start to when it came to the person to accept (or, once in, to when it went in), and
 * what happened to it, oldest first: who planned or gave it, its Accept into the plan, the
 * question answered on it, each reviewer's verdict on it (its `reviews`: a send-back it was built
 * again after, too), built (while it waits to be accepted), added to its Mate's code. A moment
 * with no time is not told.
 */
export function crewPieceStory(
  task: CrewTask,
  attention: ReadonlyArray<CrewAttention>,
  names: {
    readonly builder: string;
    readonly lead: string | undefined;
    readonly mate: string;
    /** Who gave it, where a person did. */
    readonly person: string;
  },
  reviews: ReadonlyArray<{ readonly reviewer: string; readonly verdict: CrewTask["verdict"] }> = [],
): {
  readonly builtMs: number | undefined;
  readonly history: ReadonlyArray<{ readonly words: string; readonly at: string }>;
} {
  const readyAt = attention.find(
    (need) => need.taskId === task.id && REVIEW_WAIT.has(need.kind),
  )?.at;
  const builtAt = readyAt ?? task.landedAt ?? undefined;
  const begunAt = task.begunAt ?? task.startedAt;
  const builtMs =
    begunAt === undefined || builtAt === undefined
      ? undefined
      : Date.parse(builtAt) - Date.parse(begunAt);
  const words = CREW_PIECE_HISTORY_WORDS;
  const moments: ReadonlyArray<{ readonly words: string; readonly at: string | undefined }> = [
    {
      words:
        task.source === "lead"
          ? words.planned(names.lead ?? "the lead")
          : words.given(names.person),
      at: task.createdAt,
    },
    { words: words.accepted, at: task.acceptedAt },
    { words: words.answered(names.builder), at: task.answered?.at },
    ...reviews.map(({ reviewer, verdict }) => ({
      words: verdict?.verdict === "reject" ? words.sentBack(reviewer) : words.checked(reviewer),
      at: verdict?.at,
    })),
    { words: words.built(names.builder), at: readyAt },
    { words: words.added(names.mate), at: task.landedAt ?? undefined },
  ];
  return {
    builtMs: builtMs === undefined || builtMs < 0 ? undefined : builtMs,
    history: moments
      .flatMap((moment) =>
        moment.at === undefined ? [] : [{ words: moment.words, at: moment.at }],
      )
      .sort((left, right) => Date.parse(left.at) - Date.parse(right.at)),
  };
}

/** Where a run the person starts stops: with 5% of a plan left, where a plan limits the crew. */
export const crewUsageStop = (meter: CrewMeter): number | null =>
  crewShowsPlan(meter) ? 95 : null;

/**
 * Who adds a finished piece to the Mate's code when the person picks nobody: the lead, after its
 * review, in a crew with a lead; the person, in a crew without one.
 */
export const crewDefaultLanding = (hasLead: boolean): CrewLandingMode =>
  hasLead ? "lead" : "person";

/**
 * How a run the person starts works, whatever starts it (a task's card, Give it a task, the Board's
 * Take): it stops where `crewUsageStop` says, each finished piece lands as `crewDefaultLanding`
 * says, and crewmates ask before they show work on dev. A run has no spend or time limit, and
 * whether its lead asks first is the crew's own setting, which the Mate reads.
 */
export const crewStartOptions = (meter: CrewMeter, hasLead: boolean): CrewRunOptions => ({
  stopAtUsagePercent: crewUsageStop(meter),
  landing: crewDefaultLanding(hasLead),
  devGrant: false,
});
const PHASE_WORDS = {
  proposed: null,
  unavailable: null,
  elsewhere: null,
  starting: "Starting",
  late: "Starting",
  refused: null,
  planning: "Planning",
  running: null,
  paused: "Paused",
  finishing: CREW_WRAPPING_UP,
  stopped: "Stopped",
  ended: "Finished",
} as const satisfies Readonly<Record<CrewRunPhase, string | null>>;

/**
 * How many of a run's pieces of work are in its Mate's code, of how many on its plan: the one
 * count every surface says of a run (its card's meter, a Draft's step of the crew's work). A
 * review piece is drawn, never counted.
 */
export function crewRunPieceCount(
  tasks: ReadonlyArray<CrewTask>,
  run: CrewRun | null,
): { readonly inCode: number; readonly total: number } {
  return crewPieceCount(crewRunTasks(tasks, run));
}

function crewPieceCount(tasks: ReadonlyArray<CrewTask>) {
  const counted = tasks.filter((task) => !crewOffPlan(task) && crewCountsAsPiece(task));
  return {
    inCode: counted.filter((task) => task.state === "landed").length,
    total: counted.length,
  };
}

/**
 * Where a piece stands among its run's pieces, as the run's card counts them ("Piece 2 of 4"): the
 * run's own pieces on its plan, in number order; with no run, the crew's pieces on any plan.
 * `null` for a piece off the plan.
 */
export function crewPieceOrdinal(
  tasks: ReadonlyArray<CrewTask>,
  run: CrewRun | null,
  taskId: string,
): { readonly at: number; readonly of: number } | null {
  const pieces = crewRunTasks(tasks, run).filter(
    (task) => !crewOffPlan(task) && crewCountsAsPiece(task),
  );
  const at = pieces.findIndex((task) => task.id === taskId);
  return at < 0 ? null : { at: at + 1, of: pieces.length };
}

/**
 * A run's tasks in its plan's order: those made since it began, and earlier ones it carries on
 * (not yet in the code when it began); every task where no run is.
 */
export function crewRunTasks(tasks: ReadonlyArray<CrewTask>, run: CrewRun | null) {
  if (run === null) return tasks;
  const start = Date.parse(run.startedAt);
  return tasks
    .filter((task) =>
      crewTaskOfRun(
        {
          state: task.state,
          createdAt: Date.parse(task.createdAt),
          landedAt: task.landedAt === null ? null : Date.parse(task.landedAt),
        },
        start,
      ),
    )
    .sort((left, right) => left.number - right.number);
}

function placePiece(
  task: CrewTask,
  needs: ReadonlyArray<CrewAttention>,
  run: CrewRun | null,
  working: ReadonlySet<string>,
  acts: boolean,
): PlacedPiece {
  if (crewOffPlan(task)) return { task, lane: "off", kind: null };
  if (task.state === "landed") return { task, lane: "code", kind: "added" };
  // Stopped, and its lead has it first: nothing of it waits on the reader while the lead decides.
  if (task.withLead === true) return { task, lane: "build", kind: "waits" };
  const broke = needs.find((need) => BROKE.has(need.kind));
  if (broke !== undefined || task.state === "parked")
    return { task, lane: "build", kind: "broke", need: broke };
  if (REVIEWING.has(task.state)) {
    const need = needs.find((need) => REVIEW_WAIT.has(need.kind));
    // Its reviewers judge it, or its builder's turn runs: its Accept waits (`crewAcceptWaits`), so
    // it is being checked, never yet the reader's to accept.
    const acceptWaits = crewAcceptWaits(task, [
      { handle: task.owner, name: task.owner, working: working.has(task.owner) },
    ]);
    if (acceptWaits !== null) return { task, lane: "review", kind: "checking", need };
    // Its check lets it in, or its lead judges it: the reader's only where neither does.
    if (crewLeadJudges(task, run, needs))
      return { task, lane: "review", kind: "checking", byLead: true, need };
    if (run?.options.landing === "check" && task.state !== "waiting-on-you")
      return { task, lane: "review", kind: "checking", need };
    // Its lead let it in, and its run lands it once nothing holds it: a press owed is a row of its own.
    if (run?.options.landing === "lead" && task.state === "ready" && need === undefined)
      return { task, lane: "review", kind: "checking" };
    return { task, lane: "review", kind: acts ? "ready" : "theirs", need };
  }
  const question = needs.find((need) => need.kind === "question");
  if (task.state === "blocked" && question !== undefined)
    return { task, lane: "build", kind: acts ? "asks" : "theirs", need: question };
  if (BUILDING.has(task.state) || task.state === "blocked")
    return { task, lane: "build", kind: working.has(task.owner) ? "builds" : "waits" };
  return { task, lane: "plan", kind: "next" };
}

export function crewRunPhase(run: CrewRun, hasPieces = true) {
  switch (run.state) {
    case "finished":
      return "ended";
    case "stopped":
      return "stopped";
    case "finishing":
      return "finishing";
    case "paused":
      return "paused";
    case "running":
      return hasPieces ? "running" : "planning";
  }
}

export function crewRunActive(
  run: CrewRun | null,
): run is CrewRun & { readonly state: "running" | "paused" | "finishing" } {
  return run?.state === "running" || run?.state === "paused" || run?.state === "finishing";
}

export function crewRunOfCard(run: CrewRun | null, ask: string | null): CrewRun | null {
  return run !== null && (ask === null || run.ask === ask) ? run : null;
}

export function crewRunClockStart(run: CrewRun | null) {
  return run?.state === "running" ? run.countingFrom : null;
}

function startNote(snapshot: Pick<CrewSnapshot, "attention"> | null, ask: string | undefined) {
  return ask === undefined
    ? undefined
    : snapshot?.attention.find((note) => note.kind === "draft-refused" && note.ask === ask);
}

/**
 * Why the crew refused the start a card's press sent, in the crew's words, until it starts again;
 * `null` for none, and for a start the crew's last work held back (`crewStartUnshipped`).
 */
export function crewStartRefused(
  snapshot: Pick<CrewSnapshot, "attention" | "starting"> | null,
  ask: string,
): string | null {
  const note = snapshot?.starting?.ask === ask ? undefined : startNote(snapshot, ask);
  return note?.unshipped === true ? null : (note?.text ?? null);
}

/**
 * A start on main a card's press sent that the crew refused because a builder's copy holds the
 * crew's last work, which no Draft has yet (`CrewAttention.unshipped`): the refusal's words, which
 * the Mate is asked to ship from the card's conversation; `null` for none.
 */
export function crewStartUnshipped(
  snapshot: Pick<CrewSnapshot, "attention" | "starting"> | null,
  ask: string,
): string | null {
  const note = snapshot?.starting?.ask === ask ? undefined : startNote(snapshot, ask);
  return note?.unshipped === true ? note.text : null;
}

/**
 * Why a start a task's card offers cannot begin until the Mate acts, in the crew's own words:
 * `offMain`, a builder's dev service stands off main, which the crew says before any press
 * (`CrewSnapshot.landing`, the verdict the start press and the Crew tab's Give it a task read) and
 * which holds only a start in no Draft; `unshipped`, the crew's last work is in no Draft yet
 * (`crewStartUnshipped`). The card says it with the one press that asks the Mate.
 */
export interface CrewStartHeld {
  readonly kind: "offMain" | "unshipped";
  readonly refusal: string;
}

export function crewStartHeld(
  snapshot: Pick<CrewSnapshot, "attention" | "starting" | "landing"> | null,
  ask: string,
  /** The start names a Draft to work in. */
  inDraft: boolean,
): CrewStartHeld | null {
  const offMain = inDraft ? null : (snapshot?.landing?.refusal ?? null);
  if (offMain !== null) return { kind: "offMain", refusal: offMain };
  const unshipped = crewStartUnshipped(snapshot, ask);
  return unshipped === null ? null : { kind: "unshipped", refusal: unshipped };
}

/**
 * A crew still to be made, whose create and start the crew refused for where the run lands
 * (`off-main`): held off main on the crew's words, as a standing crew's start is
 * (`crewStartHeld`), never a bare error; `null` for any other failure.
 */
export function crewCreateHeld(
  failure: { readonly reason: string | null; readonly detail: string | null } | null,
): CrewStartHeld | null {
  return failure?.reason === "off-main" && failure.detail !== null
    ? { kind: "offMain", refusal: failure.detail }
    : null;
}

function waitWords(wait: WaitAbout): string {
  switch (wait.kind) {
    case "plan":
      return "Plan to start";
    case "review":
      return `${wait.pieces} to review`;
    case "asks":
      return `${wait.who} asks`;
    case "idle":
      return `${wait.who} planned nothing`;
    case "still":
      return CREW_PULSE_WORDS.still;
    case "unfinished":
      return `${wait.who} couldn't finish`;
    case "finish":
      return "Everything is in";
    case "dev":
      return crewShowOnDevAsk(wait.who);
    // Said as its row's act where a row says what broke it ("Change Pax's model").
    case "fails":
    case "stuck":
      return wait.row !== null
        ? crewNeedAct(wait.who, { kind: "row", row: wait.row }).phrase
        : wait.kind === "fails"
          ? "A check fails"
          : "A piece is stuck";
    case "copy":
      return "A copy failed";
    case "paused":
      return CREW_PULSE_WORDS.paused;
    case "late":
      return "A copy is late";
    case "held":
      return wait.left === null
        ? `${wait.agent}'s plan is used up`
        : `${crewHeldPhrase(wait.held, wait.agent)}: ${wait.left} left`;
  }
}

/**
 * The reader's move a wait asks for, as an act and whose work it is on ("Accept Nell's plan",
 * "Answer Pax"), in the words every list of what waits says it in (`crewNeedAct`): what a crewmate
 * asks of them, or its built piece. The task's card heads the reader's part with it and its folded
 * row says it. `null` for a wait that asks no act of its own (work that broke, a run that
 * stopped): that one says why it stands, and its press says the way on.
 */
function waitMove(about: WaitAbout, who: string | null): string | null {
  if (who === null) return null;
  const act = (row: CrewAttention["kind"]) => crewNeedAct(who, { kind: "row", row }).phrase;
  switch (about.kind) {
    case "plan":
      return act("plan");
    case "review":
      return crewReviewAct(who, about.pieces);
    case "asks":
      return act("question");
    case "idle":
      return act("nothing-planned");
    case "still":
      return act("stands-still");
    // Its landed work moved: no finish verifies it, so none is asked.
    case "unfinished":
      return about.moved ? null : act("finish-left");
    case "finish":
      return act("finish-left");
    case "dev":
      return act("show-on-dev");
    case "held":
      return crewHeldPhrase(about.held, about.agent);
    default:
      return null;
  }
}

/** The waits on the run itself, which no row of the crew's stands for: counted on their own. */
const OF_THE_RUN: ReadonlySet<WaitAbout["kind"]> = new Set(["paused", "finish"]);

/**
 * The waits in which the crewmate a wait is about itself asks the reader something (its plan's
 * Accept, an answer, a say on its limit): its face shows that it asks. In every other wait the
 * move is the reader's alone, on work that is done, broke or stopped.
 */
const CREWMATE_ASKS: ReadonlySet<WaitAbout["kind"]> = new Set([
  "plan",
  "asks",
  "idle",
  "still",
  "unfinished",
  "dev",
  "held",
]);

function groupBy<Value, Key>(values: ReadonlyArray<Value>, keyOf: (value: Value) => Key) {
  const grouped = new Map<Key, Value[]>();
  for (const value of values) {
    const key = keyOf(value);
    const group = grouped.get(key);
    if (group === undefined) grouped.set(key, [value]);
    else group.push(value);
  }
  return grouped;
}

/** Whom a row stands on: its crewmate, or every one a held login's row holds. */
type CrewNeedOn = {
  readonly handle: string | null;
  readonly limit?: { readonly handles?: ReadonlyArray<string> | undefined } | undefined;
};

/** Attention without an attached seat stands on the lead's row, or the first seat's. */
function needsByHandle<Row extends CrewNeedOn>(
  needs: ReadonlyArray<Row>,
  handles: ReadonlySet<string>,
  fallback: string | null,
): ReadonlyMap<string | null, ReadonlyArray<Row>> {
  const on = needs.flatMap((need) =>
    (need.limit?.handles ?? [need.handle]).map((handle) => ({
      need,
      handle: needHandle(handle, (id) => handles.has(id), fallback),
    })),
  );
  return new Map(
    [...groupBy(on, ({ handle }) => handle)].map(([handle, rows]) => [
      handle,
      rows.map(({ need }) => need),
    ]),
  );
}

function needHandle(
  handle: string | null,
  keeps: (handle: string) => boolean,
  fallback: string | null,
): string | null {
  return handle !== null && keeps(handle) ? handle : fallback;
}

/** What each crew row is responsible for, regardless of which surface draws it. */
export function crewNeedsByHandle<Row extends CrewNeedOn>(
  needs: ReadonlyArray<Row>,
  crew: ReadonlyArray<Pick<Crewmate, "handle" | "kind">>,
) {
  return needsByHandle(
    needs,
    new Set(crew.map((mate) => mate.handle)),
    crew.find((mate) => mate.kind === "lead")?.handle ?? crew[0]?.handle ?? null,
  );
}

/**
 * The crewmates something of their crew waits on the reader for (`crewNeedsByHandle`): what a
 * face's corner says, on every surface that draws the crew.
 */
export function crewAsking(
  needs: ReadonlyArray<CrewNeedOn>,
  crew: ReadonlyArray<Pick<Crewmate, "handle" | "kind">>,
): ReadonlySet<string> {
  return new Set(
    [...crewNeedsByHandle(needs, crew).keys()].filter(
      (handle): handle is string => handle !== null,
    ),
  );
}

export function crewNeedOwner(
  need: { readonly handle: string | null },
  crew: ReadonlyArray<Pick<Crewmate, "handle" | "kind">>,
): string | null {
  return needHandle(
    need.handle,
    (handle) => crew.some((mate) => mate.handle === handle),
    crew.find((mate) => mate.kind === "lead")?.handle ?? crew[0]?.handle ?? null,
  );
}

const crewNeedBroken = (kind: string) => kind === "check-failed" || kind === "copy-missing";

function only<Need extends { readonly kind: string }>(needs: ReadonlyArray<Need>, kind: string) {
  return needs.length > 0 && needs.every((need) => need.kind === kind);
}

function crewFace(
  base: MateMarkState,
  working: boolean,
  readying: boolean,
  broken: boolean,
  needs: ReadonlyArray<{ readonly kind: string }>,
) {
  const needsYou = needs.length > 0;
  const face = working
    ? "working"
    : needsYou
      ? only(needs, "ready-to-land")
        ? "done"
        : "needs"
      : matePose(base === "sleep" ? "idle" : base, { life: readying ? "coming" : "up" });
  const mark =
    broken || needs.some((need) => crewNeedBroken(need.kind))
      ? "failed"
      : needsYou
        ? "attention"
        : null;
  return { face, mark, needsYou } as const;
}

function copyStanding(mate: Pick<Crewmate, "lane">, mateName: string) {
  const { lane } = mate;
  return {
    // A pool builder between runs holds no copy and waits on none: its next run gets it one.
    ready: lane === null || lane.state === "ready" || lane.state === "unheld",
    readying:
      lane?.state === "creating"
        ? CREW_COPY_READYING
        : lane?.state === "setting-up"
          ? "Setting up its copy"
          : null,
    broken: lane === null ? null : crewBrokenCopyWord(lane, mateName),
    retry: lane?.state === "failed",
  };
}

const AT_WORK = { writer: "Building", reader: "Reviewing", lead: "Planning" } as const;

export function crewRowStanding(input: {
  readonly mate: Crewmate;
  readonly needs: ReadonlyArray<CrewAttention>;
  readonly snapshot: Pick<CrewSnapshot, "board" | "hosts" | "crewmates" | "operations">;
  readonly face: MateMarkState;
  readonly working: boolean;
  readonly mateName: string;
  readonly clock: HourClock;
}) {
  const { mate, needs, snapshot, face, working, mateName, clock } = input;
  const copy = copyStanding(mate, mateName);
  const asked = needs.filter((need) => need.kind !== "plan");
  const onTask =
    snapshot.board.tasks.find((task) => task.id === mate.openTaskId) ??
    snapshot.board.tasks.find((task) => asked.some((need) => need.taskId === task.id)) ??
    null;
  const broken = asked.some((need) => need.kind === "copy-missing") ? null : copy.broken;
  const pending = snapshot.operations?.findLast(
    (operation) =>
      operation.handle === mate.handle &&
      operation.status === "running" &&
      operation.stage !== "dispatched",
  );
  return {
    handle: mate.handle,
    name: mate.displayName,
    ...crewFace(
      face,
      working || pending !== undefined,
      copy.readying !== null,
      broken !== null,
      needs,
    ),
    copy,
    broken,
    pending,
    onTask,
    plan: needs.length !== asked.length,
    needs: asked.map((need) => {
      const task =
        need.taskId === onTask?.id
          ? undefined
          : snapshot.board.tasks.find((each) => each.id === need.taskId);
      const words =
        need.kind === "ready-to-land"
          ? crewReadyWords(mateName)
          : crewNeedSentence(need, snapshot, mateName, clock);
      return {
        need,
        words: task === undefined ? words : `${task.title} · ${words}`,
        broken: crewNeedBroken(need.kind),
      };
    }),
  };
}

const BOARD_ORDER: Readonly<Record<CrewTask["state"], number>> = {
  working: 1,
  rework: 1,
  blocked: 1,
  checking: 2,
  merging: 2,
  review: 2,
  ready: 2,
  landing: 2,
  "waiting-on-you": 2,
  proposed: 3,
  queued: 3,
  landed: 4,
  answered: 4,
  reviewed: 4,
  parked: 5,
  discarded: 5,
};

function detailedStanding(digest: CrewRunDetail, run: CrewRun | null) {
  const { snapshot, card, mateName, working, nowMs, clock, acts, meter, plan } = digest;
  const crew = snapshot?.crewmates ?? [];
  const tasks = snapshot?.board.tasks ?? [];
  const attention = snapshot?.attention ?? [];
  const lead = crew.find((mate) => mate.kind === "lead");
  const nameOf = (handle: string) =>
    crew.find((mate) => mate.handle === handle)?.displayName ?? "The crew";
  const rowsByTask = groupBy(attention, (need) => need.taskId);
  const rowsByHandle = crewNeedsByHandle(attention, crew);
  const starting = snapshot?.starting;
  const ownStart =
    starting !== undefined && (card === undefined || starting.ask === card.ask)
      ? starting
      : undefined;
  const ownRun = crewRunOfCard(run, card?.ask ?? null);
  const reported =
    card?.report !== undefined &&
    ownStart === undefined &&
    (ownRun === null || ownRun.id === card.report.run);
  const rows =
    snapshot === null
      ? []
      : crew.map((mate) =>
          crewRowStanding({
            mate,
            needs: rowsByHandle.get(mate.handle) ?? [],
            snapshot,
            face: digest.faces?.get(mate.handle) ?? "idle",
            working: working.has(mate.handle),
            mateName,
            clock,
          }),
        );
  const copyInProgress = rows.filter((row) => row.copy.readying !== null);
  const copies = rows.flatMap((row) =>
    row.copy.broken === null ? [] : [{ handle: row.handle, words: row.copy.broken }],
  );
  const brokenCopy = copies[0];
  const selectedTasks =
    ownStart !== undefined || (ownRun === null && card !== undefined)
      ? []
      : crewRunTasks(tasks, ownRun);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const pieces = selectedTasks.map((task) => {
    const piece = placePiece(task, rowsByTask.get(task.id) ?? [], ownRun, working, acts);
    // What it waits for: a piece it builds on, or, before it starts, the piece it reviews.
    const after =
      piece.kind === "next" || piece.kind === "waits"
        ? crewPieceAfter(
            piece.kind === "next" && task.reviews !== undefined
              ? [...task.dependsOn, task.reviews]
              : task.dependsOn,
            tasksById,
          )
        : undefined;
    return { ...piece, after };
  });
  const onPlan = pieces.filter((piece) => piece.lane !== "off");
  const { inCode, total } = crewPieceCount(selectedTasks);
  const building = onPlan.filter((piece) => piece.kind === "builds").length;
  const place = `in ${crewPossessive(mateName)} code`;
  const runProgress = {
    inCode,
    total,
    building,
    place,
    words: crewInCodeWord(inCode, total, mateName),
    compact: `${inCode}/${total}`,
    description: `${inCode} of ${total} ${oneOrMany(total, "piece is", "pieces are")} in ${crewPossessive(mateName)} code`,
  };
  const progress = total === 0 ? null : runProgress;

  const late = startNote(snapshot, ownStart?.ask);
  const refused = startNote(snapshot, card?.ask);
  const isReadying = ownRun?.state === "running" && total === 0 && copyInProgress.length > 0;
  const bringing = (count: number) =>
    count === 0
      ? PHASE_WORDS.starting
      : `Bringing the code to ${count} ${oneOrMany(count, "builder", "builders")}`;
  let phase: CrewRunPhase | null = card?.proposes === true ? "proposed" : null;
  let say: string | null = null;
  if (reported) {
    phase = ownRun?.state === "stopped" && total > 0 ? "stopped" : "ended";
  } else if (ownStart !== undefined) {
    // A copy that holds work no Draft has holds the start on the Mate, never on the reader.
    const withMate = ownStart.held?.[0];
    phase = late?.text != null && withMate === undefined ? "late" : "starting";
    say =
      withMate === undefined
        ? (late?.text ?? bringing(ownStart.waiting))
        : crewNamingTheMate(withMate.text, mateName);
  } else if (ownRun !== null) {
    phase = isReadying ? "starting" : crewRunPhase(ownRun, total > 0);
    if (isReadying) say = bringing(copyInProgress.length);
  } else if (card?.proposes === true && card.picks === true) {
    phase = "unavailable";
    say = `Which of ${crewPossessive(mateName)} crews is this for?`;
  } else if (card?.proposes === true && snapshot !== null) {
    if (refused?.text != null) {
      phase = "refused";
      say = refused.text;
    } else if (snapshot.status === "off" || snapshot.status === "none") {
      phase = "unavailable";
      say =
        snapshot.status === "off"
          ? `Crews are turned off for ${mateName}.`
          : `${mateName} has no crew yet.`;
    } else if (crewRunActive(run)) {
      phase = "elsewhere";
      say = "The crew is already at work";
    } else if (lead === undefined) {
      phase = "unavailable";
      say = `${crewPossessive(mateName)} crew has no lead to plan it.`;
    }
  }

  const ready = onPlan.filter((piece) => piece.kind === "ready");
  const planRow = attention.find((need) => need.kind === "plan");
  const leadAsks = attention.find(
    (need) => need.kind === "question" && need.taskId === null && need.handle === lead?.handle,
  );
  // The lead planned nothing and nothing else moves the run: the reader tells it how to go on.
  const leftIdle = attention.find((need) => need.kind === "nothing-planned");
  // Its pieces stand and nothing moves them: the reader tells its lead how to go on, or ends it.
  const leftStill = attention.find((need) => need.kind === "stands-still");
  // Every piece is in and the lead's finish did not go: the reader finishes it, or tells the lead.
  const leftUnfinished = attention.find((need) => need.kind === "finish-left");
  const asks = onPlan.filter(
    (piece) => piece.lane === "build" && (piece.kind === "asks" || piece.kind === "theirs"),
  );
  // A running run with every piece in its Mate's code and nothing asked: its finish comes next.
  const allIn =
    phase === "running" &&
    total > 0 &&
    inCode === total &&
    planRow === undefined &&
    leadAsks === undefined;
  // Every piece in and no lead to finish: the finish is the reader's. With a lead the crew itself
  // says when it is (`leftUnfinished`): a lead at rest here may only wait for its next turn.
  const finishIsReaders = allIn && lead === undefined;
  const builderAsks = asks[0];
  // A builder's question stands in the crew's attention whatever its piece's state (a built
  // piece's question is answered in words, never a blocked report): it waits on the reader too.
  const builderQuestion =
    builderAsks === undefined
      ? attention.find(
          (need) =>
            need.kind === "question" && need.handle !== null && need.handle !== lead?.handle,
        )
      : undefined;
  const question =
    builderAsks !== undefined
      ? { face: builderAsks.task.owner, task: builderAsks.task, need: builderAsks.need }
      : builderQuestion !== undefined
        ? {
            face: builderQuestion.handle,
            task: tasks.find((task) => task.id === builderQuestion.taskId),
            need: builderQuestion,
          }
        : leadAsks === undefined
          ? undefined
          : { face: leadAsks.handle, need: leadAsks };
  const failures = onPlan.filter((piece) => piece.kind === "broke");
  const failure = failures[0];
  // A builder whose copy waits for what only the Mate gives: said quietly, never asked of the reader.
  const waitsForMate = onPlan.find(
    (piece) => piece.task.state === "blocked" && piece.task.waitsFor === "mate",
  );
  // A builder whose ask to show its work on the shared dev site lapsed unanswered.
  const lapsed = snapshot?.crewmates.find((crewmate) => crewmate.claimLapsed !== undefined);
  /** What a builder goes on with: its open piece's title; `null` for none. */
  const crewmateNextStep = (handle: string) => {
    const open = snapshot?.crewmates.find((crewmate) => crewmate.handle === handle)?.openTaskId;
    return tasks.find((task) => task.id === open)?.title ?? null;
  };
  // A login that holds its crewmates (one row per login): their work waits until it lifts, by
  // itself at its renewal or by the reader's move. An older server's row holds its crewmate alone.
  const holds = attention.flatMap((need) => {
    if (need.kind !== "usage-limit" || need.handle === null) return [];
    const limit = need.limit ?? { login: "", resetsAt: null };
    const agent = crewLimitAgent(limit, crew.find((mate) => mate.handle === need.handle)?.login);
    return [
      {
        need,
        handles: need.limit?.handles ?? [need.handle],
        agent,
        left: limit.stop === undefined ? null : crewPlanLeft(limit.percent ?? limit.stop),
        words: crewLimitWords(limit, agent, clock),
      },
    ];
  });
  const [held] = holds;
  // Asked about a dev service, never about a piece: its task may be none.
  const devAsk = attention.find(
    (need) => need.kind === "show-on-dev" && need.host !== null && need.handle !== null,
  );
  // Everything of the crew that waits on the reader; a wait on the run itself (`OF_THE_RUN`) is one
  // more.
  const asked =
    Number(planRow !== undefined) +
    ready.length +
    asks.length +
    Number(builderQuestion !== undefined) +
    Number(leadAsks !== undefined) +
    Number(leftIdle !== undefined) +
    Number(leftStill !== undefined) +
    Number(leftUnfinished !== undefined) +
    failures.length +
    Number(brokenCopy !== undefined) +
    Number(devAsk !== undefined) +
    Number(held !== undefined);
  const since = (at: string | null | undefined) =>
    at == null ? null : formatCrewDuration(Math.max(0, nowMs - Date.parse(at)));
  const wait = (
    about: WaitAbout,
    target: WaitTarget = {},
    at: string | null | undefined = target.need?.at,
    waiting = Math.max(1, asked + Number(OF_THE_RUN.has(about.kind))),
  ) => {
    const face = target.face ?? lead?.handle ?? null;
    return {
      ...about,
      count: waiting,
      face,
      taskId: target.task?.id ?? null,
      needId: target.need?.id ?? null,
      waited: since(at),
      words: waitWords(about),
      move: waitMove(about, "who" in about ? about.who : face === null ? null : nameOf(face)),
      asks: CREWMATE_ASKS.has(about.kind),
    };
  };
  const review = ready[0];
  const running = phase === "running" || phase === "planning";
  function firstWait() {
    if (!acts) return null;
    if (phase === "late")
      return wait({ kind: "late" }, { face: late?.handle, need: late }, late?.at, 1);
    // Its limit outranks the run's own state: the reader's switch is what moves it on.
    if (held !== undefined && (running || phase === "paused"))
      return wait(
        {
          kind: "held",
          held: held.handles.map(nameOf),
          handles: held.handles,
          agent: held.agent,
          left: held.left,
        },
        {
          face: held.need.handle,
          task: tasks.find((task) => task.id === held.need.taskId),
          need: held.need,
        },
      );
    if (phase === "paused") return wait({ kind: "paused" });
    if (running && planRow !== undefined) return wait({ kind: "plan" }, { need: planRow });
    // A question waits on the reader before a piece to review: its asker is held until answered.
    if (running && question !== undefined && question.face !== null)
      return wait({ kind: "asks", who: nameOf(question.face) }, question);
    if (running && leftIdle?.handle != null)
      return wait(
        { kind: "idle", who: nameOf(leftIdle.handle) },
        { face: leftIdle.handle, need: leftIdle },
      );
    if (running && leftStill !== undefined)
      return wait(
        { kind: "still", who: leftStill.handle === null ? null : nameOf(leftStill.handle) },
        { face: leftStill.handle, need: leftStill },
      );
    if (running && leftUnfinished?.handle != null)
      return wait(
        {
          kind: "unfinished",
          who: nameOf(leftUnfinished.handle),
          moved: leftUnfinished.unverified === true,
        },
        { face: leftUnfinished.handle, need: leftUnfinished },
      );
    // So does an ask to show on the shared dev site: it lapses unanswered, a piece to review waits.
    if (running && devAsk !== undefined)
      return wait(
        { kind: "dev", who: nameOf(devAsk.handle ?? "") },
        { face: devAsk.handle, need: devAsk },
      );
    if ((running || phase === "stopped" || phase === "ended") && review !== undefined) {
      // A run that stopped or ended counts no time on: its wait says no clock.
      return wait(
        { kind: "review", pieces: ready.length },
        { face: review.task.owner, task: review.task, need: review.need },
        running
          ? ready.flatMap((piece) => (piece.need === undefined ? [] : [piece.need.at])).sort()[0]
          : null,
      );
    }
    if (!running) return null;
    if (failure !== undefined && (failure.need === undefined || digest.canFix(failure.need))) {
      return wait(
        {
          kind: failure.need?.kind === "check-failed" ? "fails" : "stuck",
          who: nameOf(failure.task.owner),
          row: failure.need === undefined ? null : crewNeedKind(failure.need),
        },
        { face: failure.task.owner, task: failure.task, need: failure.need },
      );
    }
    if (brokenCopy !== undefined) return wait({ kind: "copy" }, { face: brokenCopy.handle });
    // Every piece in and no lead to finish: the finish is the reader's.
    return finishIsReaders ? wait({ kind: "finish" }) : null;
  }

  const phaseWords = phase === null ? null : PHASE_WORDS[phase];
  const progressWords = phaseWords ?? (building === 0 ? null : `${building} building`);
  const stoppedWords = ownRun?.state === "paused" ? crewStoppedWords(ownRun, nowMs, clock) : null;
  // Paused by a refused turn, or at a limit or usage stop a past run was started with: the card
  // says why; a person's own pause needs no saying.
  if (phase === "paused" && ownRun?.reason != null && ownRun.reason !== "person")
    say = stoppedWords;
  if (
    phase === "finishing" ||
    ((phase === "stopped" || phase === "ended") && total === 0 && !reported)
  )
    say = phaseWords;
  if (running) {
    if (held !== undefined) {
      // At the stop it goes on by itself once the plan renews; used up, only by the reader's move.
      const verb =
        held.left !== null ? oneOrMany(held.handles.length, "waits", "wait") : "can't go on";
      say = `${listWords(held.handles.map(nameOf))} ${verb}: ${held.words}.`;
    } else if (question?.face != null && question.need?.text != null) {
      say = `${nameOf(question.face)} asks: ${question.need.text.trim()}`;
    } else if (leftIdle?.handle != null && leftIdle.text != null) {
      say = `${nameOf(leftIdle.handle)} planned nothing: ${leftIdle.text.trim()}`;
    } else if (leftStill?.text != null) {
      say = `${CREW_PULSE_WORDS.still}: ${leftStill.text.trim()}`;
    } else if (leftUnfinished?.handle != null && leftUnfinished.text != null) {
      say = `${nameOf(leftUnfinished.handle)} couldn't finish: ${leftUnfinished.text.trim()}`;
    } else if (leftUnfinished?.unverified === true) {
      say = CREW_PROCESS_WORDS.codeMoved(mateName);
    } else if (failure !== undefined && snapshot !== null) {
      say = failedPieceWords(failure, snapshot, mateName, nameOf, clock);
    } else if (waitsForMate !== undefined) {
      say = `${nameOf(waitsForMate.task.owner)} ${lowered(CREW_PROCESS_WORDS.pieceWaits(mateName))}`;
    } else if (brokenCopy !== undefined) {
      say = `${nameOf(brokenCopy.handle)}: ${lowered(brokenCopy.words)}`;
    } else if (lapsed !== undefined && devAsk === undefined) {
      // An ask nobody answered lapsed: said while the Mate keeps it, until the builder asks again
      // or reports its piece.
      say = crewClaimLapsedWords(nameOf(lapsed.handle), crewmateNextStep(lapsed.handle));
    } else if (allIn && lead !== undefined && !finishIsReaders) {
      say = crewLeadFinishesWords(nameOf(lead.handle), mateName);
    }
  }

  const countingFrom = crewRunClockStart(ownRun);
  const workingNow = working.size > 0 || countingFrom != null;
  const elapsedMs =
    ownRun === null
      ? null
      : ownRun.elapsedMs +
        (countingFrom == null ? 0 : Math.max(0, nowMs - Date.parse(countingFrom)));
  const parts = ownRun === null ? [] : crewRunLimitParts(ownRun, meter, plan);
  const options = (ownRun ?? run)?.options ?? crewStartOptions(meter, lead !== undefined);
  const keeps = crewRunKeepsWords(options, meter, plan);
  const figures =
    phase === "proposed" && crewShowsPlan(meter) && options.stopAtUsagePercent !== null
      ? [
          {
            kind: "plan" as const,
            words: `Stops with ${crewPlanLeft(options.stopAtUsagePercent)} of ${plan} left`,
          },
        ]
      : [];
  const limits = {
    elapsedMs,
    parts,
    words:
      ownRun === null || ownRun.state === "finished"
        ? keeps
        : parts.map((part) => part.words).join(" · "),
    keeps,
  };
  const mode = modeLine();
  function modeLine() {
    const line = (words: string, kind?: keyof typeof CREW_MODE_PRESS) => ({
      words,
      press:
        kind === undefined
          ? null
          : {
              kind,
              label: CREW_MODE_PRESS[kind],
              line:
                kind === "stop" && ownRun?.from?.task !== undefined
                  ? CREW_MODE_PRESS_LINES.stopTask
                  : CREW_MODE_PRESS_LINES[kind],
            },
    });
    const atWork = working.size > 0 || tasks.some((task) => BUILDING.has(task.state));
    if (ownRun === null || ownRun.state === "finished" || ownRun.state === "stopped") {
      if (copyInProgress.length > 0) return line(CREW_COPIES_READYING);
      if (atWork) return line(CREW_WORKING_WITH_YOU, "letItWork");
      return line(attention.length > 0 ? CREW_WAITING_ON_YOU : CREW_WORKS_WHEN_ASKED);
    }
    if (ownRun.state === "running") {
      // Nobody works while a login holds crewmates: the crew is at its limit, not waiting on you.
      if (!workingNow && held !== undefined) return line(CREW_PULSE_WORDS.limit, "stop");
      return line(
        crewOnItsOwnWord(
          workingNow ? "working" : attention.length > 0 ? "waiting-on-you" : "between",
        ),
        "stop",
      );
    }
    if (ownRun.state === "finishing") return line(PHASE_WORDS.finishing);
    const words = stoppedWords ?? crewStoppedWords(ownRun, nowMs, clock);
    return line(words, ownRun.reason === "refused" ? "tryAgain" : "resume");
  }

  const selectedWait = firstWait();
  /**
   * What a wait's move cannot say, in the words of the crewmate it is about (its question, why it
   * stopped) or of its limit; for a wait that asks no act of its own, why the run stands (`say`).
   */
  function waitDetail(wait: NonNullable<typeof selectedWait>): string | null {
    if (wait.kind === "plan" || wait.kind === "review") return null;
    if (wait.move === null) return say;
    const own = (words: string | null | undefined) => {
      const said = words?.trim() ?? "";
      return said === "" ? null : said;
    };
    switch (wait.kind) {
      case "asks":
        return own(question?.need?.text);
      case "idle":
        return own(leftIdle?.text);
      case "still":
        return own(leftStill?.text);
      case "unfinished":
        return own(leftUnfinished?.text);
      case "held":
        return held === undefined ? null : `${held.words}.`;
      default:
        return null;
    }
  }
  const waits =
    selectedWait === null ? null : { ...selectedWait, detail: waitDetail(selectedWait) };
  const referred = phase === "late" ? late?.handle : phase === "refused" ? refused?.handle : null;
  const sayFace =
    referred ??
    (running
      ? (held?.need.handle ??
        question?.face ??
        failure?.task.owner ??
        brokenCopy?.handle ??
        (allIn ? lead?.handle : undefined))
      : null) ??
    null;
  const roster = crew.map((mate, index) => {
    const { handle } = mate;
    const row = rows[index]!;
    const ownPiece = (...kinds: ReadonlyArray<PlacedPiece["kind"]>) =>
      onPlan.find((piece) => piece.task.owner === handle && kinds.includes(piece.kind));
    const stuck = ownPiece("broke");
    const asking = onPlan.find(
      (piece) =>
        piece.task.owner === handle &&
        piece.lane === "build" &&
        (piece.kind === "asks" || piece.kind === "theirs"),
    );
    const building = ownPiece("builds", "waits");
    const at = (
      state: "broke" | "late" | "asks" | "coming" | "working" | "idle",
      words: string,
    ) => ({
      handle,
      name: mate.displayName,
      tint: mate.tint,
      state,
      words: `${mate.displayName} · ${words}`,
    });
    if (row.copy.broken !== null) return at("broke", row.copy.broken);
    const hold = holds.find(({ handles }) => handles.includes(handle));
    // Whoever works all the same shows that their plan gives again, whatever its last refusal said.
    if (hold !== undefined && !working.has(handle)) return at(acts ? "asks" : "idle", hold.words);
    if (stuck !== undefined) return at("broke", `${crewTaskName(stuck.task.title)} is stuck`);
    if (referred === handle)
      return phase === "late"
        ? at("late", "Its copy is late")
        : at("broke", "Its copy held the start back");
    if (asking?.lane === "build")
      return at(acts ? "asks" : "idle", `Asks about ${crewTaskName(asking.task.title)}`);
    if (leadAsks?.handle === handle) return at(acts ? "asks" : "idle", "Asks you");
    if (ownStart?.held?.some((each) => each.handle === handle) === true)
      return at("idle", crewCopyWithMate(mateName));
    if (mate.kind === "writer" && (phase === "starting" || row.copy.readying !== null))
      return at("coming", "Getting its copy of the code");
    // Its turn runs, yet its piece waits its turn and it is at none: its row says Up next, so its
    // face does not work (a turn still ending holds the next piece back, `lane-busy`).
    const upNext = building === undefined && ownPiece("next") !== undefined;
    if (working.has(handle) && !upNext && phase !== "paused")
      return at(
        "working",
        mate.kind === "writer" && building !== undefined
          ? `${AT_WORK.writer} ${crewTaskName(building.task.title)}`
          : AT_WORK[mate.kind],
      );
    return at("idle", crewJobLine(mate.jobFirstLine, mate.displayName));
  });
  const marked = digest.watching ? [] : rows.filter((row) => row.mark !== null);
  const strip = stripStanding();
  function stripStanding() {
    if (waits !== null && !digest.watching) return { kind: "run" as const, waits };
    if (marked.length > 0)
      return {
        kind: "crew" as const,
        words: CREW_MINI_NEEDS_WORD,
        count: marked.length,
        rows: marked,
      };
    if (phase === null) return null;
    if (progress !== null)
      return {
        kind: "quiet" as const,
        progress,
        words: progress.compact,
        busy: false,
        label:
          phaseWords === null ? progress.description : `${progress.description} · ${phaseWords}`,
      };
    if (phaseWords === null) return null;
    return {
      kind: "quiet" as const,
      progress,
      words: phaseWords,
      label: phaseWords,
      busy: phase === "starting" || phase === "planning",
    };
  }
  const { boardAction } = digest;
  const boardPieces =
    boardAction === undefined || ownRun === null
      ? []
      : pieces
          .map(({ task }) => {
            const offers = (rowsByTask.get(task.id) ?? []).map(boardAction);
            const review = offers.includes("review");
            const waiting = offers.some((offer) => offer !== null);
            const order = waiting ? 0 : BOARD_ORDER[task.state];
            const group = order === 4 ? "in the work" : order === 5 ? "set aside" : null;
            return {
              task,
              review,
              order,
              group,
              words: crewPieceWords(task.state, waiting, mateName, lead !== undefined),
            };
          })
          .sort((left, right) => left.order - right.order);

  return {
    phase,
    phaseWords,
    progressWords,
    say,
    sayFace,
    /** Why each broken piece stopped, by its task: said beside its own way on where several did. */
    stops: Object.fromEntries(
      snapshot === null
        ? []
        : pieces.flatMap((piece) =>
            piece.kind === "broke"
              ? [[piece.task.id, failedPieceWords(piece, snapshot, mateName, nameOf, clock)]]
              : [],
          ),
    ) as Readonly<Record<string, string>>,
    progress,
    runProgress,
    allIn,
    active: crewRunActive(ownRun),
    hasAttention: attention.length > 0,
    ownRun,
    ownStart,
    reported,
    roster,
    pieces,
    waits,
    rows,
    strip,
    limits,
    terms: phase === "proposed" ? { figures, rule: keeps } : null,
    mode,
    board: {
      pieces: boardPieces,
      busy: ownRun?.state === "running" || ownRun?.state === "finishing",
    },
  };
}

/** A piece's place and detail in the run's fold, using its placement. */
export function crewRunPieceWords(
  piece: PlacedPiece,
  snapshot: NonNullable<CrewRunDetail["snapshot"]>,
  mateName: string,
  nowMs: number,
  clock: HourClock,
  owner: string | null,
  stopped: boolean,
) {
  return { place: placeOf(), words: pieceWords() };

  /** Whom its Accept waits for (`crewAcceptWaits`): its reviewers, or its builder still at it. */
  function judgedBy() {
    return crewAcceptWaits(
      piece.task,
      snapshot.crewmates.map((crewmate) => ({
        handle: crewmate.handle,
        name: crewmate.displayName,
        working: false,
      })),
    );
  }

  /** Who builds the piece it waits for. */
  function afterBy(): string {
    const owner = piece.after?.owner;
    return (
      snapshot.crewmates.find((mate) => mate.handle === owner)?.displayName ??
      crewTaskName(piece.after?.title ?? "")
    );
  }

  /** The lead's name where the lead judges it; `null` where nobody of the crew does. */
  function leadReviews(): string | null {
    const lead = snapshot.crewmates.find((mate) => mate.kind === "lead");
    return piece.kind === "checking" && piece.byLead === true && lead !== undefined
      ? lead.displayName
      : null;
  }

  /** What a piece's row in the fold adds to its group's name; `null` where the group says it all. */
  function pieceWords(): string | null {
    // Its builder's copy did not start on dev at its last Show on dev: why, beside the piece it
    // works on, until its next ask.
    const builder = snapshot.crewmates.find(
      (crewmate) => crewmate.handle === piece.task.owner && crewmate.openTaskId === piece.task.id,
    );
    const showFailed = builder === undefined ? null : crewShowFailedWords(builder);
    if (showFailed !== null) return showFailed;
    const after = piece.after === undefined ? null : crewTaskName(piece.after.title);
    switch (piece.kind) {
      case "ready":
      case "theirs":
        return piece.lane === "build"
          ? (piece.need?.text?.trim() ?? piece.task.question)
          : owner !== null
            ? `Waits for ${crewPossessive(owner)} review`
            : piece.need === undefined
              ? null
              : `Waiting ${formatCrewDuration(Math.max(0, nowMs - Date.parse(piece.need.at))) ?? ""}`;
      case "asks":
        return piece.need?.text?.trim() ?? piece.task.question;
      case "broke":
        return crewBrokeWords(piece.need, piece.task, snapshot, mateName, clock).detail;
      case "waits":
        if (piece.task.withLead === true) return crewStoppedWithLeadWord(piece.task.reason);
        // Its builder's next turn waits for the Mate's update: it builds nothing meanwhile.
        if (builder?.heldForUpdate === true) return CREW_PROCESS_WORDS.pieceHeld(mateName);
        // Its copy waits for what only the Mate's platform gives: the Mate's to give, not the reader's.
        if (piece.task.state === "blocked" && piece.task.waitsFor === "mate")
          return CREW_PROCESS_WORDS.pieceWaits(mateName);
        // Asked with no row for the reader: the lead has the question until it passes it on.
        if (
          piece.task.state === "blocked" &&
          !stopped &&
          snapshot.crewmates.some((mate) => mate.kind === "lead")
        )
          return crewAskedLeadWord(piece.task.question);
        // Begun, and only another piece holds it: whoever builds that one.
        return piece.after === undefined ? null : CREW_PROCESS_WORDS.pieceWaits(afterBy());
      case "next":
        // A piece it waits for that stopped holds it: that piece's own row is the problem.
        if (after === null) return null;
        return piece.after?.state === "parked" ? `Waits for ${after}` : `Starts after ${after}`;
      case "checking": {
        // Its reviewers judge it: who, as its sheet says it (`crewAcceptWaits`); else its lead.
        const waits = judgedBy();
        if (waits !== null) return crewAcceptWaitsWords(waits);
        const lead = leadReviews();
        return lead === null ? null : CREW_PROCESS_WORDS.pieceReviewing(lead);
      }
      case "builds":
      case "added":
      case null: {
        if (piece.lane !== "off") return null;
        if (piece.task.state === "discarded") return "Taken off the plan";
        // A review given waits for nothing: its verdict is the judged piece's sheet's to say.
        return piece.task.state === "reviewed" ? null : "Nothing to add";
      }
    }
  }

  /** Where a piece stands, in one word. */
  function placeOf(): string {
    // A piece that put no code in finished all the same: answered, or reviewed another piece.
    if (piece.lane === "off")
      return piece.task.state === "discarded"
        ? "Dropped"
        : piece.task.state === "reviewed"
          ? "Reviewed"
          : "Answered";
    switch (piece.kind) {
      case "next":
        // On a plan its lead proposed, until the person accepts it.
        return piece.task.state === "proposed" ? "Planned" : stopped ? "Not started" : "Up next";
      // A review piece judges another piece: it reviews, never builds.
      case "builds":
        return crewCountsAsPiece(piece.task) ? "Building" : "Reviewing";
      case "waits":
        if (piece.task.withLead === true) return CREW_BROKE_WORDS.parked;
        return crewCountsAsPiece(piece.task) ? "Started" : "Reviewing";
      // Its question and its review are the reader's (`acts`): the row says whose move it is.
      case "asks":
        return CREW_YOUR_ROW.answer;
      case "broke":
        return crewBrokeWords(piece.need, piece.task, snapshot, mateName, clock).word;
      case "ready":
        return CREW_YOUR_ROW.review;
      case "theirs":
        return piece.lane === "build" ? "Asks" : "Ready";
      // Who is at it, where someone is; else its checks run by themselves.
      case "checking": {
        const waits = judgedBy();
        const names = waits?.kind === "reviewing" ? waits.names : [leadReviews() ?? []].flat();
        return names.length === 0 ? "Checking" : CREW_PROCESS_WORDS.pieceReviewers(names);
      }
      case "added":
        return "Done";
      case null:
        return "";
    }
  }
}

const lowered = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/**
 * Why a piece of the run broke, led by its title, or by its builder where the words are its own
 * agent's (a refusal reads as an error of whatever the title names: "API: free usage limit").
 */
function failedPieceWords(
  piece: PlacedPiece,
  snapshot: NonNullable<CrewRunDetail["snapshot"]>,
  mateName: string,
  nameOf: (handle: string) => string,
  clock: HourClock,
): string {
  const title = crewTaskName(piece.task.title);
  const need = piece.need;
  if (need === undefined) return `${title} stopped`;
  if (crewNeedKind(need) === "agent-refused" && need.text !== null)
    return `${nameOf(piece.task.owner)} can't go on: ${lowered(need.text.trim())}`;
  // Stopped: its reason, once, without a second "stopped:" after the title.
  if (need.kind === "parked")
    return need.text === null
      ? `${title} stopped`
      : `${title} stopped: ${lowered(need.text.trim())}`;
  if (need.kind === "check-failed" || need.kind === "stalled" || need.kind === "cant-start") {
    const words =
      need.kind === "check-failed"
        ? "fails its checks"
        : need.kind === "stalled"
          ? "isn't moving"
          : "couldn't start";
    const detail = need.text?.trim();
    return detail ? `${title} ${words}: ${detail}` : `${title} ${words}`;
  }
  return `${title}: ${lowered(crewNeedSentence(need, snapshot, mateName, clock))}`;
}

/** Another crew's row or piece in a crew's digest: its id carries its crew's (`<crew>/<id>`). */
const ofOtherCrew = (id: string) => id.includes("/");

/**
 * The crewmate a digest row or piece names, in its own crew: one of this crew's seats, or for
 * another crew's (`ofOtherCrew`) one of the Mate's other crews' crewmates. A crewmate is the Mate's,
 * seated in any of its crews by one handle, and the Mate sends another crew's crewmate in `others`
 * only where this crew seats no such handle: another crew's row naming a handle this crew seats is
 * that same crewmate. Every list of what waits names a row's crewmate through this, never by handle
 * alone.
 */
export function crewDigestSeat<Seat extends { readonly id: string }>(
  standing: { readonly seats: ReadonlyArray<Seat>; readonly others: ReadonlyArray<Seat> },
  handle: string | null,
  id: string,
): Seat | undefined {
  const named = (seat: Seat) => seat.id === handle;
  return ofOtherCrew(id)
    ? (standing.others.find(named) ?? standing.seats.find(named))
    : standing.seats.find(named);
}

function overviewStanding({ overview, mine, current }: CrewRunOverview) {
  const { crewmates } = overview;
  if (crewmates.length === 0) return undefined;
  const handles = new Set(crewmates.map((mate) => mate.handle));
  const lead = crewmates.find((mate) => mate.lead);
  const acts = mine && current;
  const attention = acts ? overview.attention : [];
  // Handles and ids repeat across crews: another crew's row or piece carries its crew's id
  // (`<crew>/<id>`), so its handle is that crew's crewmate, among the Mate's other crews'
  // (`others`), never one of this crew's seats.
  const own = attention.filter((row) => !ofOtherCrew(row.id));
  const needs = needsByHandle(own, handles, lead?.handle ?? crewmates[0]?.handle ?? null);
  const needsOf = (handle: string) => needs.get(handle) ?? [];
  const otherNeeds = groupBy(
    attention.filter((row) => ofOtherCrew(row.id)),
    ({ handle }) => handle,
  );
  // Who works is the crew's pulse, as in the bar: a chat that only waits on something of its own has
  // no turn running. The Mate sends the crew these crewmates are of first.
  const pulse = overview.crews?.[0]?.pulse;
  const turns = pulse === undefined || pulse.kind === "unknown" ? undefined : new Set(pulse.who);
  const seats = crewmates.map((mate) => {
    const own = needsOf(mate.handle);
    const said =
      !current || mate.threadKind === null ? "idle" : mateMarkStateForThreadStatus(mate.threadKind);
    const chat =
      current && turns?.has(mate.handle) === true
        ? "working"
        : said === "working" && turns !== undefined
          ? "idle"
          : said;
    const { face, mark } = crewFace(
      !mine && chat === "needs" ? "idle" : chat,
      chat === "working",
      false,
      false,
      own,
    );
    const state =
      face === "working"
        ? ("working" as const)
        : face === "needs" || mark !== null
          ? ("needs" as const)
          : ("idle" as const);
    const tint = MATE_TINT_IDS.find((id) => id === mate.tint) ?? MATE_TINT_IDS[0];
    return {
      id: mate.handle,
      name: mate.displayName,
      lead: mate.lead,
      tint,
      shape: MATE_SHAPE_OF_TINT[tint],
      threadId: mate.threadId,
      chatNeeds: chat === "needs",
      turnId: mate.turnId,
      face,
      state,
      mark,
    };
  });
  const others = (overview.others ?? []).map((mate) => {
    const tint = MATE_TINT_IDS.find((id) => id === mate.tint) ?? MATE_TINT_IDS[0];
    const { face, mark } = crewFace("idle", false, false, false, otherNeeds.get(mate.handle) ?? []);
    return {
      id: mate.handle,
      name: mate.displayName,
      lead: mate.lead,
      tint,
      shape: MATE_SHAPE_OF_TINT[tint],
      threadId: null,
      chatNeeds: false,
      turnId: undefined,
      face,
      state: face === "needs" || mark !== null ? ("needs" as const) : ("idle" as const),
      mark,
    };
  });
  const lineUp = [...seats].sort((left, right) => Number(right.lead) - Number(left.lead));
  const all = [...lineUp, ...others];
  // The Mate sends another crew's crewmate in `others` only where this crew seats no such handle.
  const needsOfSeat = (seat: { readonly id: string }) =>
    handles.has(seat.id) ? needsOf(seat.id) : (otherNeeds.get(seat.id) ?? []);
  // Each piece the Mate sends waits on the person by its own crew's record, whichever crew's run
  // is on and however it lands.
  const ready = current ? overview.readyTasks : [];
  const fallback = all[0]!;
  // A row's crewmate, in the row's own crew (`crewDigestSeat`); a row of this crew naming none is
  // its lead's, another crew's crewmate the Mate did not send is named by its handle.
  const seatOf = (handle: string | null, id: string) =>
    crewDigestSeat<(typeof all)[number]>({ seats, others }, handle, id) ??
    (ofOtherCrew(id)
      ? { ...fallback, id: handle ?? "", name: handle ?? fallback.name, lead: false }
      : fallback);
  const broken = all.find((mate) => mate.mark === "failed");
  const failed =
    broken === undefined
      ? undefined
      : needsOfSeat(broken).find((need) => crewNeedBroken(need.kind));
  const asking = all.filter(
    (mate) => mate.state === "needs" && !only(needsOfSeat(mate), "ready-to-land"),
  );
  const firstAsking = asking[0];
  const firstReady = ready[0];
  const need = !acts
    ? undefined
    : broken !== undefined && failed !== undefined
      ? {
          kind: "ask" as const,
          crewmate: broken.name,
          words: crewLineBrokenWord(broken.name, failed.kind),
        }
      : firstAsking !== undefined
        ? {
            kind: "ask" as const,
            crewmate: firstAsking.name,
            words:
              asking.length === 1 && only(needsOfSeat(firstAsking), "question")
                ? crewLineAsksWord(firstAsking.name)
                : crewLineNeedsWord(asking.map((mate) => mate.name)),
          }
        : firstReady === undefined
          ? undefined
          : {
              kind: "land" as const,
              crewmate: seatOf(firstReady.owner, firstReady.id).name,
              words: crewLineReadyWord(ready.map((task) => seatOf(task.owner, task.id).name)),
            };
  // Who has a turn running in any of the Mate's crews, as each crew's pulse says it (`CrewPulse`),
  // while what it does is HQ's answer now: one handle is one crewmate, whichever crew it sits in.
  const pulsing = new Set(
    current
      ? (overview.crews ?? []).flatMap(({ pulse }) => (pulse.kind === "works" ? pulse.who : []))
      : [],
  );
  const pulsed = (handle: string, state: "idle" | "working" | "asks") =>
    state === "idle" && pulsing.has(handle) ? ("working" as const) : state;
  // The Mate's crews together (`mateCrews`): this crew, the one the Mate sends (at work, else its
  // first), the lead first and then in the crew's order whatever each is at; then its other crews'.
  const said = mateCrews([
    {
      atWork: false,
      seats: lineUp.map((mate) => ({
        handle: mate.id,
        name: mate.name,
        tint: mate.tint,
        shape: mate.shape,
        kind: mate.lead ? ("lead" as const) : ("writer" as const),
        state: pulsed(mate.id, mate.state === "needs" ? "asks" : mate.state),
      })),
    },
    {
      atWork: false,
      seats: others.map((mate) => ({
        handle: mate.id,
        name: mate.name,
        tint: mate.tint,
        shape: mate.shape,
        // The Mate sends them in their crews' order and seat order: one kind keeps that order.
        kind: "writer" as const,
        state: pulsed(mate.id, mate.state === "idle" ? mate.state : "asks"),
      })),
    },
  ]);
  const rows = attention
    .filter((row) => row.kind !== "ready-to-land")
    .map((row) => ({ kind: "row" as const, seat: seatOf(row.handle, row.id), row }));
  const named = new Set(rows.map(({ seat }) => seat.id));
  const reviews = ready.map((task) => {
    const seat = seatOf(task.owner, task.id);
    return { ...task, seat, words: crewLineReadyWord([seat.name]) };
  });
  const waits = !acts
    ? []
    : [
        ...rows,
        ...seats
          .filter((seat) => seat.chatNeeds && !named.has(seat.id))
          .map((seat) => ({ kind: "chat" as const, seat })),
        ...reviews.map((task) => ({ kind: "ready" as const, task, seat: task.seat })),
      ];
  return {
    seats,
    /** The Mate's other crews' crewmates, as faces: whom another crew's rows name. */
    others,
    known: current,
    need,
    ready: reviews,
    waits,
    workingCount: seats.filter((seat) => seat.state === "working").length,
    hasActiveSeats: seats.some((seat) => seat.state === "working" || seat.chatNeeds),
    /** Every crewmate of the Mate's crews once (`mateCrews`): what they say (`crewsSaid`). */
    crewmates: said,
  };
}

export type CrewDetailedStanding = ReturnType<typeof detailedStanding>;

/**
 * What of a run waits on the reader first, as a line that lists it says it (a crew's card on the
 * Crew tab while it works): the move its card asks for, else why it stands ("At its limit"), and
 * how many more wait beside it, the pieces a review's move names counted in its words.
 */
export function crewWaitLine(waits: NonNullable<CrewDetailedStanding["waits"]>): {
  readonly words: string;
  readonly more: number;
} {
  const named = waits.kind === "review" ? waits.pieces : 1;
  return { words: waits.move ?? waits.words, more: Math.max(0, waits.count - named) };
}

/** A run's standing comes from the Mate's detail. Its overview can only answer the menu's summary. */
export function crewRunStanding(
  digest: CrewRunDetail,
  run: CrewRun | null,
): ReturnType<typeof detailedStanding>;
export function crewRunStanding(
  digest: CrewRunOverview,
  run: null,
): ReturnType<typeof overviewStanding>;
export function crewRunStanding(digest: CrewRunDetail | CrewRunOverview, run: CrewRun | null) {
  return "overview" in digest ? overviewStanding(digest) : detailedStanding(digest, run);
}
