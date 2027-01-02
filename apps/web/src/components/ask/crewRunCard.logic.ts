/** The card's presentation and local presses, over shared Crew run standing. */
import type { HourClock } from "@t3tools/shared/dateWords";
import type { CrewLockOwnership } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewFaceMoves } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewPieceTime,
  type CrewPieceTime,
} from "@t3tools/client-runtime/zerops/crew/crewPieceTime";
import {
  crewRunPieceWords,
  crewRunStanding,
  type CrewDetailedStanding,
  type CrewCardPhase,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_PROCESS_WORDS,
  CREW_ROW_VERBS,
  CREW_RUN_PRESS,
  type CrewRunLimitPart,
  CREW_WORDS,
  crewJobLine,
  crewLimitNearWords,
  crewLockWords,
  crewRoleTag,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewAttention,
  CrewCommand,
  CrewLandingMode,
  CrewProgress,
  CrewRun,
  CrewRunEndReceipt,
  CrewSnapshot,
  Crewmate,
} from "@t3tools/contracts";
import { crewAgentRefusal } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { crewTaskDraft } from "@t3tools/client-runtime/zerops/crew/crewTaskDraft";
import type { MateTintId } from "@t3tools/shared/brand";
import { crewCountsAsPiece } from "@t3tools/shared/crewPieces";
import { createSharer } from "@t3tools/shared/structuralSharing";

import { crewNeedActions, crewNeedFixable } from "../zerops/crew/CrewRows.logic";
import type { CrewOpenLogin } from "../zerops/crew/crewLimit.logic";
import type { CrewmatesNow } from "~/zerops/crew/crewmatesNow";
import type {
  CrewRunsOnMark,
  CrewRunsOnMarks,
} from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { crewAskGoalLead } from "./crewAsk.logic";
import {
  type CrewReportEnd,
  crewReportEnd,
  crewReportPiece,
  crewReportRow,
  crewReportSaysMore,
} from "./crewReport.logic";

/** Who reads the card: one who may run the crew, or one who reads along, and whose crew it is. */
export type CrewRunViewer =
  | { readonly kind: "runs" }
  | {
      readonly kind: "reads";
      readonly lock: CrewLockOwnership;
      /** The Mate's owner by name, whose review a finished piece waits for; `null` unknown. */
      readonly owner: string | null;
    };

export interface CrewRunCardInput {
  readonly environmentId?: string;
  /**
   * The card's ask: the run is this card's while it names it. `null` stands for no card: the
   * crew's current run and its start, whichever card named them (`crewRunNow`).
   */
  readonly key: string | null;
  /**
   * The run the card proposes: its why, or `null` without one. `null` for a card that proposes no
   * run of its own (the "New crew" card), which draws only a run its press started.
   */
  readonly proposal: { readonly why: string | null; readonly goal: string } | null;
  /**
   * The proposal cannot tell which of the Mate's crews it is for (`crewRunCrewOf`): it offers no
   * Start, and `crew` is none of them.
   */
  readonly picks?: true;
  /** `null` while the crew is unread. */
  readonly crew: CrewSnapshot | null;
  /** The newest end report in the card's conversation that names the card; `null` before one. */
  readonly report: CrewRunEndReceipt | null;
  /**
   * The Drafts the Mate's run that the report woke left (`draftsLeftByTurn`): where a run on main
   * put its work (`crewTaskDraft`). Empty before the report, or where that run is not read.
   */
  readonly answered: ReadonlySet<number>;
  /** The crewmates whose turn runs, by handle, as the frame last said (`crewAtWorkNow`). */
  readonly working: ReadonlySet<string>;
  /** `false`: the frame is not current, so nothing on the card is drawn at work. */
  readonly current?: boolean | undefined;
  readonly mateName: string;
  readonly viewer: CrewRunViewer;
  /** Presses act on what is shown: the crew is current here and whose its logins are is read. */
  readonly ready: boolean;
  /**
   * This reader may stop the card's run, as the Crew tab's head decides it (`crewModePressLock`):
   * every member may, a colleague who reads along may not.
   */
  readonly stops: boolean;
  /** Why nothing starts in the Draft the card names (`crewDraftLine`), else `null`. */
  readonly draftHeld: string | null;
  /** What the run costs (`useCrewMeter`). */
  readonly meter: CrewMeter;
  readonly plan: string;
  /** What each crewmate runs on (`crewRunsOnMarks`); absent while the Mate's logins are not read. */
  readonly runsOn?: CrewRunsOnMarks;
  /** What each crewmate at work does this moment (`useCrewmatesNow`). */
  readonly doing?: CrewmatesNow;
  /** Now, for how long a wait has stood and the run's clock. */
  readonly nowMs: number;
  /** The reader's hour clock, which a time of day on the run is said on. */
  readonly clock: HourClock;
  /** The Mate's application is known, so the change a run made can open. */
  readonly opensChanges: boolean;
  /** The logins work a usage limit holds can go on with now (`useCrewOpenLogins`). */
  readonly openLogins: ReadonlyArray<CrewOpenLogin>;
}

/** What the card highlights in its notice. */
/** `near`: a limit the run nears, amber. */
export type CrewRunTone = "quiet" | "busy" | "waiting" | "failed" | "ok" | "held" | "near";

type CrewRunProgress = NonNullable<CrewDetailedStanding["progress"]>;
export type CrewRunFace = CrewDetailedStanding["roster"][number] & {
  /** What it runs on; absent while the Mate's logins are not read. */
  readonly runsOn?: CrewRunsOnMark;
};

/** A crewmate as the fold lists the crew: face, name, what it does. */
interface CrewRunMember {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** What it does beside its name where its job does not say it ("Lead", "Reviews"). */
  readonly tag: string | null;
  readonly job: string;
}

type CrewRunTerms = NonNullable<CrewDetailedStanding["terms"]>;

export interface CrewRunSay {
  readonly tone: CrewRunTone;
  /**
   * Its line. Where the run waits on the reader, their move as its wait names it ("Accept Nell's
   * plan"), or for a wait that names none why the run stands.
   */
  readonly words: string;
  /** Under a move, what it cannot say: the crewmate's own question, why its lead stopped. */
  readonly about?: string | undefined;
  /** Whose face it wears, by handle: the crewmate it is about; `null` for the run's own. */
  readonly face: string | null;
}

type CrewRunWait = NonNullable<CrewDetailedStanding["waits"]>;

/** What the card's one press does. */
export type CrewRunPressAction =
  | { readonly kind: "start" }
  | { readonly kind: "review"; readonly taskId: string }
  | { readonly kind: "command"; readonly command: CrewCommand }
  /** A new run on what is left, naming the card. */
  | { readonly kind: "finish" }
  | {
      readonly kind: "changes";
      readonly draft: { readonly number: number };
    }
  /** A crewmate's conversation, where the reader tells it what to change. */
  | { readonly kind: "chat"; readonly handle: string }
  /** A crewmate's page in the Crew tab, where what it runs on is picked. */
  | { readonly kind: "model"; readonly handle: string };

/** The card's one press. */
type CrewRunPress = CrewRunPressAction & {
  readonly label: string;
  /** What it does: its tooltip. */
  readonly does: string;
  readonly variant: "primary" | "secondary";
  readonly disabled: boolean;
  /** Why its piece stopped, where the card's one line cannot say it: the press stands beside it. */
  readonly about?: string | undefined;
  /** The stopped piece it is for, by the id its row shows (`CrewRunPiece.shows`). */
  readonly piece?: string | undefined;
};

export interface CrewRunMenuItem {
  readonly label: string;
  readonly action: CrewRunPressAction;
}

export interface CrewRunPiece {
  readonly id: string;
  /**
   * The task whose state the row says: the piece's own id, or a review of it that broke or asks
   * the reader, which its row draws.
   */
  readonly shows: string;
  /** Its title up to the first colon, and its whole title. */
  readonly name: string;
  readonly title: string;
  /** Whom the row is about, by handle: its builder, or the reviewer whose review it draws. */
  readonly who: string;
  /** Its builder is at it now, or its checks run: the face works, unless the frame is `unseen`. */
  readonly busy: boolean;
  /** Its frame is not current: its row says what it last said, and no face on it works. */
  readonly unseen?: true | undefined;
  /**
   * Who judges it while it is checked: its reviewer, or the lead, and whether they are at it now
   * (`crewPieceReview`); `null` where nobody does.
   */
  readonly judge: { readonly handle: string; readonly now: boolean } | null;
  /** Where it stands, in a word: "Planned", "Building", "Your review", "Done". */
  readonly place: string;
  /** What it waits for, or why it stopped, past its place; `null` where the place says it all. */
  readonly words: string | null;
  /**
   * `attention` waits on this reader · `failed` broke · `busy` being built · `off` off the plan,
   * taken off it or finished with no code in · `null` at rest.
   */
  readonly tone: "attention" | "failed" | "busy" | "off" | null;
  /** What pressing it opens: the piece's own panel, or nothing here: its crewmate is opened. */
  readonly opens: { readonly kind: "review"; readonly taskId: string } | null;
  /** It is in the Mate's code, or finished with nothing of its own to add. */
  readonly done: boolean;
  /** It is built and waits to go in: its review, its Accept or its landing. */
  readonly built: boolean;
  /** It was taken off the plan: its work is not added. */
  readonly dropped: boolean;
  /** Its lead proposes it: the person has not agreed to it yet. */
  readonly proposed: boolean;
  /** Someone of the crew began it: it never reads as next, however long it waits. */
  readonly begun: boolean;
  /**
   * How long it has taken so far, or took (`crewPieceTime`); once built, how long its review has
   * been at it, which its word beside the time names.
   */
  readonly time: CrewPieceTime | null;
}

/** A plan's pieces as its list stands them, each piece on one shelf. */
export interface CrewPieceShelves {
  /** Begun, under way or waiting on someone: what waits on the reader first, then what broke. */
  readonly now: ReadonlyArray<CrewRunPiece>;
  /** Planned, in the plan's order. */
  readonly next: ReadonlyArray<CrewRunPiece>;
  /** Finished or taken off the plan. */
  readonly over: ReadonlyArray<CrewRunPiece>;
}

/** Where each piece of a plan stands in its list: a finished one never pushes a live one down. */
export function crewPieceShelves(pieces: ReadonlyArray<CrewRunPiece>): CrewPieceShelves {
  const rank = ({ tone, busy }: CrewRunPiece): number =>
    tone === "attention" ? 0 : tone === "failed" ? 1 : busy || tone === "busy" ? 2 : 3;
  const open = pieces.filter((piece) => !piece.done && !piece.dropped);
  const live = (piece: CrewRunPiece) => piece.built || rank(piece) < 3 || piece.begun;
  return {
    now: open.filter(live).toSorted((a, b) => rank(a) - rank(b)),
    next: open.filter((piece) => !live(piece)),
    over: pieces.filter((piece) => piece.done || piece.dropped),
  };
}

/** A crewmate's face on the card's line-up, its corner state only. */
export interface CrewRunSeatFace {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  /**
   * `working` a ring while it works · `asks` its face asking, where it asks the reader something
   * (never the reader's mark, which is their own seat's) · `failed` red where it broke · `null`
   * at rest, as a builder is whose piece is ready.
   */
  readonly corner: "working" | "asks" | "failed" | null;
  /** What moves is its copy of the code, on its way: it works on nothing yet. */
  readonly readies?: true;
  /** Its name, its seat and what it is at: its tooltip. */
  readonly words: string;
}

/** One seat of the crew as the card's line-up draws it, its caption written once before its faces. */
export interface CrewRunSeat {
  readonly kind: (typeof KIND_ORDER)[number];
  /** "Leads", "Builds", "Reviews". */
  readonly caption: string;
  readonly faces: ReadonlyArray<CrewRunSeatFace>;
}

/** What one segment of the meter says of its piece. */
export type CrewRunSegment = "done" | "waits" | "failed" | "left";

/** The card's one meter: a segment per piece of work, and how far the run is (`crewFarWords`). */
export interface CrewRunMeter extends CrewProgress {
  readonly segments: ReadonlyArray<CrewRunSegment>;
}

/**
 * A question of the crew's that waits on this reader, answered on the card: by one of the choices
 * its asker offers, else in the reader's own words.
 */
interface CrewRunReply {
  /** What it answers (`CrewAttention.replyKey`). */
  readonly replyKey?: string | undefined;
  /** The crewmate who asks, by handle. */
  readonly handle: string;
  /** The piece it is about; `null` for the lead's own question. */
  readonly taskId: string | null;
  readonly choices: ReadonlyArray<string>;
}

export interface CrewRunCard {
  readonly draftScope?: string | undefined;
  readonly questionAt?: string | undefined;
  readonly phase: CrewCardPhase;
  /** Its frame is not current: the card says what it last said, and nothing on it works. */
  readonly unseen?: true | undefined;
  readonly phaseWords: string | null;
  readonly progressWords: string | null;
  /** The crew's own name, beside its faces; `null` while its feed names none. */
  readonly crewName: string | null;
  /** The crew, the lead first: each face in the mood of what it is at. */
  readonly roster: ReadonlyArray<CrewRunFace>;
  /** From the lead's planning on; `null` before a plan, or for a run only its report tells. */
  readonly progress: CrewRunProgress | null;
  /**
   * What the count cannot say while nothing waits on this reader: a proposal's why, the copies on
   * their way, how a run ended, a colleague's view of a question; `null` where it says it all.
   */
  readonly say: CrewRunSay | null;
  /** What waits on this reader first; `null` for nothing, and for a reader who may not act. */
  readonly waits: CrewRunWait | null;
  readonly press: CrewRunPress | null;
  /** A second press beside it, where what waits offers two (Let it, Not now); `null` for none. */
  readonly beside: CrewRunPress | null;
  /**
   * Every other way on that is open while something else waits first: each broken piece's (its
   * entry in `fixes`) that the press does not offer, so a question asked after a piece broke never
   * hides that piece's retry. The line still says the first wait alone.
   */
  readonly also: ReadonlyArray<CrewRunPress>;
  /** A question of the crew's this reader answers here, in the press's place; `null` for none. */
  readonly reply: CrewRunReply | null;
  /** The quiet ways on, behind ···. */
  readonly menu: ReadonlyArray<CrewRunMenuItem>;
  /** Who is on the crew, for the fold before any piece exists. */
  readonly crew: ReadonlyArray<CrewRunMember>;
  /**
   * What the fold holds: who is on the crew (a proposal, the lead planning), every piece by name,
   * or where the pieces of a run only its report tells are now; `null`: no fold.
   */
  readonly fold: "crew" | "pieces" | "report" | null;
  /** The fold stands open unasked: the run is on, or something of it waits on this reader. */
  readonly unfolds: boolean;
  /** The limits a proposal keeps; `null` once it is no proposal. */
  readonly terms: CrewRunTerms | null;
  /** What the proposal gives the crew to do, before its first heading; `null` once it is none. */
  readonly goal: string | null;
  /** Every piece of the run, what waits on this reader first, then by where it stands. */
  readonly pieces: ReadonlyArray<CrewRunPiece>;
  /**
   * Each piece that broke while the run works, its way on by its id, as the card's press offers it
   * once that piece waits first (Ask its builder to try again): its builder's piece card offers it
   * too. None once the run stopped, and none for a reader who may not run the crew.
   */
  readonly fixes: Readonly<Record<string, CrewRunPress>>;
  /**
   * What the run used of its limits while it runs within them — under way, paused, at a limit;
   * empty once it ended, finished or stopped, and with no run of this card on the crew.
   */
  readonly usage: ReadonlyArray<CrewRunLimitPart>;
  /** How a run that no longer works stands, in a word: "Finished", "Stopped"; `null` before. */
  readonly standing: string | null;
  /** Every piece is in and the run ends by itself: its lead finishes it, then its work goes in. */
  readonly wraps: boolean;
  /** When its run began; `null` before one. */
  readonly startedAt: string | null;
  /** Who its run lets finished pieces in by (`crewReviewer`); `null` before a run. */
  readonly landing: CrewLandingMode | null;
  /** How the run ended, as its report says it; `null` before the report. */
  readonly end: CrewReportEnd | null;
  /** Why this reader may not act, and who may; `null` for one who may. */
  readonly watch: string | null;
  /** The crew in its seats, Leads, Builds, Reviews, each face's corner its state. */
  readonly seats: ReadonlyArray<CrewRunSeat>;
  /** Pieces done of the pieces the person agreed to; `null` before they accept a plan. */
  readonly meter: CrewRunMeter | null;
  /**
   * The card is one row where the run happened: the run ended and nothing of it is left for the
   * reader. It stays a card while something is.
   */
  readonly row: boolean;
  /**
   * The Draft that holds the run's work, by number (`crewTaskDraft`): the one it worked in, the one
   * its report says its work went into, or for a run on main the one the Mate opened in the turn
   * its report woke; `null` for none.
   */
  readonly draft: number | null;
  /** A limit the run under way nears (`crewLimitNearWords`); `null` while every one is far. */
  readonly near: string | null;
  /** What each crewmate at work does this moment, by handle. */
  readonly doing: CrewmatesNow;
}

const NOBODY_DOES: CrewmatesNow = {};

type Placed = CrewDetailedStanding["pieces"][number];

const KIND_ORDER: ReadonlyArray<Crewmate["kind"]> = ["lead", "writer", "reader"];

const NONE_ANSWERED: ReadonlySet<number> = new Set();

/** What a run is read from where no card stands: the card's input without a card's own. */
export type CrewRunNowInput = Omit<
  CrewRunCardInput,
  "key" | "proposal" | "report" | "answered" | "draftHeld"
>;

/**
 * The crew's current run as a card would draw it, whichever card named it, for a surface that
 * stands for no card (the conversation's header, a run's own card in the conversation): its start,
 * its count, its sentence, what waits on the reader and its press; `null` while the crew has no run
 * and none is starting. `ended`: the run's end report, where one came: a run its feed no longer
 * counts (its plan gone with its stop) counts what its report says, as its ended row does from its
 * report alone (`crewReportRow`), and its work is in the Draft the report leads to
 * (`crewTaskDraft`).
 */
export function crewRunNow(
  input: CrewRunNowInput,
  ended: Pick<CrewRunCardInput, "report" | "answered"> | null = null,
): CrewRunCard | null {
  const card = crewRunCard({
    ...input,
    key: null,
    proposal: null,
    report: null,
    answered: NONE_ANSWERED,
    draftHeld: null,
  });
  if (card === null || ended?.report == null || input.crew?.starting !== undefined) return card;
  const { report, answered } = ended;
  // The report ends the run the card draws, never a later run of its crew.
  const run = input.crew?.run;
  const end = run == null || run.id === report.run ? crewReportEnd(report, input.mateName) : null;
  return {
    ...card,
    meter: card.meter ?? crewReportRow(report).meter,
    draft: crewTaskDraft({ worked: card.draft, report, answered }),
    ...(end === null
      ? {}
      : { end, say: leadSaysWhy(end, input.crew?.crewmates ?? []) ?? card.say }),
  };
}

/**
 * A run that finished with nothing to add says why in its lead's words, under its lead's face: its
 * card says how it ended already. `null` for any other end, or where its lead said nothing.
 */
function leadSaysWhy(
  end: CrewReportEnd,
  crewmates: NonNullable<CrewRunCardInput["crew"]>["crewmates"],
): CrewRunSay | null {
  return end.noChanges && end.said !== null
    ? {
        words: end.said,
        tone: "quiet",
        face: crewmates.find((crewmate) => crewmate.kind === "lead")?.handle ?? null,
      }
    : null;
}

/**
 * A surface's reader of its run's card: each new answer shared with the last, so a card read again
 * from a crew that says the same — re-read, joined anew to threads that changed elsewhere — is the
 * card already drawn, and nothing on it is drawn again. The card is plain data for this: every
 * figure in it moves only as fast as what it says (a wait's length by the minute).
 */
export const crewRunCardSharer = (): ((card: CrewRunCard | null) => CrewRunCard | null) =>
  createSharer<CrewRunCard | null>();

export function crewRunCard(input: CrewRunCardInput): CrewRunCard | null {
  // A report that names another crew than the one read settles the card alone: nothing of the crew
  // read (its name, its faces, its run) is the card's.
  const own =
    input.report?.crew === undefined || input.crew?.crewId === input.report.crew
      ? input
      : { ...input, crew: null };
  const card = crewRunStandingCard(own);
  return card === null
    ? null
    : { ...card, ...crewRunLook(card, own.crew), doing: own.doing ?? NOBODY_DOES };
}

/** What the card draws over its standing: its seats, its meter, and whether it is a row. */
function crewRunLook(
  card: StandingCard,
  crew: CrewRunCardInput["crew"],
): Pick<CrewRunCard, "seats" | "meter" | "row" | "near" | "draft"> {
  const kindOf = (handle: string) =>
    crew?.crewmates.find((crewmate) => crewmate.handle === handle)?.kind ?? "writer";
  // The crewmate who asks the reader something, where the wait is one's ask. A piece to review is
  // nobody's: its builder's part is done, and the move is the reader's.
  const asks = card.waits !== null && card.waits.asks ? card.waits.face : null;
  const seats = KIND_ORDER.map((kind) => ({
    kind,
    caption: CREW_WORDS.seats[kind],
    faces: card.roster
      .filter((face) => kindOf(face.handle) === kind)
      .map((face) => ({
        handle: face.handle,
        name: face.name,
        tint: face.tint,
        corner:
          face.handle === asks
            ? ("asks" as const)
            : face.state === "broke"
              ? ("failed" as const)
              : crewFaceMoves(face.state)
                ? ("working" as const)
                : null,
        ...(face.state === "coming" ? { readies: true as const } : {}),
        words: face.words,
      })),
  })).filter((seat) => seat.faces.length > 0);
  const work = card.pieces.filter((piece) => piece.tone !== "off" && !piece.proposed);
  const over = card.phase === "stopped" || card.phase === "ended";
  const segment = (piece: CrewRunPiece): CrewRunSegment =>
    piece.done
      ? "done"
      : piece.tone === "attention"
        ? "waits"
        : piece.tone === "failed"
          ? "failed"
          : "left";
  const RANK: Readonly<Record<CrewRunSegment, number>> = {
    done: 0,
    waits: 1,
    failed: 2,
    left: 3,
  };
  // A run only its report tells counts what the report says landed of all it names.
  const reported =
    work.length === 0 && card.end !== null
      ? {
          done: card.end.landed.reduce((sum, group) => sum + group.pieces.length, 0),
          rest:
            card.end.held.reduce((sum, holder) => sum + holder.pieces.length, 0) +
            card.end.open.length,
        }
      : null;
  const meter: CrewRunMeter | null =
    work.length > 0
      ? {
          segments: work.map(segment).toSorted((a, b) => RANK[a] - RANK[b]),
          done: work.filter((piece) => piece.done).length,
          total: work.length,
          // The Mate's own count, as every other place says it; an ended run has none.
          ...(over || crew?.progress?.review === undefined ? {} : { review: crew.progress.review }),
        }
      : reported !== null && reported.done + reported.rest > 0
        ? {
            segments: [
              ...Array.from({ length: reported.done }, () => "done" as const),
              ...Array.from({ length: reported.rest }, () => "left" as const),
            ],
            done: reported.done,
            total: reported.done + reported.rest,
          }
        : null;
  const under = card.phase === "running" || card.phase === "planning";
  const { draftNumber: draft } = card;
  return {
    seats,
    meter,
    row: over && card.waits === null && card.reply === null,
    near: under && card.waits === null ? crewLimitNearWords(card.usage) : null,
    draft,
  };
}

/** The card as its standing says it, before its look (`crewRunLook`). */
type StandingCard = Omit<CrewRunCard, "seats" | "meter" | "row" | "near" | "draft" | "doing"> & {
  /** The Draft its run works in, by number; `null` for a run in none. */
  readonly draftNumber: number | null;
};

function crewRunStandingCard(input: CrewRunCardInput): StandingCard | null {
  const { crew, key, report, mateName, viewer } = input;
  const owner = viewer.kind === "reads" ? (viewer.owner ?? "its owner") : null;
  const crewmates = crew?.crewmates ?? [];
  const nameOf = (handle: string | null): string =>
    crewmates.find((crewmate) => crewmate.handle === handle)?.displayName ?? "The crew";
  const watch = viewer.kind === "reads" ? crewLockWords(viewer.lock) : null;
  const standing = crewRunStanding(
    {
      snapshot: crew,
      ...(key === null
        ? {}
        : {
            card: {
              ask: key,
              proposes: input.proposal !== null,
              ...(report === null ? {} : { report }),
              ...(input.picks === undefined ? {} : { picks: input.picks }),
            },
          }),
      mateName,
      nowMs: input.nowMs,
      clock: input.clock,
      working: input.working,
      current: input.current,
      acts: viewer.kind === "runs",
      meter: input.meter,
      plan: input.plan,
      canFix: (need) => crew !== null && crewNeedFixable(need, crew, mateName, input.openLogins),
    },
    crew?.run ?? null,
  );
  const runs = viewer.kind === "runs" && standing.known;
  const { phase, ownRun, ownStart, phaseWords, progressWords, pieces: placed, waits } = standing;
  if (phase === null) return null;
  const orderOf = (handle: string) => {
    const mate = crewmates.find((each) => each.handle === handle);
    return mate === undefined ? KIND_ORDER.length : KIND_ORDER.indexOf(mate.kind);
  };
  const roster = standing.roster
    .toSorted((a, b) => orderOf(a.handle) - orderOf(b.handle))
    .map((face): CrewRunFace => {
      const runsOn = input.runsOn?.[face.handle];
      return runsOn === undefined ? face : { ...face, runsOn };
    });
  const members: ReadonlyArray<CrewRunMember> = crewmates.map((crewmate) => {
    const job = crewJobLine(crewmate.jobFirstLine, crewmate.displayName);
    return {
      handle: crewmate.handle,
      name: crewmate.displayName,
      tint: crewmate.tint,
      tag: crewRoleTag(crewmate.kind, crewmate.displayName, job),
      job,
    };
  });
  const unseen = input.current === false ? ({ unseen: true } as const) : {};
  const need = waits === null ? undefined : crew?.attention.find((row) => row.id === waits.needId);
  const base: StandingCard = {
    questionAt: need?.at,
    draftScope:
      input.environmentId === undefined || crew === null
        ? undefined
        : JSON.stringify([input.environmentId, crew.crewId, ownRun?.id]),
    phase,
    ...unseen,
    phaseWords,
    progressWords,
    crewName: crew?.crew?.name ?? null,
    roster,
    progress: null,
    say: null,
    waits: null,
    press: null,
    beside: null,
    also: [],
    reply: null,
    menu: [],
    crew: members,
    fold: null,
    unfolds: false,
    terms: null,
    goal: null,
    pieces: [],
    fixes: {},
    usage: [],
    standing: null,
    wraps: standing.wraps,
    startedAt: ownRun?.startedAt ?? null,
    landing: ownRun?.options.landing ?? null,
    end: null,
    watch,
    // The Draft its run works in, or once its report came, the one its work went into.
    draftNumber: crewTaskDraft({
      worked: ownStart?.draft?.number ?? ownRun?.draft?.number ?? null,
      report: standing.reported ? report : null,
      answered: input.answered,
    }),
  };
  // A reader who may not run the crew is offered no press.
  const press = (
    label: string,
    does: string,
    action: CrewRunPressAction,
    variant: CrewRunPress["variant"] = "primary",
    disabled = !input.ready,
  ): CrewRunPress | null =>
    !runs || (action.kind === "changes" && !input.opensChanges)
      ? null
      : { ...action, label, does, variant, disabled };
  const stopOf = (runId: string | undefined): ReadonlyArray<CrewRunMenuItem> =>
    runId === undefined || !input.stops || !standing.known
      ? []
      : [
          {
            label: CREW_RUN_PRESS.stop,
            action: { kind: "command", command: { _tag: "stop", runId } },
          },
        ];

  // Never a press its Draft refuses: the card says why in its place.
  const startPress = (label: string, disabled = !input.ready) =>
    input.draftHeld === null
      ? press(label, CREW_RUN_PRESS.startLine, { kind: "start" }, "primary", disabled)
      : null;
  const notice = (words: string | null, tone: CrewRunTone): CrewRunSay | null =>
    words === null ? null : { words, tone, face: standing.sayFace };

  const end = standing.reported && report !== null ? crewReportEnd(report, mateName) : null;
  const endNotice: CrewRunSay | null =
    end === null
      ? null
      : (leadSaysWhy(end, crewmates) ??
        notice(
          end.verdict,
          end.tone === "added" ? "ok" : end.tone === "stopped" ? "held" : "quiet",
        ));
  // Counted or not (an older Mate's stopped run says no count), what is left can be gone on with.
  const onPlan = placed.filter((piece) => piece.lane !== "off");
  if (end !== null && (ownRun === null || onPlan.length === 0)) {
    return {
      ...base,
      // The crew as it was called when the run ended: its report keeps the name.
      crewName: report?.crewName ?? base.crewName,
      say: endNotice,
      fold: crewReportSaysMore(end) ? "report" : null,
      end,
    };
  }
  switch (phase) {
    case "proposed":
      return {
        ...base,
        // What the press ends comes before why the crew is proposed.
        say:
          standing.say === null
            ? notice(input.proposal?.why ?? null, "quiet")
            : notice(standing.say, "held"),
        press: startPress(CREW_RUN_PRESS.start),
        terms: standing.terms,
        goal: input.proposal === null ? null : crewAskGoalLead(input.proposal.goal),
        fold: members.length === 0 ? null : "crew",
      };
    case "unavailable":
    case "elsewhere":
      return { ...base, say: notice(standing.say, "quiet") };
    case "refused":
      return {
        ...base,
        say: notice(input.draftHeld ?? standing.say, "held"),
        press: startPress(CREW_RUN_PRESS.startAgain),
      };
    case "starting":
      return {
        ...base,
        say: notice(standing.say, "busy"),
        menu: stopOf(ownStart?.run ?? ownRun?.id),
      };
    case "late":
      // Its Stop stands behind ···, as every run's does.
      return {
        ...base,
        waits,
        say: waits === null ? notice(standing.say, "held") : null,
        menu: stopOf(ownStart?.run),
      };
    default:
      return ownRun === null ? null : runCard(ownRun);
  }

  function runCard(on: CrewRun): StandingCard {
    const finished = phase === "stopped" || phase === "ended";
    const left =
      standing.progress === null
        ? onPlan.filter((piece) => piece.lane !== "code").length
        : standing.progress.total - standing.progress.inCode;
    const finish =
      finished && left > 0 && runs
        ? {
            label: CREW_RUN_PRESS.finish,
            does: CREW_RUN_PRESS.finishLine,
          }
        : null;
    // Every piece in with nothing asked: its lead finishes the run, or the reader does where no
    // lead is at work on it (its `finish` wait).
    const finishRun: CrewRunPressAction = {
      kind: "command",
      command: { _tag: "finish", runId: on.id },
    };
    const waitPress = (): CrewRunPress | null => {
      if (waits === null) return null;
      switch (waits.kind) {
        // The plan's pieces stand in the fold, open while it waits; Accept starts them all.
        case "plan": {
          const [first, ...rest] = placed
            .filter(({ task }) => crewPieceRead(task).stage === "proposed")
            .map(({ task }) => task.id);
          return first === undefined
            ? null
            : press(WORK_PRESS_WORDS.accept, CREW_PROCESS_WORDS.acceptPlanTip, {
                kind: "command",
                command: { _tag: "planAccept", taskIds: [first, ...rest] },
              });
        }
        // A question is answered by its own reply, in the press's place; so is a lead that planned
        // nothing or left its pieces standing, which the reader tells how to go on.
        case "asks":
        case "idle":
        case "still":
          return null;
        // Every piece is in and its lead did not finish: the finish is the reader's, or, where
        // the landed work moved and no finish verifies it, the Stop that keeps its work.
        case "unfinished":
          return waits.moved
            ? press(CREW_PROCESS_WORDS.stopKeepWork, CREW_PROCESS_WORDS.stopKeepWorkTip(mateName), {
                kind: "command",
                command: { _tag: "stop", runId: on.id },
              })
            : press(CREW_PROCESS_WORDS.finishRun, CREW_PROCESS_WORDS.finishRunTip, finishRun);
        case "finish":
          return press(CREW_PROCESS_WORDS.finishRun, CREW_PROCESS_WORDS.finishRunTip, finishRun);
        // Let it, its row's first act; Not now stands beside it (`besidePress`).
        case "dev": {
          const [allow] = rowActs();
          return allow === undefined
            ? null
            : press(allow.label, allow.line, { kind: "command", command: allow.command });
        }
        case "review":
          return waits.taskId === null
            ? null
            : press(CREW_RUN_PRESS.review, CREW_RUN_PRESS.reviewLine, {
                kind: "review",
                taskId: waits.taskId,
              });
        case "fails":
        case "stuck":
          return pieceFix(placed.find(({ task }) => task.id === waits.taskId));
        case "copy":
          return waits.face === null
            ? null
            : press(CREW_ROW_VERBS.rebuildCopy, CREW_RUN_PRESS.copyLine, {
                kind: "command",
                command: { _tag: "rebuildCopy", handle: waits.face },
              });
        // Its copy comes by itself once one is given back; Try again asks now, as after the pool
        // was made larger.
        case "room":
          return waits.face === null
            ? null
            : press(CREW_ROW_VERBS.tryAgain, CREW_RUN_PRESS.copyLine, {
                kind: "command",
                command: { _tag: "rebuildCopy", handle: waits.face },
              });
        case "paused": {
          const resume = standing.mode.press;
          if (resume === null) return null;
          return press(resume.label, resume.line, {
            kind: "command",
            command: { _tag: "resume", runId: on.id },
          });
        }
        case "late":
          return null;
        // Its agent's plan is used up: the row's own press, its work on another agent.
        case "held": {
          const held = crew?.attention.find((each) => each.id === waits.needId);
          const [act] = held === undefined ? [] : needCommands(held);
          return act === undefined
            ? null
            : press(act.label, act.line, { kind: "command", command: act.command });
        }
      }
    };
    const allIn = phase === "running" && standing.allIn;
    const thePress = waitPress();
    // A run that waits can be stopped as one that runs can: paused by a person, or because a
    // login it needs is not signed in, Resume must never be its only way on, so a paused run's Stop
    // stands beside it (`besidePress`). In every other state Stop and Finish stand behind ···.
    const stoppable =
      phase === "running" || phase === "planning" || phase === "paused" || phase === "finishing";
    const menu: ReadonlyArray<CrewRunMenuItem> = stoppable
      ? [
          // A run with every piece in, or whose lead planned nothing or left it standing, can be
          // finished whatever else waits on the reader and whoever's act its finish is.
          ...(runs &&
          (allIn || waits?.kind === "idle" || waits?.kind === "still") &&
          !(waits?.kind === "unfinished" && waits.moved)
            ? [{ label: CREW_PROCESS_WORDS.finishRun, action: finishRun }]
            : []),
          ...(waits?.kind === "paused" ? [] : stopOf(on.id)),
        ]
      : finish !== null
        ? [{ label: finish.label, action: { kind: "finish" } }]
        : [];
    const say =
      waits !== null
        ? null
        : end !== null
          ? end.tone === "added" || (end.tone === "stopped" && phase === "stopped")
            ? null
            : endNotice
          : notice(
              standing.say,
              phase === "finishing"
                ? "busy"
                : phase === "paused"
                  ? "failed"
                  : standing.sayFace === null
                    ? "quiet"
                    : standing.roster.find((face) => face.handle === standing.sayFace)?.state ===
                        "broke"
                      ? "failed"
                      : "held",
            );
    // The broken piece the press itself offers its way on for, where it waits first.
    const fixed = waits?.kind === "fails" || waits?.kind === "stuck" ? waits.taskId : null;
    const fixes = placed.flatMap((piece) => {
      const fix = pieceFix(piece);
      if (fix === null) return [];
      const stop = standing.stops[piece.task.id];
      // A sentence, as the card's one line says it: said beside its press, that line is not said twice.
      return [
        [
          piece.task.id,
          { ...fix, piece: piece.task.id, about: stop === undefined ? undefined : sentence(stop) },
        ] as const,
      ];
    });
    const also = fixes.flatMap(([taskId, fix]) => (taskId === fixed ? [] : [fix]));
    // One stopped piece is the card's own line; two or more each say their own beside their press.
    const first = also.length === 0 ? undefined : fixes.find(([taskId]) => taskId === fixed);
    return {
      ...base,
      progress: standing.runProgress,
      say,
      waits,
      press: first?.[1] ?? thePress,
      beside: besidePress(),
      also,
      reply: replyOf(),
      menu,
      fold: placed.length === 0 ? "crew" : "pieces",
      unfolds: !finished || waits !== null,
      pieces: pieceRows(phase === "stopped"),
      fixes: Object.fromEntries(fixes),
      usage: standing.limits.parts,
      standing: finished ? phaseWords : null,
      end,
    };
  }

  /**
   * What stands beside the press: Not now beside Show it, Drop it beside a stopped run's piece
   * to review, Ask the lead to change its plan, Stop beside Resume.
   */
  function besidePress(): CrewRunPress | null {
    if (waits?.kind === "paused" && ownRun !== null && input.stops)
      return press(
        CREW_RUN_PRESS.stop,
        CREW_RUN_PRESS.stopLine,
        { kind: "command", command: { _tag: "stop", runId: ownRun.id } },
        "secondary",
      );
    if (
      waits?.kind === "review" &&
      waits.taskId !== null &&
      (phase === "stopped" || phase === "ended")
    )
      return press(
        CREW_RUN_PRESS.drop,
        CREW_RUN_PRESS.dropLine,
        { kind: "command", command: { _tag: "discard", taskId: waits.taskId } },
        "secondary",
      );
    const lead = crewmates.find((crewmate) => crewmate.kind === "lead");
    if (waits?.kind === "plan" && lead !== undefined)
      return press(
        CREW_RUN_PRESS.askToChange(lead.displayName),
        CREW_RUN_PRESS.askToChangeLine(lead.displayName),
        { kind: "chat", handle: lead.handle },
        "secondary",
        false,
      );
    // A login holds crewmates: its row's second way on (a move to another agent, or its own agent
    // again) beside the first.
    if (waits?.kind !== "dev" && waits?.kind !== "held") return null;
    const [, second] = rowActs();
    return second === undefined
      ? null
      : press(second.label, second.line, { kind: "command", command: second.command }, "secondary");
  }

  /** The question, or the lead that planned nothing or left it standing, that waits on this reader's reply. */
  function replyOf(): CrewRunReply | null {
    if (
      waits?.kind !== "asks" &&
      waits?.kind !== "idle" &&
      waits?.kind !== "still" &&
      waits?.kind !== "unfinished"
    )
      return null;
    if (need?.handle == null) return null;
    return {
      handle: need.handle,
      taskId: need.taskId,
      ...(need.replyKey === undefined ? {} : { replyKey: need.replyKey }),
      choices: need.choices ?? [],
    };
  }

  /** The presses a need offers, as its row on the Crew tab offers them, in its order. */
  function needCommands(need: NonNullable<Parameters<typeof fixOf>[1]>) {
    if (crew === null) return [];
    return crewNeedActions(need, crew, mateName, input.openLogins).flatMap((act) =>
      act.kind === "command" ? [act] : [],
    );
  }

  /**
   * The presses the row the run waits on offers, in its order: a dev service's ask, Let it first,
   * Not now after it; a held login's, its move first, its own agent after it.
   */
  function rowActs() {
    return need === undefined ? [] : needCommands(need);
  }

  /** A piece's way on where it broke while the run works (`fixOf`); `null` for any other. */
  function pieceFix(piece: Placed | undefined): CrewRunPress | null {
    if (piece?.kind !== "broke" || (phase !== "running" && phase !== "planning")) return null;
    const fix = fixOf(piece.task, piece.need);
    if (fix === undefined) return null;
    return press(fix.label, fix.does, fix.action);
  }

  /**
   * A broken piece's press: its row's first command, said as asking its builder; for a piece its
   * builder's agent refused, its builder's page, where another model is picked.
   */
  function fixOf(
    task: Placed["task"],
    need: CrewAttention | undefined,
  ):
    | {
        readonly label: string;
        readonly does: string;
        readonly action: CrewRunPressAction;
      }
    | undefined {
    const who = nameOf(task.owner);
    const { name } = crewReportPiece(task.title);
    if (need === undefined)
      return {
        label: CREW_RUN_PRESS.retry(who),
        does: CREW_RUN_PRESS.retryLine(who, name),
        action: { kind: "command", command: { _tag: "taskRetry", taskId: task.id } },
      };
    if (need.handle !== null && crewAgentRefusal(need) !== null)
      return {
        label: CREW_RUN_PRESS.changeModel(who),
        does: CREW_RUN_PRESS.changeModelLine(who),
        action: { kind: "model", handle: need.handle },
      };
    const [action] = needCommands(need);
    if (action === undefined) return undefined;
    // A piece that could not start is started again, its copy set up again where that held it:
    // nothing is asked of its builder, so its press is the row's own Try again.
    const label =
      action.command._tag === "askFix"
        ? WORK_PRESS_WORDS.fix(who)
        : need.kind !== "cant-start" &&
            (action.command._tag === "taskRetry" || action.command._tag === "message")
          ? CREW_RUN_PRESS.retry(who)
          : action.label;
    return {
      label,
      does: action.line,
      action: { kind: "command", command: action.command },
    };
  }

  /** A piece's words: where it stands, and what it waits for. */
  function pieceWords(piece: Placed, stopped: boolean) {
    return crewRunPieceWords(piece, crew!, mateName, input.nowMs, input.clock, owner, stopped);
  }

  /**
   * Every piece of work as a row, in the plan's order: a row keeps its place as its piece moves
   * on, and what waits on the reader is told by its mark. A review is no row of its own, as it is
   * no piece the meter counts (`crewCountsAsPiece`): it is drawn in the row of the piece it reviews,
   * whose words name its reviewers while they judge it, and whose row says the review's own state
   * where it broke or asks the reader.
   */
  function pieceRows(stopped: boolean): ReadonlyArray<CrewRunPiece> {
    const inPlan = placed.toSorted((a, b) => a.task.number - b.task.number);
    const needsReader = (piece: Placed) => piece.kind === "broke" || piece.kind === "asks";
    // Its own panel: to judge it, or while nobody has begun it, since its crewmate's conversation
    // holds nothing of it yet and its brief and *Drop it* stand there alone.
    const reads = (piece: Placed) =>
      (piece.kind === "ready" && runs) ||
      (piece.kind === "next" && crewPieceRead(piece.task).stage !== "proposed");
    return inPlan
      .filter((piece) => crewCountsAsPiece(piece.task))
      .map((piece) => {
        const { stage, discarded } = crewPieceRead(piece.task);
        const { name, title } = crewReportPiece(piece.task.title);
        const drawn =
          needsReader(piece) || piece.lane === "off"
            ? piece
            : (inPlan.find((each) => each.task.reviews === piece.task.id && needsReader(each)) ??
              piece);
        const { place, words, waits, review, checks } = pieceWords(drawn, stopped);
        const time = crewPieceTime(piece.task, standing.board.busy, {
          attention: crew?.attention ?? [],
          works: drawn.kind === "builds",
          waits,
        });
        // Built, its word says who reviews it: the time is that review's, not the piece's life.
        const reviewSince =
          inPlan.find(
            (each) =>
              each.task.reviews === piece.task.id && crewPieceRead(each.task).stage === "working",
          )?.task.startedAt ?? drawn.need?.at;
        return {
          id: piece.task.id,
          shows: drawn.task.id,
          name,
          title,
          who: drawn.task.owner,
          busy: drawn.kind === "builds" || checks,
          ...unseen,
          judge: review,
          place,
          words,
          tone:
            drawn.kind === "broke"
              ? "failed"
              : runs && (drawn.kind === "ready" || drawn.kind === "asks")
                ? "attention"
                : drawn.kind === "builds"
                  ? "busy"
                  : drawn.lane === "off"
                    ? "off"
                    : null,
          opens: reads(piece) ? { kind: "review", taskId: piece.task.id } : null,
          // In the Mate's code, or off the plan finished with nothing of its own to add.
          done: piece.lane === "code" || (piece.lane === "off" && !discarded),
          built: piece.lane === "review",
          dropped: piece.lane === "off" && discarded,
          proposed: stage === "proposed",
          begun: piece.lane === "build" || time !== null,
          time:
            piece.lane !== "review"
              ? time
              : time === null || reviewSince === undefined
                ? null
                : { since: reviewSince },
        };
      });
  }
}

/** Words said as a sentence: ending in its stop. */
const sentence = (words: string): string => (/[.!?…:]$/u.test(words) ? words : `${words}.`);

/**
 * What the card says under its line-up: what waits on the reader, as their move where the run's
 * wait names one (accept the lead's plan, accept a built piece, answer a crewmate) with what the
 * move cannot say under it, else why the run stands; with nothing waiting, a limit the run nears,
 * else what the card's faces and meter cannot say; `null` for none.
 */
export function crewRunNotice(card: CrewRunCard): CrewRunSay | null {
  const waits = card.waits;
  if (waits === null) {
    if (card.near !== null) return { tone: "near", words: sentence(card.near), face: null };
    // The expanded card has no phase label while the crew hands its work to the Draft.
    return card.say === null || (card.phase !== "finishing" && card.say.words === card.phaseWords)
      ? null
      : { ...card.say, words: sentence(card.say.words) };
  }
  const { move, face } = waits;
  const why = waits.detail === null ? null : sentence(waits.detail);
  return move === null
    ? { tone: "waiting", words: why ?? sentence(waits.words), face }
    : { tone: "waiting", words: move, ...(why === null ? {} : { about: why }), face };
}
