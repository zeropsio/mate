import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { HourClock } from "@t3tools/shared/dateWords";
import {
  crewNeedKind,
  type CrewAttention,
  type CrewLandingMode,
  type CrewPieceStands,
  type CrewProgress,
  type CrewRun,
  type CrewRunEndReceipt,
  type CrewRunOptions,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS, type MateMarkState } from "@t3tools/shared/brand";
import { crewCountsAsPiece } from "@t3tools/shared/crewPieces";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import { mateMarkStateForThreadStatus } from "@t3tools/shared/threadStatus";

import { matePose } from "../matePose.ts";
import { crewPieceReview, type CrewReviewSnapshot } from "./crewReview.ts";
import { mateCrews } from "./crewLineUp.ts";
import { crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import {
  type CrewStandsBy,
  CREW_BROKE_WORDS,
  crewPieceAfter,
  crewPieceRead,
  crewPieceStands,
  crewRunWorkOf,
  crewPieceWith,
  crewWordFrom,
} from "./crewPieceStands.ts";
import {
  CREW_CHECKING_ITS_WORK,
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
  crewStartWithMate,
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
  crewShowFailedWords,
  CREW_PULSE_WORDS,
} from "./phrases.ts";

export type CrewCardPhase =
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
    | "status"
    | "board"
    | "crewmates"
    | "attention"
    | "hosts"
    | "starting"
    | "phase"
    | "open"
    | "upNext"
    | "operations"
    | "work"
    | "progress"
    | "run"
    | "pulse"
  > | null;
  /** Omit for the crew's current run. A card can also name an older run or a proposal. */
  readonly card?: {
    readonly ask: string;
    readonly proposes: boolean;
    readonly report?: Pick<CrewRunEndReceipt, "run" | "end">;
    /** A proposal that cannot tell which of the Mate's crews it is for: the person picks first. */
    readonly picks?: true;
  };
  readonly mateName: string;
  readonly nowMs: number;
  /** The reader's clock, which a time of day on the run is said on. */
  readonly clock: HourClock;
  /** Whose turn runs, as the frame last said (`crewAtWorkNow`): where the pieces stand reads it. */
  readonly working: ReadonlySet<string>;
  /** `false`: the frame is not current, so no face works on what it last said. */
  readonly current?: boolean | undefined;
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
  review?: number,
): CrewProgress | null {
  return total > 1 ? { done, total, ...(review === undefined ? {} : { review }) } : null;
}

export interface CrewRunOverview {
  readonly overview: CrewDigest;
  readonly mine: boolean;
  readonly current: boolean;
}

type CrewPiece =
  | { readonly lane: "off"; readonly kind: null }
  | { readonly lane: "code"; readonly kind: "added" }
  | { readonly lane: "plan"; readonly kind: "next" }
  | { readonly lane: "review"; readonly kind: "ready" | "theirs" }
  /** Its lead or its reviewers judge it (`crewPieceReview`), or its check runs. */
  | { readonly lane: "review"; readonly kind: "checking" }
  | { readonly lane: "build"; readonly kind: "asks" | "theirs" | "broke" | "builds" | "waits" };

type PlacedPiece = CrewPiece & {
  readonly task: CrewTask;
  readonly need?: CrewAttention | undefined;
  readonly after?: CrewTask | undefined;
};

type WaitAbout =
  /** `room`: a builder waits for a free copy, which comes by itself; Try again asks for it now. */
  | { readonly kind: "plan" | "copy" | "room" | "paused" | "late" }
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
} as const satisfies Readonly<Record<CrewCardPhase, string | null>>;

/** Where each standing draws its piece, and which row of the crew's says what it waits for. */
function placePiece(
  task: CrewTask,
  stands: CrewPieceStands,
  needs: ReadonlyArray<CrewAttention>,
  acts: boolean,
): PlacedPiece {
  const row = (of: (need: CrewAttention) => boolean) => ({ need: needs.find(of) });
  const review = () => row((need) => REVIEW_WAIT.has(need.kind));
  switch (stands) {
    case "proposed":
    case "next":
      return { task, lane: "plan", kind: "next" };
    case "building":
      return { task, lane: "build", kind: "builds" };
    case "started":
    case "asks-lead":
    case "asks-mate":
    case "with-lead":
      return { task, lane: "build", kind: "waits" };
    case "asks":
      return {
        task,
        lane: "build",
        kind: acts ? "asks" : "theirs",
        ...row((need) => need.kind === "question"),
      };
    case "broke":
      return { task, lane: "build", kind: "broke", ...row((need) => BROKE.has(need.kind)) };
    case "checking":
    case "lead-reviews":
      return { task, lane: "review", kind: "checking", ...review() };
    case "review":
      return { task, lane: "review", kind: acts ? "ready" : "theirs", ...review() };
    case "in":
      return { task, lane: "code", kind: "added" };
    case "answered":
    case "reviewed":
    case "dropped":
      return { task, lane: "off", kind: null };
  }
}

/**
 * Whether a piece's checks run this moment: it stands at them, nobody of its crew judges it, and its
 * run goes on. A crew whose pulse stands or waits runs none, whatever the piece's state says.
 */
function checksRun(
  { kind, task }: PlacedPiece,
  snapshot: CrewReviewSnapshot,
  mateName: string,
  run: CrewStandsBy["run"],
): boolean {
  const { pulse } = snapshot;
  return (
    kind === "checking" &&
    task.reviews === undefined &&
    run.busy &&
    pulse?.kind !== "waits" &&
    pulse?.kind !== "still" &&
    crewPieceReview(task, snapshot, mateName, run) === null
  );
}

/** Whether a crewmate is at none of `pieces` while one of its own waits its turn. */
const upNextOnly = (pieces: ReadonlyArray<PlacedPiece>, handle: string): boolean => {
  const own = pieces.filter((piece) => piece.task.owner === handle);
  return (
    own.some((piece) => piece.kind === "next") &&
    !own.some(
      (piece) =>
        piece.kind === "builds" ||
        piece.kind === "waits" ||
        // A review whose verdict is just given: its reviewer is still at it, as its piece's row says.
        (piece.kind === "checking" && piece.task.reviews !== undefined),
    )
  );
};

/**
 * Whose faces work, as the crew's roster draws them (`detailedStanding`): of the crewmates whose
 * turn runs (`working`) all but one at no piece while its next waits its turn, and whoever built a
 * piece whose checks run.
 */
export function crewFacesOf(
  snapshot: Pick<CrewSnapshot, "work" | "progress"> & CrewReviewSnapshot,
  working: ReadonlySet<string>,
): ReadonlySet<string> {
  const { attention, run } = snapshot;
  const reading = crewRunRead(snapshot);
  const placed = crewRunWorkOf(snapshot, run).tasks.map((task) => {
    const needs = attention.filter((need) => need.taskId === task.id);
    return placePiece(task, crewPieceStands(task, { needs, run: reading, working }), needs, true);
  });
  return new Set([
    ...[...working].filter((handle) => !upNextOnly(placed, handle)),
    ...placed
      .filter((piece) => checksRun(piece, snapshot, "", reading))
      .map(({ task }) => task.owner),
  ]);
}

export function crewRunRead(
  snapshot: Pick<CrewSnapshot, "run" | "starting" | "upNext" | "phase" | "open"> | null | undefined,
  run = snapshot?.run ?? null,
) {
  const older =
    run?.state === "running" || run?.state === "paused"
      ? run.state
      : run?.state === "finishing"
        ? "wrapping-up"
        : snapshot?.starting !== undefined
          ? "starting"
          : snapshot?.upNext !== undefined
            ? "up-next"
            : "none";
  const open = older !== "none" && older !== "up-next";
  const word = snapshot?.phase;
  const legacy = word === undefined && snapshot?.open === undefined;
  const valid =
    snapshot?.open === open &&
    (word === older ||
      (word === "wrapping-up" && older === "running") ||
      (word === "paused-wrapping-up" && older === "paused"));
  const phase = valid ? word : older;
  const active = open && phase !== "starting" ? run : null;
  const busy = phase === "running" || phase === "wrapping-up";
  const known = legacy || valid;
  return {
    phase,
    known,
    open: open || !known,
    active,
    busy,
    paused: phase === "paused" || phase === "paused-wrapping-up",
    stopped: run?.state === "stopped",
    countingFrom: busy ? run?.countingFrom : null,
    landing: active?.options.landing ?? "person",
  };
}

export function crewRunOfCard(run: CrewRun | null, ask: string | null): CrewRun | null {
  return run !== null && (ask === null || run.ask === ask) ? run : null;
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

/** When the crew refused that start, which tells one refusal from the next; `null` for none. */
export const crewStartRefusedAt = (
  snapshot: Pick<CrewSnapshot, "attention" | "starting"> | null,
  ask: string,
): string | null =>
  snapshot?.starting?.ask === ask ? null : (startNote(snapshot, ask)?.at ?? null);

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
    case "room":
      return CREW_PROCESS_WORDS.pieceCopyWaits;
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
const OF_THE_RUN: ReadonlySet<WaitAbout["kind"]> = new Set(["paused", "finish", "room"]);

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
    /** Its pool had no free copy: who has the copies, in zcp's words ("" for none); `null` otherwise. */
    waits: lane?.state === "waiting" ? (lane.detail?.trim() ?? "") : null,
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
  const { snapshot, card, mateName, working, nowMs, clock, meter, plan } = digest;
  const reading = crewRunRead(snapshot, run);
  const acts = digest.acts && reading.known;
  const crew = snapshot?.crewmates ?? [];
  const tasks = snapshot?.board.tasks ?? [];
  const attention = snapshot?.attention ?? [];
  const lead = crew.find((mate) => mate.kind === "lead");
  const nameOf = (handle: string) =>
    crew.find((mate) => mate.handle === handle)?.displayName ?? "The crew";
  const rowsByTask = groupBy(attention, (need) => need.taskId);
  const rowsByHandle = crewNeedsByHandle(attention, crew);
  const starting = reading.phase === "starting" ? snapshot?.starting : undefined;
  const ownStart =
    starting !== undefined && (card === undefined || starting.ask === card.ask)
      ? starting
      : undefined;
  const ownRun = ownStart === undefined ? crewRunOfCard(run, card?.ask ?? null) : null;
  // A stop's report comes a second or two before the crew's own frame, which alone says what the
  // stop left for the reader: until then the run stands as it did.
  const reported =
    card?.report !== undefined &&
    ownStart === undefined &&
    (ownRun === null || ownRun.id === card.report.run) &&
    !(card.report.end.kind === "not-finished" && ownRun !== null && reading.active !== null);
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
  // Builders whose pool had no free copy: said once for the run, never per piece.
  const roomWaits = rows.filter((row) => row.copy.waits !== null);
  const ownWork =
    snapshot === null || ownStart !== undefined || (ownRun === null && card !== undefined)
      ? { tasks: [], count: null }
      : crewRunWorkOf(snapshot, ownRun);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const pieces = ownWork.tasks.map((task) => {
    const needs = rowsByTask.get(task.id) ?? [];
    const stands = crewPieceStands(task, { needs, run: reading, working });
    const piece = placePiece(task, stands, needs, acts);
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
  const hasPieces = onPlan.length > 0;
  const { inCode, total } = ownWork.count ?? { inCode: 0, total: 0 };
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
  let phase: CrewCardPhase | null = card?.proposes === true ? "proposed" : null;
  let say: string | null = null;
  if (reported) {
    const stopped = reading.stopped || card?.report?.end.kind === "not-finished";
    phase = stopped && ownRun !== null && hasPieces ? "stopped" : "ended";
  } else if (ownStart !== undefined) {
    // A copy that holds work no Draft has holds the start on the Mate, never on the reader.
    const withMate = ownStart.held?.[0];
    phase = late?.text != null && withMate === undefined ? "late" : "starting";
    say = withMate === undefined ? (late?.text ?? null) : crewStartWithMate(mateName);
  } else if (ownRun !== null) {
    if (reading.active === null) phase = reading.stopped ? "stopped" : "ended";
    else if (reading.paused) phase = "paused";
    else if (reading.phase === "wrapping-up") phase = "finishing";
    else if (hasPieces) phase = "running";
    else phase = copyInProgress.length > 0 ? "starting" : "planning";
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
    } else if (reading.paused) {
      say = "Starting this ends the crew's paused run. Its work is kept.";
    } else if (reading.open) {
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
    (piece) => crewPieceRead(piece.task).stage === "blocked" && piece.task.waitsFor === "mate",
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
    if (roomWaits[0] !== undefined) return wait({ kind: "room" }, { face: roomWaits[0].handle });
    // Every piece in and no lead to finish: the finish is the reader's.
    return finishIsReaders ? wait({ kind: "finish" }) : null;
  }

  const phaseWords = phase === null ? null : PHASE_WORDS[phase];
  const progressWords = phaseWords ?? (building === 0 ? null : `${building} building`);
  const stoppedWords =
    ownRun !== null && reading.paused ? crewStoppedWords(ownRun, nowMs, clock) : null;
  // Paused by a refused turn, or at a limit or usage stop a past run was started with: the card
  // says why; a person's own pause needs no saying.
  if (phase === "paused" && ownRun?.reason != null && ownRun.reason !== "person")
    say = stoppedWords;
  // Every piece is in and the run ends by itself: its lead's finish, then the way into the code.
  let wraps = phase === "finishing";
  if (
    phase === "finishing" ||
    ((phase === "stopped" || phase === "ended") && !hasPieces && !reported)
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
    } else if (roomWaits.length > 0) {
      const who = roomWaits.find((row) => row.copy.waits !== "")?.copy.waits;
      say =
        `${listWords(roomWaits.map((row) => row.name))} ` +
        `${oneOrMany(roomWaits.length, "waits", "wait")} for a free copy.` +
        (who === undefined ? "" : ` ${who}`);
    } else if (lapsed !== undefined && devAsk === undefined) {
      // An ask nobody answered lapsed: said while the Mate keeps it, until the builder asks again
      // or reports its piece.
      say = crewClaimLapsedWords(nameOf(lapsed.handle), crewmateNextStep(lapsed.handle));
    } else if (allIn && lead !== undefined && !finishIsReaders) {
      wraps = true;
      say = crewLeadFinishesWords(nameOf(lead.handle), mateName);
    }
  }

  const countingFrom = ownRun === null ? null : reading.countingFrom;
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
        kind === undefined || !reading.known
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
    const atWork =
      working.size > 0 || tasks.some((task) => BUILDING.has(crewPieceRead(task).stage));
    if (ownStart !== undefined)
      return line(say ?? PHASE_WORDS.starting, ownStart.run === undefined ? undefined : "stop");
    if (ownRun === null || reading.active === null) {
      if (copyInProgress.length > 0) return line(CREW_COPIES_READYING);
      if (atWork) return line(CREW_WORKING_WITH_YOU, "letItWork");
      return line(attention.length > 0 ? CREW_WAITING_ON_YOU : CREW_WORKS_WHEN_ASKED);
    }
    if (reading.phase === "running") {
      // Nobody works while a login holds crewmates: the crew is at its limit, not waiting on you.
      if (!workingNow && held !== undefined) return line(CREW_PULSE_WORDS.limit, "stop");
      return line(
        crewOnItsOwnWord(
          workingNow ? "working" : attention.length > 0 ? "waiting-on-you" : "between",
        ),
        "stop",
      );
    }
    if (reading.phase === "wrapping-up") return line(PHASE_WORDS.finishing, "stop");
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
  // A start says whose copy it waits for where it is making one; else it waits for all of them.
  const startsAll =
    phase === "starting" &&
    rows.every(({ copy }) => copy.readying === null && copy.broken === null && copy.waits === null);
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
    if (row.copy.waits !== null) return at("idle", CREW_PROCESS_WORDS.pieceCopyWaits);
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
    if (mate.kind === "writer" && (startsAll || row.copy.readying !== null))
      return at("coming", "Getting its copy of the code");
    // Its turn runs, yet its piece waits its turn and it is at none: its row says Up next, so its
    // face does not work (a turn still ending holds the next piece back, `lane-busy`). A run just
    // paused lets a turn under way end: its face works.
    if (working.has(handle) && !upNextOnly(onPlan, handle) && digest.current !== false)
      return at(
        "working",
        mate.kind === "writer" && building !== undefined
          ? `${AT_WORK.writer} ${crewTaskName(building.task.title)}`
          : AT_WORK[mate.kind],
      );
    // Built, its checks run by themselves: its builder's face says that it moves.
    if (
      snapshot !== null &&
      digest.current !== false &&
      onPlan.some(
        (piece) =>
          piece.task.owner === handle &&
          checksRun(piece, snapshot, mateName, crewRunRead(snapshot)),
      )
    )
      return at("working", CREW_CHECKING_ITS_WORK);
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
            const { stage } = crewPieceRead(task);
            const offers = (rowsByTask.get(task.id) ?? []).map(boardAction);
            const review = offers.includes("review");
            const waiting = offers.some((offer) => offer !== null);
            const order = waiting ? 0 : BOARD_ORDER[stage];
            const group = order === 4 ? "in the work" : order === 5 ? "set aside" : null;
            return {
              task,
              review,
              order,
              group,
              words: crewPieceWords(stage, waiting, mateName, lead !== undefined),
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
    wraps,
    active: ownRun !== null && reading.active !== null,
    known: reading.known,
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
      busy: ownRun !== null && reading.busy,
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
  const { stage, discarded } = crewPieceRead(piece.task);
  /** Its builder, while it is at this piece. */
  const atIt = snapshot.crewmates.find(
    (crewmate) => crewmate.handle === piece.task.owner && crewmate.openTaskId === piece.task.id,
  );
  const reading = crewRunRead(snapshot);
  const review =
    piece.kind === "checking" ? crewPieceReview(piece.task, snapshot, mateName, reading) : null;
  return {
    place: placeOf(),
    words: pieceWords(),
    waits: waitsFor() !== null,
    review,
    checks: checksRun(piece, snapshot, mateName, reading),
  };

  /** Waits for whose move the piece it comes after is; `null` where that is its own crewmate's. */
  function waitsForPiece(after: CrewTask): string | null {
    const by = crewPieceWith(after, snapshot.crewmates);
    if ((by?.handle ?? after.owner) === piece.task.owner) return null;
    return CREW_PROCESS_WORDS.pieceWaits(by?.displayName ?? after.owner);
  }

  /** Begun, and its builder can't go on: whom it waits for. `null` where its next turn just comes. */
  function waitsFor(): string | null {
    if (piece.kind !== "waits" || piece.task.withLead === true) return null;
    // Its builder's next turn waits for the Mate's update: it builds nothing meanwhile.
    if (atIt?.heldForUpdate === true) return CREW_PROCESS_WORDS.pieceHeld(mateName);
    const lead = snapshot.crewmates.find((mate) => mate.kind === "lead");
    if (stage === "blocked") {
      // Its copy waits for what only the Mate's platform gives: the Mate's to give, not the reader's.
      if (piece.task.waitsFor === "mate") return CREW_PROCESS_WORDS.pieceWaits(mateName);
      // Asked with no row for the reader: the lead has the question until it passes it on.
      return stopped || lead === undefined ? null : CREW_PROCESS_WORDS.pieceWaits(lead.displayName);
    }
    // Only another piece holds it: whoever builds that one; else its lead's word.
    if (piece.after !== undefined) return waitsForPiece(piece.after);
    const word = crewWordFrom(piece.task, snapshot.crewmates);
    return word === undefined ? null : CREW_PROCESS_WORDS.pieceWaits(word.displayName);
  }

  /** What a piece's row in the fold adds to its group's name; `null` where the group says it all. */
  function pieceWords(): string | null {
    // Its builder's copy did not start on dev at its last Show on dev: why, beside the piece it
    // works on, until its next ask.
    const showFailed = atIt === undefined ? null : crewShowFailedWords(atIt);
    if (showFailed !== null) return showFailed;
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
        // Its question went to its lead: what it asks, past whom it waits for.
        return stage === "blocked" &&
          piece.task.waitsFor !== "mate" &&
          !stopped &&
          snapshot.crewmates.some((mate) => mate.kind === "lead")
          ? crewAskedLeadWord(piece.task.question)
          : null;
      case "next":
        // Its builder's pool had no free copy: it starts by itself once one is given back.
        if (
          snapshot.crewmates.some(
            (mate) => mate.handle === piece.task.owner && mate.lane?.state === "waiting",
          )
        )
          return CREW_PROCESS_WORDS.pieceCopyWaits;
        return piece.after === undefined ? null : waitsForPiece(piece.after);
      case "checking":
        return review?.words ?? null;
      case "builds":
      case "added":
      case null: {
        if (piece.lane !== "off") return null;
        if (discarded) return "Taken off the plan";
        // A review given waits for nothing: its verdict is the judged piece's sheet's to say.
        return stage === "reviewed" ? null : "Nothing to add";
      }
    }
  }

  /** Where a piece stands, in one word. */
  function placeOf(): string {
    // A piece that put no code in finished all the same: answered, or reviewed another piece.
    if (piece.lane === "off")
      return discarded ? "Dropped" : stage === "reviewed" ? "Reviewed" : "Answered";
    switch (piece.kind) {
      case "next":
        // On a plan its lead proposed, until the person accepts it.
        return stage === "proposed" ? "Planned" : stopped ? "Not started" : "Up next";
      // A review piece judges another piece: it reviews, never builds.
      case "builds":
        return crewCountsAsPiece(piece.task) ? "Building" : "Reviewing";
      case "waits":
        if (piece.task.withLead === true) return CREW_BROKE_WORDS.parked;
        return waitsFor() ?? (crewCountsAsPiece(piece.task) ? "Started" : "Reviewing");
      // Its question and its review are the reader's (`acts`): the row says whose move it is.
      case "asks":
        return CREW_YOUR_ROW.answer;
      case "broke":
        return crewBrokeWords(piece.need, piece.task, snapshot, mateName, clock).word;
      case "ready":
        return CREW_YOUR_ROW.review;
      case "theirs":
        return piece.lane === "build" ? "Asks" : "Ready";
      // Nobody of the crew judges it: its checks run by themselves.
      case "checking":
        return review?.place ?? "Checking";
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

/** Older Mates prefix other crews' row and piece keys with `<crew>/`. */
const ofOtherCrew = (id: string) => id.includes("/");

/** Only the older list of finished pieces needs the crew inferred from the key. */
const crewOfRow = (id: string, first: string | undefined) =>
  ofOtherCrew(id) ? id.slice(0, id.indexOf("/")) : first;

export interface DigestNeed {
  /** Only older lists use the key to identify a seat outside the shown crew. */
  readonly legacyKey?: string;
  /** HQ keys its row by this: the wait's id or, for a finished piece, the task's. */
  readonly id: string;
  readonly kind: string;
  readonly crew?: string | undefined;
  readonly handle: string | null;
  readonly title?: string | undefined;
  readonly host?: string | undefined;
}

/** An empty `waits` clears every ask. Only older Mates need the separate lists and shown chats. */
export function digestNeeds(digest: CrewDigest): ReadonlyArray<DigestNeed> {
  if (digest.waits !== undefined)
    return digest.waits.flatMap(({ id, kind, crew, handle, task, title, host }) => {
      const key = kind === "ready-to-land" ? task : id;
      return key === undefined ? [] : [{ id: key, kind, crew, handle, title, host }];
    });
  const { crewmates, crews = [] } = digest;
  const seated = new Set(crewmates.map((mate) => mate.handle));
  const lead = crewmates.find((mate) => mate.lead) ?? crewmates[0];
  const rows = digest.attention.filter((row) => row.kind !== "ready-to-land");
  const named = new Set(
    rows.map(({ id, handle }) =>
      ofOtherCrew(id) || (handle !== null && seated.has(handle)) ? handle : lead?.handle,
    ),
  );
  const turns = turnsOf(digest);
  return [
    ...rows.map((row) => ({ ...row, legacyKey: row.id })),
    ...crewmates
      .filter(
        ({ handle, threadKind }) =>
          threadKind !== null &&
          mateMarkStateForThreadStatus(threadKind) === "needs" &&
          turns?.has(handle) !== true &&
          !named.has(handle),
      )
      .map(({ handle }) => ({ id: handle, kind: "chat", handle })),
    ...digest.readyTasks.map(({ id, owner, title }) => ({
      id,
      legacyKey: id,
      kind: "ready-to-land",
      crew: crewOfRow(id, crews[0]?.crew),
      handle: owner,
      title,
    })),
  ];
}

/**
 * Who of the shown crew has a turn running, as its pulse says: a chat that only waits on something
 * of its own has none. The Mate sends the crew its crewmates are of first; none from an older one.
 */
function turnsOf({ crews }: CrewDigest): ReadonlySet<string> | undefined {
  const pulse = crews?.[0]?.pulse;
  return pulse === undefined || pulse.kind === "unknown" ? undefined : new Set(pulse.who);
}

/** The Mate sends each handle once. Only an older row can name a seat by its key. */
export function crewDigestSeat<Seat extends { readonly id: string }>(
  standing: { readonly seats: ReadonlyArray<Seat>; readonly others: ReadonlyArray<Seat> },
  handle: string | null,
  id?: string,
): Seat | undefined {
  const named = (seat: Seat) => seat.id === handle;
  if (id === undefined) return standing.seats.find(named) ?? standing.others.find(named);
  return ofOtherCrew(id)
    ? (standing.others.find(named) ?? standing.seats.find(named))
    : standing.seats.find(named);
}

function overviewStanding({ overview, mine, current }: CrewRunOverview) {
  const { crewmates } = overview;
  if (crewmates.length === 0) return undefined;
  const acts = mine && current;
  const asked = current ? digestNeeds(overview) : [];
  const visible = acts ? asked : [];
  const asksInChat = new Set(
    visible.flatMap((need) => (need.kind === "chat" ? [need.handle] : [])),
  );
  const fallbackHandle = (crewmates.find((mate) => mate.lead) ?? crewmates[0]!).handle;
  const handles = new Set(crewmates.map((mate) => mate.handle));
  const needs = groupBy(
    visible.filter((need) => need.kind !== "chat"),
    ({ handle, legacyKey }) =>
      legacyKey !== undefined && !ofOtherCrew(legacyKey) && !handles.has(handle ?? "")
        ? fallbackHandle
        : (handle ?? fallbackHandle),
  );
  const needsOf = (handle: string) => needs.get(handle) ?? [];
  const turns = turnsOf(overview);
  const seats = crewmates.map((mate) => {
    const own = needsOf(mate.handle);
    const said =
      !current || mate.threadKind === null ? "idle" : mateMarkStateForThreadStatus(mate.threadKind);
    const chatNeeds = asksInChat.has(mate.handle);
    const working = current && (turns?.has(mate.handle) ?? said === "working");
    const base = chatNeeds ? "needs" : said === "needs" || said === "working" ? "idle" : said;
    const { face, mark } = crewFace(base, working, false, false, own);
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
      chatNeeds,
      turnId: mate.turnId,
      face,
      state,
      mark,
    };
  });
  const others = (overview.others ?? []).map((mate) => {
    const tint = MATE_TINT_IDS.find((id) => id === mate.tint) ?? MATE_TINT_IDS[0];
    const chatNeeds = asksInChat.has(mate.handle);
    const { face, mark } = crewFace(
      chatNeeds ? "needs" : "idle",
      false,
      false,
      false,
      needsOf(mate.handle),
    );
    return {
      id: mate.handle,
      name: mate.displayName,
      lead: mate.lead,
      tint,
      shape: MATE_SHAPE_OF_TINT[tint],
      threadId: null,
      chatNeeds,
      turnId: undefined,
      face,
      state: face === "needs" || mark !== null ? ("needs" as const) : ("idle" as const),
      mark,
    };
  });
  const lineUp = [...seats].sort((left, right) => Number(right.lead) - Number(left.lead));
  const all = [...lineUp, ...others];
  const needsOfSeat = (seat: { readonly id: string }) => needsOf(seat.id);
  const ready = asked.filter((need) => need.kind === "ready-to-land");
  const fallback = all[0]!;
  const seatOf = ({ handle, legacyKey }: DigestNeed) =>
    crewDigestSeat<(typeof all)[number]>({ seats, others }, handle, legacyKey) ??
    (handle !== null && (legacyKey === undefined || ofOtherCrew(legacyKey))
      ? { ...fallback, id: handle, name: handle, lead: false, turnId: undefined }
      : fallback);
  const broken = all.find((mate) => mate.mark === "failed");
  const failed =
    broken === undefined
      ? undefined
      : needsOfSeat(broken).find((need) => crewNeedBroken(need.kind));
  const asking = all.filter(
    (mate) =>
      mate.chatNeeds || (mate.state === "needs" && !only(needsOfSeat(mate), "ready-to-land")),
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
              crewmate: seatOf(firstReady).name,
              words: crewLineReadyWord(ready.map((task) => seatOf(task).name)),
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
  const reviews = ready.map((task) => {
    const seat = seatOf(task);
    return { ...task, seat, words: crewLineReadyWord([seat.name]) };
  });
  const waits = visible.map((need) => {
    const seat = seatOf(need);
    switch (need.kind) {
      case "chat":
        return {
          kind: "chat" as const,
          chat: need,
          seat,
          // A seat holds the shown crew's conversation. Only that crew's chat has the bare handle as its id.
          turnId: need.id === need.handle ? seat.turnId : undefined,
        };
      case "ready-to-land":
        return { kind: "ready" as const, task: need, seat };
      default:
        return { kind: "row" as const, seat, row: need };
    }
  });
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
