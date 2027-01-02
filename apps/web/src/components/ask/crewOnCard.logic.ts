/**
 * What a task's lifecycle card (`ChangeCard`) draws of the crew that does it: one decision over
 * the crew proposed for the task, the reader's press on its way, the crew's set-up, its run as the
 * crew tells it (`crewRunCard`) and whether the crew still stands.
 *
 * A crew stands and takes many tasks; the card is the task's. Before anyone has the task the card
 * proposes a crew for it: the crew's name and line-up, what this task may use, and the one press
 * that starts it. Once the crew has the task it is the card's worker, one body under the path in
 * every place that draws it (`CrewBody`). Until its lead has a plan that body is the crew as it was
 * offered, whoever is at it in their ring, and in the press's seat what runs (`progress`) or what it
 * waits for (`rests`). With a plan it is the crew's people on one line with how far its pieces are,
 * and a row for whoever works or asks (`crewBodyRows`). While the crew's run is alive, or something
 * of it waits on the reader, the crew leads the card: its words and presses stand where the change's
 * would. Once it is over the change leads, and the crew's line stays, at rest.
 *
 * What waits on the reader is one answer (`waits`), drawn one way in every state: the task's stop
 * and the reader's own seat on the crew's line wear their mark, never a crewmate's face, and the
 * card's words, the reader's answer and its presses stand together as the reader's part, headed
 * by their move where the wait names one (`CrewRunSay`), else by why the crew stands.
 */
import type {
  CrewLineUpReader,
  CrewLineUpSeat,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  crewBrokenCopyWord,
  CREW_PROCESS_WORDS,
  CREW_PULSE_WORDS,
  CREW_ROW_VERBS,
  CREW_RUN_PRESS,
  CREW_TASK_WORDS,
  CREW_WORDS,
  CREW_WRAPPING_UP,
  crewAloneWord,
  crewFarWords,
  crewLandingAskPress,
  crewLandingRefusal,
  crewNamingTheMate,
  crewNeedAct,
  crewShipAskPress,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewReviewer } from "@t3tools/client-runtime/zerops/crew/crewLanding";
import type { CrewStartHeld } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { PROCESS_PRESS_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ChangeCardRun } from "@t3tools/client-runtime/zerops/work/changeCard";
import { type WorkTitleRow, workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { CrewLaneState, Crewmate, ThreadId, ZeropsAgentId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";

import { TAKEN_TASK_PRESSES } from "../zerops/projectAutomation/taskBoard.logic";
import { NOT_NOW } from "./ask.logic";
import type { TaskHeadWay } from "../zerops/taskChapter.logic";
import type { CrewCardJob } from "./crewCard.logic";
import type { CrewReportFace } from "./CrewReport";
import type { CrewReportEnd } from "./crewReport.logic";
import {
  type CrewRunCard,
  type CrewRunFace,
  type CrewRunMenuItem,
  type CrewRunMeter,
  type CrewRunPiece,
  type CrewRunPressAction,
  type CrewRunSay,
  type CrewRunSeat,
  crewRunNotice,
} from "./crewRunCard.logic";

/** The crew a card proposes for its task, before the reader's press. */
export interface CrewProposal {
  /** The crew's own name: its fence's, the standing crew's, else its template's. */
  readonly name: string;
  /** `create`: the Mate has no such crew, and the press makes it; `use`: it stands. */
  readonly kind: "create" | "use";
  /** The crew offered already works on a task: this one waits its turn. */
  readonly atWork: boolean;
  /**
   * Another of the Mate's crews that works now, by its name: the crews take turns, so this one
   * starts the task after it. `null` while the others are at rest.
   */
  readonly behind: string | null;
  /** Who it seats, as the line-up draws them; a crewmate new to the Mate says so under its name. */
  readonly seats: ReadonlyArray<CrewLineUpSeat>;
  /** Who reviews while no crewmate does. */
  readonly you: CrewLineUpReader | null;
  /** Each proposed crewmate's job, which its face opens under the line-up; `null`: none opens. */
  readonly jobs: ReadonlyMap<string, CrewCardJob> | null;
  /**
   * Why it cannot start now, said where its start would stand; `null` while it can. `edit`: a
   * change to the crew is what clears it.
   */
  readonly held: { readonly words: string; readonly edit: boolean } | null;
  /** Where its work goes, where that needs saying (a Draft it builds in, main beside open Drafts). */
  readonly where: string | null;
  /** Each agent the Mate isn't signed in to, in its words. */
  readonly missing: ReadonlyArray<string>;
  /** One press per such agent this reader can sign the Mate in to here. */
  readonly signIns: ReadonlyArray<{ readonly agentId: ZeropsAgentId; readonly name: string }>;
  /** The Mate, which may do the task alone instead of the crew that stands. */
  readonly mateName: string;
  /** The reader may run crews here. */
  readonly acts: boolean;
  /** Edit crew opened the proposed crew in the Crew tab, which offers what the card did. */
  readonly inCrewTab?: boolean | undefined;
  /** Edit crew was pressed: the proposed crew is being written for the Crew tab. */
  readonly opening?: boolean | undefined;
  /**
   * Where its builders can work (the Mate's dev services, the project's dev pools) is still being
   * read: a crew to be written waits for it, Create and Edit held in place, never written without
   * the places its Mate named.
   */
  readonly placesUnread?: boolean | undefined;
}

/** One builder's copy of the code while the crew is set up. */
export interface CrewCopy {
  readonly handle: string;
  readonly name: string;
  readonly state: "queued" | "running" | "done" | "failed";
  /** Why it failed, where the crew says. */
  readonly reason?: string | undefined;
  /** Made once and gone since: the crew makes it again. */
  readonly gone?: boolean | undefined;
}

export interface CrewOnCardInput {
  /** The crew the card proposes; `null` once the task is a crew's. */
  readonly proposal: CrewProposal | null;
  /** The reader's press was taken and the crew has not answered yet. */
  readonly pressed: boolean;
  /** The copies its builders work in, while they are made or one failed; `null` once they stand. */
  readonly copies: {
    readonly rows: ReadonlyArray<CrewCopy>;
    /** When the set-up began, where the crew says. */
    readonly since?: string | undefined;
  } | null;
  /** The crew's run for this task (`crewRunCard`); `null` before the crew tells any. */
  readonly run: CrewRunCard | null;
  /**
   * The run stands with nobody at work and nothing asked, its lead woken once already: the lead,
   * and its own last words where it left any.
   */
  readonly short: { readonly handle: string; readonly words: string | null } | null;
  /** Who reviews while no crewmate does: drawn in Reviews on the crew's line. */
  readonly you?: CrewLineUpReader | null | undefined;
  /**
   * The Mate's crews the person picks among, where the card cannot tell which the task is for
   * (`crewRunCrewOf`): one press each, in place of a Start.
   */
  readonly pick?: ReadonlyArray<{ readonly crewId: string; readonly name: string }> | undefined;
  /** The crew was removed, while the task was its or since. */
  readonly removed: boolean;
  /**
   * The task's start waits up next for another crew's turn (`behind`, that crew's name where the
   * Mate says it), and `key` takes it off (`CrewUpNext.key`); `null` while it does not.
   */
  readonly upNext?:
    | {
        readonly crew: string | null;
        readonly behind: string | null;
        readonly key?: string | undefined;
      }
    | null
    | undefined;
  /**
   * Its start waited up next and could not begin when its turn came, so the crew dropped it: what
   * holds it now is said as its turn having come.
   */
  readonly missed?: boolean | undefined;
  /**
   * Why its start cannot begin until the Mate acts, in the crew's words (`crewStartHeld`): a
   * builder's dev service off main, known before any press, or the crew's last work in no Draft
   * yet; absent for none.
   */
  readonly held?: CrewStartHeld | null | undefined;
  /** The Mate was asked to clear it from the card and is at it: the press that asked says so. */
  readonly asked?: boolean | undefined;
  /** Where the task's work goes, where that needs saying, while the crew has no plan yet. */
  readonly where?: string | null | undefined;
  /**
   * The reader put the proposal off, in the words of how (Not now, the Mate alone): the card
   * settles to its row and offers nothing.
   */
  readonly putOff?: string | null | undefined;
  /** The task was taken again since: the card is of an earlier take, which starts nothing more. */
  readonly takenAgain?: boolean | undefined;
  /** When its run ended, as the reader's clock says it; `null` before its report. */
  readonly endedWhen: string | null;
  readonly mateName: string;
  /**
   * The Board task whose chapter the card stands in, the card being its one card there: Mark
   * done is its press where it is done by hand (`done`), and its ways stand behind ···.
   */
  readonly task?:
    | {
        readonly done: boolean;
        readonly ways: ReadonlyArray<{ readonly label: string; readonly way: TaskHeadWay }>;
      }
    | undefined;
}

/** What a press of the crew's on the card does. */
export type CrewCardAct =
  | CrewRunPressAction
  /** Makes the proposed crew and starts the task on it. */
  | { readonly kind: "create" }
  /** Starts the task on the standing crew. */
  | { readonly kind: "use" }
  /** The proposed crew in the Crew tab. */
  | { readonly kind: "edit" }
  | { readonly kind: "notNow" }
  /** The Mate does the task without a crew. */
  | { readonly kind: "alone" }
  /** Asks the Mate to fix a builder's copy that could not be made. */
  | { readonly kind: "fixCopy"; readonly handle: string }
  /** Asks the Mate to ship the crew's last work into a Draft, so the crew can start on main. */
  | { readonly kind: "ship"; readonly refusal: string }
  /** Asks the Mate to put a builder's dev service back on main, so the crew can start there. */
  | { readonly kind: "move"; readonly refusal: string }
  /** Signs the Mate in to an agent a proposed crewmate runs on. */
  | { readonly kind: "signIn"; readonly agentId: ZeropsAgentId }
  /** Names the crew the task is for, where the card cannot tell among the Mate's crews. */
  | { readonly kind: "pick"; readonly crewId: string }
  /**
   * One of its Board task's ways (Mark done, Put back, Open on the Board), where the card is the
   * task's one card in its chapter.
   */
  | { readonly kind: "task"; readonly way: TaskHeadWay };

/** The offer's own presses, which the card's host does: every act that is no press of a run's. */
export type CrewOfferAct = Exclude<CrewCardAct, CrewRunPressAction>;

const OFFER_ACTS: ReadonlySet<string> = new Set([
  "create",
  "use",
  "edit",
  "notNow",
  "alone",
  "fixCopy",
  "ship",
  "move",
  "signIn",
  "pick",
  "task",
] satisfies ReadonlyArray<CrewOfferAct["kind"]>);

export const isCrewOfferAct = (act: CrewCardAct): act is CrewOfferAct => OFFER_ACTS.has(act.kind);

export interface CrewCardPress {
  readonly act: CrewCardAct;
  readonly label: string;
  /** What it does: its tooltip. */
  readonly does: string | null;
  readonly look: "primary" | "secondary" | "quiet";
  readonly disabled: boolean;
  /** Why its piece stopped: the press stands beside this line, its own row of the reader's part. */
  readonly about?: string | undefined;
  /** The stopped piece it is for (`CrewRunPiece.shows`): its row holds this press while the pieces are open. */
  readonly piece?: string | undefined;
  /**
   * A second way beside what the card is at: Edit crew beside its start, Don't start it beside the
   * turn it waits. Under a finger a narrow card has room for one press a row, so there it stands
   * behind ···.
   */
  readonly second?: true | undefined;
  /** This press is under way: its working word, and past a second the wait cue (`withCrewPress`). */
  readonly working?: { readonly word: string; readonly cue: boolean } | undefined;
}

type CrewCardCommand = Extract<CrewCardAct, { readonly kind: "command" }>["command"];

/** The crew's press under way: its command, its working word, past a second the wait cue. */
export interface CrewPressUnderWay {
  readonly command: CrewCardCommand;
  readonly word: string;
  readonly cue: boolean;
}

/**
 * The card with the crew's press under way drawn on it (design-system §9): the press it is says
 * its working word, and every other command press holds while it is under way, one press of a crew
 * at a time; an answer under way says it on the answer the reader gave, and the reply holds. A Stop,
 * pressed behind ···, says it where the crew says how far it is.
 * `keyOf` tells a command's press apart (`crewCommandKey`).
 */
export function withCrewPress(
  crew: CrewOnCard,
  pressing: CrewPressUnderWay | null,
  keyOf: (command: CrewCardCommand) => string,
): CrewOnCard {
  if (pressing === null) return crew;
  const pressed = pressing.command;
  return {
    ...crew,
    presses: crew.presses.map((press) => {
      if (press.act.kind !== "command") return press;
      return keyOf(press.act.command) === keyOf(pressed)
        ? { ...press, disabled: true, working: { word: pressing.word, cue: pressing.cue } }
        : { ...press, disabled: true };
    }),
    reply: crew.reply === null ? null : replyUnderPress(crew.reply, pressing),
    ...(pressed._tag === "stop" ? stopping(crew, pressing.word) : {}),
  };
}

/** The crew's Stop under way, in its count's place at the end of its line, or as what it is at. */
const stopping = (crew: CrewOnCard, word: string): Partial<CrewOnCard> => ({
  end:
    crew.end?.kind === "meter"
      ? { ...crew.end, last: { word, why: CREW_RUN_PRESS.stopLine } }
      : crew.end === null
        ? null
        : { kind: "word", word },
  progress: crew.progress === null ? null : inSeat(word),
});

/** The reply with the crew's press under way on it: it holds, and one it is itself says so. */
export function replyUnderPress(
  reply: CrewCardReply,
  pressing: CrewPressUnderWay | null,
): CrewCardReply {
  if (pressing === null) return reply;
  const pressed = pressing.command;
  return {
    ...reply,
    held: true,
    ...((pressed._tag === "answer" &&
      reply.kind === "answer" &&
      pressed.replyKey === reply.replyKey &&
      pressed.handle === reply.handle &&
      pressed.taskId === reply.taskId) ||
    (pressed._tag === "tell" && reply.kind === "tell")
      ? { working: { text: pressed.text, word: pressing.word, cue: pressing.cue } }
      : {}),
  };
}

export const replyIdentity = (reply: CrewCardReply) =>
  JSON.stringify([reply.kind, reply.handle, reply.taskId, reply.replyKey, reply.questionAt]);

/** Both answer the one question, or tell the one lead. */
export const sameReply = (one: CrewCardReply, other: CrewCardReply): boolean =>
  replyIdentity(one) === replyIdentity(other);

/** What the reader writes on the card: a crewmate's question answered, or its lead told. */
export interface CrewCardReply {
  /** What it answers (`CrewAttention.replyKey`); a Mate on an older version sends none. */
  readonly replyKey?: string | undefined;
  readonly questionAt?: string;
  /** `answer` a question's reply; `tell` words for a lead that stopped short. */
  readonly kind: "answer" | "tell";
  readonly handle: string;
  readonly taskId: string | null;
  readonly choices: ReadonlyArray<string>;
  readonly placeholder: string;
  /** A press of the crew's is under way: the reply holds (`withCrewPress`). */
  readonly held?: boolean | undefined;
  /** The reader's answer under way: the words it sent, its working word, past a second the cue. */
  readonly working?:
    | { readonly text: string; readonly word: string; readonly cue: boolean }
    | undefined;
}

/** What the crew's presses on the card do, as its host wires them. */
export interface CrewCardActions {
  readonly onPress: (press: CrewCardPress, from: HTMLElement) => void;
  /**
   * Sends what the reader wrote: a question's answer, or words for the lead. `taken` runs once the
   * Mate took it, and not where it refused.
   */
  readonly onReply: (reply: CrewCardReply, text: string, taken?: () => void) => void;
  readonly onMenu: (act: CrewCardAct) => void;
  /** A piece's row: its review, where it waits for this reader's. */
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** Each crewmate's face and chat, for a run only its report tells. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  /**
   * A crewmate's face, on the crew's line and its line-up: its press (`useOpenCrewSeat`), `null`
   * where it opens nothing; absent, no face is a press.
   */
  readonly faceOpens?: ((handle: string) => (() => void) | null) | undefined;
}

/**
 * The end of the crew's line: how far its pieces are, or before a plan its state in a word. With
 * every piece in the count has nothing left to say, so what comes last stands in its place (`last`).
 */
export type CrewLineEnd =
  | {
      readonly kind: "meter";
      readonly meter: CrewRunMeter;
      readonly last?: { readonly word: string; readonly why: string } | undefined;
    }
  | { readonly kind: "word"; readonly word: string };

/** The crew as a task's lifecycle card draws it. */
export interface CrewOnCard {
  readonly draftScope?: string | undefined;
  readonly name: string;
  /** Nobody has the task yet: no stop of its path is lit. */
  readonly offered: boolean;
  /**
   * The crew as a crew is drawn everywhere (its line-up at 44, names under faces), from its offer
   * until its lead has a plan; `null` from then on, its one line (`seats`) in its place.
   */
  readonly lineUp: {
    readonly seats: ReadonlyArray<CrewLineUpSeat>;
    readonly you: CrewLineUpReader | null;
    readonly jobs: ReadonlyMap<string, CrewCardJob> | null;
  } | null;
  /** The crew in its seats on its one line, each face's corner its state. */
  readonly seats: ReadonlyArray<CrewRunSeat>;
  /** Who reviews while no crewmate sits in Reviews: the line's last seat is theirs. */
  readonly you: CrewLineUpReader | null;
  readonly end: CrewLineEnd | null;
  /** Its words and presses stand in place of the change's. */
  readonly leads: boolean;
  /** Someone of the crew works: the stop turns. */
  readonly pulse: boolean;
  /**
   * Something of it waits on the reader: the stop and their own seat (`you`) wear their mark, and
   * its words, their answer and its presses stand as the reader's part of the card.
   */
  readonly waits: boolean;
  /** It broke: the stop stands in the failed ink. */
  readonly failed: boolean;
  /** The one line of words, where words add something. */
  readonly notice: CrewRunSay | null;
  /** The piece `notice` is about (`CrewRunPiece.shows`), whose row says it no second time. */
  readonly noticeOf: string | null;
  /** A second, quiet line: where its work goes, why this reader only reads, an agent signed out. */
  readonly notes: ReadonlyArray<string>;
  /** What runs before there is a plan: the press on its way, the copies being made, the lead's plan. */
  readonly progress: ChangeCardRun | null;
  /** What the card waits for, in the same seat, while nobody presses and nothing runs. */
  readonly rests: string | null;
  readonly presses: ReadonlyArray<CrewCardPress>;
  readonly reply: CrewCardReply | null;
  /** The quiet ways on, behind ···. */
  readonly menu: ReadonlyArray<
    CrewRunMenuItem | { readonly label: string; readonly action: CrewCardAct }
  >;
  /** Every piece of the plan, behind the meter. */
  readonly pieces: ReadonlyArray<CrewRunPiece>;
  /** Each crewmate's face, for a piece's builder. */
  readonly roster: ReadonlyArray<CrewRunFace>;
  /** What each crewmate at work does this moment, by handle. */
  readonly doing: CrewRunCard["doing"];
  /** The pieces stand open unasked: its run is on, or something of it waits on the reader. */
  readonly unfolds: boolean;
  /** How a run only its report tells ended, in place of its pieces. */
  readonly report: CrewReportEnd | null;
  /** Its short word on the card's folded row. */
  readonly word: string | null;
  /**
   * Its run is over and no Draft carries the task on: how it ended and when ("Stopped 11:42 AM").
   * Nobody has the task, so no stop of its path is lit, folded or open; the words stand under the
   * path behind the struck glyph.
   */
  readonly over: string | null;
  /** Over because its run finished: a passed stretch, never drawn as stopped. */
  readonly finished: boolean;
  /**
   * Over with nothing left for the reader: the card is its ended row, saying `over` (Stopped,
   * Finished, Crew removed, Not now).
   */
  readonly ended: string | null;
  /** Its crew was removed: nothing of the crew is left to open or press. */
  readonly gone: boolean;
  /**
   * Over, with its work in a Draft the client can name (`CrewRunCard.draft`): the card is that
   * work's numbered row where it was proposed, and the Draft's own card stands where the Draft does.
   */
  readonly draft: number | null;
}

const NO_PRESSES: ReadonlyArray<CrewCardPress> = [];

/**
 * The crew as a line-up seats it (the side panel, the Crew tab): the proposed crew as proposed,
 * else each face of its line at what it is at.
 */
export function crewLineUpSeats(crew: CrewOnCard): ReadonlyArray<CrewLineUpSeat> {
  if (crew.lineUp !== null && crew.offered) return crew.lineUp.seats;
  return crew.seats.flatMap((seat) =>
    seat.faces.map((face) => ({
      handle: face.handle,
      name: face.name,
      tint: face.tint,
      kind: seat.kind,
      state: face.corner ?? ("idle" as const),
    })),
  );
}

/** How it ended and when: "Stopped 11:42 AM". */
const dated = (word: string, when: string | null): string =>
  when === null ? word : `${word} ${when}`;

const idleSeat = (seat: CrewLineUpSeat) => ({
  handle: seat.handle,
  name: seat.name,
  tint: seat.tint as MateTintId,
  corner: null,
  words: seat.name,
});

/** A proposed crew on the one line its run will draw it on: every face at rest. */
function seatsOfProposal(seats: ReadonlyArray<CrewLineUpSeat>): ReadonlyArray<CrewRunSeat> {
  return (["lead", "writer", "reader"] as const)
    .map((kind) => ({
      kind,
      caption: CREW_WORDS.seats[kind],
      faces: seats.filter((seat) => seat.kind === kind).map(idleSeat),
    }))
    .filter((seat) => seat.faces.length > 0);
}

/**
 * The crew its press just took, before the crew says who is at what: its builders' copies are made
 * first, so those still to come are the faces that move.
 */
const takenSeats = (
  seats: ReadonlyArray<CrewLineUpSeat>,
  copies: CrewOnCardInput["copies"],
): ReadonlyArray<CrewLineUpSeat> =>
  seats.map((seat) => {
    const copy = copies?.rows.find(({ handle }) => handle === seat.handle)?.state;
    return {
      ...seat,
      state:
        copy === "failed"
          ? "failed"
          : seat.kind !== "writer" || copy === "done"
            ? "rests"
            : "working",
    };
  });

/** A crew's seats as the line-up its proposal stood in, each at what it is at, or `otherwise`. */
const lineUpOf = (
  seats: ReadonlyArray<CrewRunSeat>,
  notes: ReadonlyMap<string, string | undefined>,
  otherwise: "rests" | "idle",
): ReadonlyArray<CrewLineUpSeat> =>
  seats.flatMap((seat) =>
    seat.faces.map((face) => {
      const note = notes.get(face.handle);
      return {
        handle: face.handle,
        name: face.name,
        tint: face.tint,
        kind: seat.kind,
        state: face.corner ?? otherwise,
        ...(note === undefined ? {} : { note }),
      };
    }),
  );

/**
 * A run at its pieces, held or over: a builder's copy made, made again or given back is then the
 * run's own, never the card setting up.
 */
const PAST_SET_UP: ReadonlySet<CrewRunCard["phase"]> = new Set([
  "running",
  "paused",
  "finishing",
  "stopped",
  "ended",
]);

const base = (name: string): CrewOnCard => ({
  name,
  offered: false,
  lineUp: null,
  seats: [],
  you: null,
  end: null,
  leads: true,
  pulse: false,
  waits: false,
  failed: false,
  notice: null,
  noticeOf: null,
  notes: [],
  progress: null,
  rests: null,
  presses: NO_PRESSES,
  reply: null,
  menu: [],
  pieces: [],
  roster: [],
  doing: {},
  unfolds: false,
  report: null,
  word: null,
  over: null,
  finished: false,
  ended: null,
  gone: false,
  draft: null,
});

const making = (state: CrewLaneState | undefined): boolean =>
  state === "creating" || state === "setting-up";

/** A builder's copy of the code: being made, made, or failed. */
const builderCopy = (row: Crewmate): "running" | "done" | "failed" => {
  const state = row.lane?.state;
  return state === "failed" || state === "missing"
    ? "failed"
    : state === undefined || making(state)
      ? "running"
      : "done";
};

/** Why a builder's copy failed: the engine's words, or that a copy made before is gone. */
const copyReason = (row: Crewmate, mateName: string): string | undefined => {
  if (row.lane?.state === "failed") return row.lane.detail ?? undefined;
  if (row.lane?.state === "missing") return crewBrokenCopyWord(row.lane, mateName) ?? undefined;
  return undefined;
};

/**
 * The builders' copies of a crew on its way to its task, for its card wherever it is drawn: each
 * builder's, and since when the first of those still being made is; `null` while none is.
 */
export function crewCopiesMade(
  crewmates: ReadonlyArray<Crewmate>,
  mateName: string,
): CrewOnCardInput["copies"] {
  const builders = crewmates.filter((row) => row.kind === "writer");
  if (builders.every((row) => builderCopy(row) === "done")) return null;
  const since = builders
    .flatMap((row) => (row.lane?.stoodAt === undefined ? (row.lane?.startedAt ?? []) : []))
    .toSorted()[0];
  return {
    rows: builders.map((row) => ({
      handle: row.handle,
      name: row.displayName,
      state: builderCopy(row),
      reason: copyReason(row, mateName),
      gone: row.lane?.state === "missing",
    })),
    ...(since === undefined ? {} : { since }),
  };
}

/** How long a crew's copies usually take, as Create crew's own tip says: about a minute. */
const COPIES_USUAL_MS = 60_000;

/** The copies as the card's progress: a step per builder, each saying how many stand before it. */
function copiesProgress(copies: NonNullable<CrewOnCardInput["copies"]>): ChangeCardRun | null {
  if (copies.rows.length === 0) return null;
  const steps = copies.rows.map((copy, index) =>
    CREW_TASK_WORDS.copyStep(copy.name, index, copies.rows.length),
  );
  const made = copies.rows.filter((copy) => copy.state === "done").length;
  return {
    label: CREW_TASK_WORDS.settingUp,
    steps,
    at: Math.min(made, steps.length - 1),
    ...(copies.since === undefined ? {} : { startedAt: copies.since }),
    usualMs: COPIES_USUAL_MS,
    meter: true,
  };
}

/** What the crew is at before it has a plan. */
const inSeat = (words: string, startedAt?: string | null): ChangeCardRun => ({
  label: words,
  steps: [words],
  at: 0,
  ...(startedAt == null ? {} : { startedAt }),
  meter: false,
});

/** The proposal: the crew at its line-up, what the task may use, and the press that starts it. */
function proposed(proposal: CrewProposal, pressed: boolean): CrewOnCard {
  const { name, behind } = proposal;
  // A crew takes a task only with someone to plan it and someone to build it: short of either,
  // the card says which and its one press is Edit crew.
  const noBuilder = !proposal.seats.some((seat) => seat.kind === "writer");
  const noLead = !proposal.seats.some((seat) => seat.kind === "lead");
  const unfit = noBuilder ? CREW_TASK_WORDS.noBuilder : noLead ? CREW_TASK_WORDS.noLead : null;
  const held = unfit === null ? proposal.held : { words: unfit, edit: true };
  // A crew still to be written waits for its places: both its presses hold where they stand.
  const unread = proposal.kind === "create" && proposal.placesUnread === true;
  const start: CrewCardPress =
    proposal.kind === "create"
      ? {
          act: { kind: "create" },
          label:
            behind === null ? CREW_TASK_WORDS.createAndStart : CREW_TASK_WORDS.createAndStartNext,
          does:
            behind === null
              ? CREW_TASK_WORDS.createAndStartTip
              : CREW_TASK_WORDS.createAndStartNextTip(behind),
          look: "primary",
          disabled: unread || proposal.opening === true,
        }
      : {
          act: { kind: "use" },
          label:
            proposal.atWork || behind !== null
              ? CREW_TASK_WORDS.startNextWith(name)
              : CREW_TASK_WORDS.startWith(name),
          does: proposal.atWork
            ? CREW_TASK_WORDS.startWithNextTip(name)
            : behind === null
              ? CREW_TASK_WORDS.startWithTip(name)
              : CREW_TASK_WORDS.startWithBehindTip(name, behind),
          look: "primary",
          disabled: false,
        };
  const opening = proposal.opening === true;
  const edit: CrewCardPress = {
    act: { kind: "edit" },
    label: CREW_TASK_WORDS.editCrew,
    does: null,
    // A crew that cannot take the task is changed first: Edit is then the card's one way on.
    look: held === null ? "secondary" : "primary",
    ...(held === null ? { second: true } : {}),
    disabled: unread || opening,
    ...(opening ? { working: { word: CREW_TASK_WORDS.openingTab, cue: false } } : {}),
  };
  const card: CrewOnCard = {
    ...base(name),
    offered: !pressed,
    pulse: pressed,
    lineUp: {
      seats: pressed ? takenSeats(proposal.seats, null) : proposal.seats,
      you: proposal.you,
      jobs: pressed ? null : proposal.jobs,
    },
    seats: seatsOfProposal(proposal.seats),
    // Pressed, only where its work goes still holds: that stands until the crew has a plan.
    notes: [
      ...(proposal.where === null ? [] : [proposal.where]),
      ...(pressed ? [] : proposal.missing),
    ],
  };
  // The press taken: it runs in the presses' seat, and nothing else on the card moves.
  if (pressed)
    return {
      ...card,
      progress: {
        label: CREW_TASK_WORDS.settingUp,
        steps: [
          proposal.kind === "create"
            ? CREW_TASK_WORDS.creating(name)
            : CREW_TASK_WORDS.starting(name),
        ],
        at: 0,
        meter: false,
      },
      word: CREW_TASK_WORDS.settingUp,
    };
  if (proposal.inCrewTab === true) return { ...card, rests: CREW_TASK_WORDS.inCrewTab };
  if (!proposal.acts) return { ...card, rests: CREW_TASK_WORDS.notStarted };
  return {
    ...card,
    waits: true,
    notice: held === null ? null : { tone: "held", words: held.words, face: null },
    // One filled press starts it; Edit crew, which starts nothing, beside it; the ways to put it
    // off behind ···: Not now, or the Mate alone instead of the crew that stands. A start that
    // would be refused is not drawn: its reason stands there, with Edit where that clears it.
    presses:
      held !== null
        ? held.edit
          ? [edit]
          : NO_PRESSES
        : [
            start,
            edit,
            ...proposal.signIns.map((agent): CrewCardPress => ({
              act: { kind: "signIn", agentId: agent.agentId },
              label: `Sign in to ${agent.name}…`,
              does: null,
              look: "secondary",
              disabled: false,
            })),
          ],
    menu: [
      proposal.kind === "create"
        ? { label: NOT_NOW, action: { kind: "notNow" } }
        : { label: crewAloneWord(proposal.mateName), action: { kind: "alone" } },
    ],
  };
}

const quiet = (press: CrewRunCard["press"], look: CrewCardPress["look"]): CrewCardPress | null =>
  press === null
    ? null
    : {
        act: press,
        label: press.label,
        does: press.does,
        // Several stopped pieces ask alike: no one of them leads.
        look:
          press.about !== undefined ? "secondary" : press.variant === "primary" ? look : "quiet",
        disabled: press.disabled,
        about: press.about,
        piece: press.piece,
      };

/**
 * The crew's short word on a folded row, where it has no meter to say its count: its state. That
 * it waits on the reader is the row's own mark and label, never this word.
 */
function rowWord(run: CrewRunCard, notice: CrewRunSay | null): string | null {
  if (notice?.tone === "failed" || notice?.tone === "held") return notice.words.replace(/\.$/u, "");
  if (run.meter !== null) return crewFarWords(run.meter);
  return run.phaseWords;
}

export function crewOnCard(input: CrewOnCardInput): CrewOnCard | null {
  const card = crewStands(input);
  if (card === null) return card;
  // Who reviews, in Reviews while no crewmate sits there: only where the pieces wait for them.
  const you = crewReviewer(
    input.you ?? input.proposal?.you ?? null,
    card.seats,
    input.run?.landing ?? undefined,
  );
  const seat = you === null ? null : marked(you, card);
  const seated = card.gone
    ? card
    : {
        ...card,
        you: seat,
        // Its line-up seats the same reader; a crew only offered leaves them unmarked.
        lineUp: card.lineUp === null ? null : { ...card.lineUp, you: card.offered ? you : seat },
      };
  const { task } = input;
  if (task === undefined || input.takenAgain === true) return seated;
  // Its task's Mark done is a press only where the work is done by hand and the card offers
  // nothing else; its task's ways stand behind ··· after the crew's. A run that finished with
  // nothing to add leaves its task done by hand, as its Mate's reply without a change does.
  const bare = card.presses.length === 0 && card.reply === null && card.progress === null;
  const byHand =
    task.done ||
    (input.run?.end?.noChanges === true && task.ways.some(({ way }) => way.kind === "done"));
  const ways = byHand && bare ? task.ways.filter(({ way }) => way.kind !== "done") : task.ways;
  return {
    ...seated,
    presses:
      byHand && bare
        ? [
            {
              act: { kind: "task", way: { kind: "done" } },
              label: TAKEN_TASK_PRESSES.done,
              does: null,
              look: "secondary",
              disabled: false,
            },
          ]
        : card.presses,
    menu: [
      ...card.menu,
      ...(task.done && !bare
        ? [
            {
              label: TAKEN_TASK_PRESSES.done,
              action: { kind: "task" as const, way: { kind: "done" as const } },
            },
          ]
        : []),
      ...ways.map(({ label, way }) => ({ label, action: { kind: "task" as const, way } })),
    ],
  };
}

/**
 * The reader in their seat on the crew's line, wearing their mark while the card waits on them. A
 * crew only proposed seats them as who would review, unmarked: its press is the card's own.
 */
const marked = (you: CrewLineUpReader, card: CrewOnCard): CrewLineUpReader => ({
  ...you,
  waits: card.waits && you.colleague !== true,
});

function crewStands(input: CrewOnCardInput): CrewOnCard | null {
  const { proposal, run } = input;
  const copies = run !== null && PAST_SET_UP.has(run.phase) ? null : input.copies;
  const where = input.where == null ? [] : [input.where];
  // Its crew is gone. A task's card outlives its crew and never turns back into an offer: what
  // its run left is its report's to tell, on the task's ended row, in the words it ended with.
  if (input.removed) {
    const name = run?.crewName ?? proposal?.name ?? "";
    const over = run !== null && (run.phase === "stopped" || run.phase === "ended");
    const ended = dated(
      over
        ? (run.standing ?? run.end?.ended ?? CREW_TASK_WORDS.crewRemoved)
        : CREW_TASK_WORDS.crewRemoved,
      input.endedWhen,
    );
    return {
      ...base(name),
      leads: false,
      gone: true,
      end: run?.meter == null ? null : { kind: "meter", meter: run.meter },
      report: run?.end ?? null,
      over: ended,
      finished: run?.phase === "ended",
      ended,
      word: ended,
      draft: over ? run.draft : null,
    };
  }
  // No run took it yet: what stands on it is an offer, or a start that waits or was refused.
  const unstarted = run === null || run.phase === "proposed" || run.phase === "refused";
  const settled = (words: string): CrewOnCard => ({
    ...base(proposal?.name ?? ""),
    leads: false,
    gone: true,
    over: words,
    ended: words,
    word: words,
  });
  if (input.takenAgain === true && unstarted && copies === null)
    return settled(CREW_TASK_WORDS.takenAgain);
  // Its start waits up next: nobody works it yet, and nothing spins; it says behind whom it waits.
  if (input.upNext != null) {
    const seats = proposal?.seats ?? [];
    return {
      ...base(input.upNext.crew ?? ""),
      offered: true,
      lineUp: proposal === null ? null : { seats, you: proposal.you, jobs: null },
      seats: proposal === null ? (run?.seats ?? []) : seatsOfProposal(seats),
      notes: where,
      rests: CREW_TASK_WORDS.waitsBehindSeat(input.upNext.behind),
      word: WORK_CARD_WORDS.upNext,
      presses:
        proposal?.acts !== true || input.upNext.key === undefined
          ? NO_PRESSES
          : [
              {
                act: { kind: "command", command: { _tag: "dropUpNext", key: input.upNext.key } },
                label: CREW_TASK_WORDS.dontStart,
                does: CREW_TASK_WORDS.dontStartTip,
                look: "secondary",
                disabled: false,
                second: true,
              },
            ],
    };
  }
  // A start the Mate has to clear first (a dev service off main, the crew's last work in no
  // Draft): the crew's words, and one press that asks the Mate from here. Nothing else starts it.
  if (input.held != null && unstarted && copies === null && !input.pressed) {
    // The held words say where it stands: no second line of where it would build.
    const offer = proposal === null ? null : proposed({ ...proposal, where: null }, false);
    const { held } = input;
    const ship = crewShipAskPress(input.mateName);
    const why = crewNamingTheMate(
      held.kind === "offMain" ? crewLandingRefusal(held.refusal) : held.refusal,
      input.mateName,
    );
    return {
      ...(offer ?? {
        ...base(run?.crewName ?? ""),
        seats: run?.seats ?? [],
        menu: run?.menu ?? [],
      }),
      offered: true,
      waits: true,
      // The crew's words name "your Mate": the card names the Mate.
      notice: {
        tone: "held",
        words: input.missed === true ? CREW_TASK_WORDS.turnCame(why) : why,
        face: null,
      },
      presses:
        (proposal?.acts ?? run?.press != null)
          ? [
              {
                ...(held.kind === "offMain"
                  ? {
                      act: { kind: "move", refusal: held.refusal },
                      label: crewLandingAskPress(input.mateName),
                      does: null,
                    }
                  : {
                      act: { kind: "ship", refusal: held.refusal },
                      label: ship.label,
                      does: ship.line,
                    }),
                look: "primary",
                // Asked, the Mate is at it: the card offers no start until it is done.
                disabled: input.asked === true,
                ...(input.asked === true
                  ? { working: { word: CREW_TASK_WORDS.mateAtIt(input.mateName), cue: true } }
                  : {}),
              },
            ]
          : NO_PRESSES,
      // Its folded row's word: that its turn came, else what holds it.
      word:
        input.missed === true
          ? CREW_TASK_WORDS.turnCameWord
          : held.kind === "offMain"
            ? why.replace(/\.$/u, "")
            : CREW_TASK_WORDS.heldBackWord,
    };
  }
  const started = run !== null && run.phase !== "proposed";
  if (!started && copies === null && input.putOff != null) return settled(input.putOff);
  if (!started && copies === null) {
    if (proposal === null) return null;
    return proposed(proposal, input.pressed);
  }
  const name = run?.crewName ?? proposal?.name ?? "";
  // While the person picks which crew it is for, it is nobody's yet: no crew stands on it.
  const picks = input.pick !== undefined && run?.phase === "unavailable";
  const seats = picks
    ? []
    : run === null || run.seats.length === 0
      ? seatsOfProposal(proposal?.seats ?? [])
      : run.seats;
  const notes = new Map([
    ...(proposal?.seats ?? []).map(({ handle, note }) => [handle, note] as const),
    ...(run?.roster ?? []).flatMap(({ handle, runsOn }) =>
      runsOn === undefined ? [] : [[handle, runsOn.note] as const],
    ),
  ]);
  // No crew can take it now (none stands, crews are off, the crew is at another task, the person
  // has yet to say which): the card says why, and offers the crews to pick among.
  const idle = run?.phase === "unavailable" || run?.phase === "elsewhere";
  /** The crew as its proposal drew it, for as long as it has no plan to list. */
  const peopled = (at: ReadonlyArray<CrewRunSeat>): CrewOnCard["lineUp"] =>
    at.length === 0
      ? null
      : {
          seats:
            run === null || run.seats.length === 0
              ? takenSeats(proposal?.seats ?? [], copies)
              : // Nobody has the task while no crew can take it: they stand in their colours.
                lineUpOf(at, notes, idle ? "idle" : "rests"),
          you: input.you ?? proposal?.you ?? null,
          jobs: null,
        };
  // A copy that could not be made or set up holds the crew before its run: its cause, in the words
  // that name whose code it held, and Try again, which sets it up again where it stands (a copy made
  // and gone since is made again). A cause Try again cannot clear is the Mate's: behind ···.
  const failedCopy = copies?.rows.find((copy) => copy.state === "failed");
  if (failedCopy !== undefined) {
    const fix = PROCESS_PRESS_WORDS.askToFix(input.mateName);
    const again = { _tag: "rebuildCopy", handle: failedCopy.handle } as const;
    const failed = seats.map((seat) => ({
      ...seat,
      faces: seat.faces.map((face) =>
        face.handle === failedCopy.handle ? { ...face, corner: "failed" as const } : face,
      ),
    }));
    return {
      ...base(name),
      lineUp: peopled(failed),
      seats: failed,
      notes: where,
      failed: true,
      waits: true,
      notice: {
        tone: "failed",
        words: CREW_PROCESS_WORDS.copyFailed(failedCopy.name, failedCopy.reason),
        face: failedCopy.handle,
      },
      presses: [
        failedCopy.gone === true
          ? {
              act: { kind: "command", command: again },
              label: CREW_ROW_VERBS.rebuildCopy,
              does: CREW_RUN_PRESS.copyLine,
              look: "primary",
              disabled: false,
            }
          : {
              act: { kind: "command", command: again },
              label: CREW_ROW_VERBS.tryAgain,
              does: CREW_RUN_PRESS.copyAgainLine,
              look: "primary",
              disabled: false,
            },
      ],
      menu: [
        ...(run?.menu ?? []),
        ...(failedCopy.gone === true
          ? []
          : [
              { label: fix.label, action: { kind: "fixCopy" as const, handle: failedCopy.handle } },
            ]),
      ],
      word: CREW_PROCESS_WORDS.copyFailed(failedCopy.name, undefined).replace(/\.$/u, ""),
    };
  }
  // Its copies on their way: they run in the card where its presses will stand, until something
  // of its run waits on the reader (its lead plans while a builder's copy is still made): then
  // the run leads, and the copies come on behind it.
  const runWaits = run !== null && (run.waits !== null || run.reply !== null);
  // Its lead already plans while a copy is still made: that is what the crew is at.
  const plans =
    run !== null &&
    (run.phase === "planning" ||
      (run.phase === "starting" &&
        run.seats.some(
          (seat) => seat.kind === "lead" && seat.faces.some((face) => face.corner === "working"),
        )));
  if (copies !== null && copies.rows.some((copy) => copy.state !== "done") && !runWaits && !plans) {
    return {
      ...base(name),
      lineUp: peopled(seats),
      seats,
      notes: where,
      pulse: true,
      progress: copiesProgress(copies),
      menu: run?.menu ?? [],
      word: CREW_TASK_WORDS.settingUp,
    };
  }
  if (run === null)
    return {
      ...base(name),
      lineUp: peopled(seats),
      seats,
      notes: where,
      pulse: true,
      progress: inSeat(CREW_TASK_WORDS.settingUp),
      word: CREW_TASK_WORDS.settingUp,
    };

  const over = run.phase === "stopped" || run.phase === "ended";
  const waits = run.waits !== null || run.reply !== null;
  // Until its lead has a plan the crew stands as it was offered, what it is at in the press's seat.
  const planless = !over && run.pieces.length === 0;
  const starts = run.phase === "starting" && !plans;
  // Said in its row, or at the end of the crew's line, it is no line of its own.
  const wraps = run.wraps && !waits && run.near === null;
  const notice = wraps || (planless && starts) ? null : crewRunNotice(run);
  const end: CrewLineEnd | null =
    run.meter !== null
      ? {
          kind: "meter",
          meter: run.meter,
          ...(wraps
            ? {
                last: {
                  word: CREW_WRAPPING_UP,
                  why:
                    run.phase === "finishing" || run.say === null
                      ? CREW_PULSE_WORDS.landing(input.mateName)
                      : run.say.words,
                },
              }
            : {}),
        }
      : null;
  const drawn: CrewOnCard = {
    ...base(name),
    draftScope: run.draftScope,
    // A start that was refused, or that no crew can take, left the task with nobody: no stop is
    // lit until it starts.
    offered: run.phase === "refused" || idle,
    // Refused, it is the offer again, in its colours.
    lineUp: !planless
      ? null
      : run.phase !== "refused" || proposal === null
        ? peopled(seats)
        : { seats: proposal.seats, you: input.you ?? proposal.you, jobs: null },
    seats,
    end,
    pieces: run.pieces,
    roster: run.roster,
    doing: run.doing,
    report: run.fold === "report" ? run.end : null,
    notes: [...(planless ? where : []), ...(run.watch === null ? [] : [run.watch])],
  };
  // Nobody works and nothing is asked: its lead's own last words, and the reader's ways on.
  if (input.short !== null && !over) {
    const lead = run.roster.find((face) => face.handle === input.short?.handle);
    const leadName = lead?.name ?? "The lead";
    const words =
      input.short.words === null
        ? CREW_TASK_WORDS.stoppedShortBare(leadName)
        : CREW_TASK_WORDS.stoppedShort(leadName, input.short.words);
    const stop = run.menu.find((item) => item.label === CREW_RUN_PRESS.stop);
    const finish = run.menu.find((item) => item.label === CREW_PROCESS_WORDS.finishRun);
    return {
      ...drawn,
      // Nobody plans or builds now: the line's end says a count, never a state it is not in.
      end: end?.kind === "meter" ? end : null,
      seats: seats.map((seat) => ({
        ...seat,
        faces: seat.faces.map((face) => ({
          ...face,
          corner: face.handle === input.short?.handle ? ("asks" as const) : null,
        })),
      })),
      waits: true,
      notice: {
        tone: "waiting",
        words: crewNeedAct(leadName, { kind: "row", row: "nothing-planned" }).phrase,
        about: words,
        face: input.short.handle,
      },
      reply: {
        kind: "tell",
        handle: input.short.handle,
        taskId: null,
        choices: [],
        placeholder: CREW_TASK_WORDS.tellField(leadName),
      },
      // The field tells the lead how to go on; Finish and Stop stand behind ···.
      menu: [
        { label: CREW_PROCESS_WORDS.finishRun, action: finish?.action ?? { kind: "finish" } },
        ...(stop === undefined ? [] : [stop]),
      ],
      word: CREW_TASK_WORDS.stoppedShortBare(leadName).replace(/\.$/u, ""),
    };
  }
  const leads = !over || waits || run.phase === "stopped";
  // Over, it says how it ended and when, whether or not something of it still waits on the reader.
  const how = run.standing ?? run.end?.ended ?? run.phaseWords ?? "";
  const ended = over ? dated(how, input.endedWhen) : null;
  // Said once: a notice that only repeats how it ended is not said again under it.
  const repeats = [how, run.end?.verdict].includes(notice?.words.replace(/\.$/u, ""));
  const said = repeats ? null : notice;
  const presses = [
    quiet(run.press, "primary"),
    quiet(run.beside, "secondary"),
    // Every other open way on stands beside what waits first, never hidden behind it.
    ...run.also.map((press) => quiet(press, "secondary")),
    ...(idle
      ? (input.pick ?? []).map((crew): CrewCardPress => ({
          act: { kind: "pick", crewId: crew.crewId },
          label: crew.name,
          // It only picks who works: the start is the next press.
          does: null,
          look: "secondary",
          disabled: false,
        }))
      : []),
  ].filter((press): press is CrewCardPress => press !== null);
  return {
    ...drawn,
    leads,
    pulse:
      run.unseen !== true &&
      (run.phase === "planning" ||
        run.phase === "finishing" ||
        run.phase === "starting" ||
        (run.phase === "running" && !waits)),
    // A refused start is the reader's move again, said with its reason as every one is.
    waits: waits || (run.phase === "refused" && presses.length > 0),
    failed: notice?.tone === "failed",
    notice: ended === null ? notice : said,
    noticeOf: run.waits?.taskId ?? null,
    progress:
      !planless || waits
        ? null
        : plans
          ? inSeat(CREW_TASK_WORDS.planning, run.startedAt)
          : starts
            ? inSeat(run.say?.words ?? CREW_TASK_WORDS.settingUp, input.copies?.since)
            : wraps
              ? inSeat(CREW_WRAPPING_UP)
              : null,
    presses,
    reply:
      run.reply === null
        ? null
        : {
            kind: "answer",
            ...run.reply,
            ...(run.reply.replyKey === undefined && run.questionAt !== undefined
              ? { questionAt: run.questionAt }
              : {}),
            placeholder:
              run.reply.choices.length === 0 ? CREW_PROCESS_WORDS.answerField : "Something else…",
          },
    menu: run.menu,
    unfolds: run.unfolds,
    word: starts ? CREW_TASK_WORDS.settingUp : rowWord(run, notice),
    over: ended,
    finished: over && run.phase === "ended",
    // Over with nothing left for the reader: the task's ended row, numbered where a Draft holds its
    // work.
    ended: run.row ? ended : null,
    draft: run.row && over ? run.draft : null,
  };
}

/**
 * What a task's card is called. Until a Draft holds its work, its own words (its Board task's
 * title, else its goal's first words). Once the card wears a Draft's number it is that change, and
 * named as every surface names it: by HQ's Work title on the change's own record (`workTitleOf`),
 * its own words standing only until that record is read.
 */
export function crewTaskTitle(input: {
  /** The task in its own words. */
  readonly own: string;
  /** The Draft whose number the card wears (`CrewOnCard.draft`); `null` for none. */
  readonly draft: number | null;
  /** That change's Work, as its own record says it; absent until it is read. */
  readonly work: WorkTitleRow | null | undefined;
}): string {
  const { own, draft, work } = input;
  if (draft === null || work == null || work.state === "unknown") return own;
  return workTitleOf(draft, work);
}

/** Whether the crew's line has anything to open: its pieces, or what its report says of them. */
export const crewHoldsPieces = (crew: CrewOnCard): boolean =>
  crew.pieces.length > 0 || crew.report !== null;

/** Where the head of a task's card opens the task's side panel (`crewCardSheet`). */
export type CrewCardSheet =
  /**
   * The card is the ended row of work a Draft holds: the Draft's own card, brought into view where
   * it stands (its sheet where no turn read holds it).
   */
  | { readonly kind: "draft"; readonly groupId: string; readonly number: number }
  /** The taken Board task whose chapter the card stands in: the task's sheet. */
  | { readonly kind: "task"; readonly groupId: string; readonly taskId: string }
  /** The Draft that holds its work: the change's sheet, as every change card's head opens. */
  | { readonly kind: "change"; readonly groupId: string; readonly number: number }
  /** The crew task's own sheet: the card expanded (`CrewChangeSheet`). */
  | { readonly kind: "crew" };

/**
 * Where a task's card's head opens: the ended row of work a Draft holds brings that Draft's card
 * into view; otherwise in a taken Board task's chapter its task's sheet, once a Draft holds the
 * work that change's sheet, else the crew task's own; a sheet of the Mate's application only while
 * that application is known.
 */
export function crewCardSheet(input: {
  /** The Mate's application; `null` while it is unread. */
  readonly appId: string | null;
  /** The taken Board task whose chapter the card stands in; `null` for none. */
  readonly chapterTask: string | null;
  /** The Draft that holds its work, by number (`CrewRunCard.draft`); `null` for none. */
  readonly draft: number | null;
  /** The card is that work's ended row (`CrewOnCard.draft`). */
  readonly row: boolean;
}): CrewCardSheet {
  const { appId, chapterTask, draft } = input;
  if (appId !== null && draft !== null && input.row)
    return { kind: "draft", groupId: appId, number: draft };
  if (appId !== null && chapterTask !== null)
    return { kind: "task", groupId: appId, taskId: chapterTask };
  if (appId !== null && draft !== null) return { kind: "change", groupId: appId, number: draft };
  return { kind: "crew" };
}
