/**
 * A piece of work's card in its Mate's conversation: what leads it, what it is called, its Draft's
 * number, and where no chapter head says them the line and the card's word. One derivation for
 * every card; the process block under the head is `processSteps`'.
 *
 * A conversation becomes a work only once its Mate changes code (`draftlessWorkCards`): talk makes no
 * card. A change HQ reports stands at the moment its facts say (`workMoment`), assembled once from
 * HQ's record (`changeWorkProcess`, `changeWork.ts`).
 */
import type { HqChange, HqChangeNext, HqChangePress } from "@t3tools/shared/hqChanges";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { HqWork, HqWorkAsk, HqWorkReach } from "@t3tools/shared/hqWork";

import type { PressContext } from "../applicationLadder.ts";
import { firstAcceptOf, offeredPressWords } from "./changeReviewOffers.ts";
import { chatDraftlessWork, type MateWorkLine } from "../mateWork.ts";
import type { StandingReader } from "../standingReader.ts";
import { taskWorkStep, taskWorkWord, type TaskAnswered, type TaskStatus } from "./taskWork.ts";
import { WORK_ASK_PRESSES, type WorkStep } from "./workStep.ts";

import {
  FAILED_WORD,
  NEEDS_YOU_WORD,
  PLACE_WORDS,
  PROCESS_STEP_WORDS,
  WORK_PHASE,
  WORK_PHASE_WORDS,
  type WorkState,
  type WorkStop,
  WORK_CARD_WORDS,
  workCellText,
  workPhaseLine,
  workWordWithoutTurn,
} from "../phaseWords.ts";
import { BUILD_PHASE_WORDS } from "../buildWords.ts";
import { standingRungTone, workLiveStop, type WorkRungTone } from "./workLadder.ts";
import {
  type ProcessAccept,
  type ProcessCheckPart,
  type ProcessPullRequest,
  type ProcessStage,
  type ProcessCrew,
  type ProcessMate,
  type ProcessNamedDraft,
  type ProcessPerson,
  type ProcessHold,
  type ProcessWho,
  type ProcessPress,
  type ProcessReader,
  type ProcessSaid,
  type PieceProcess,
  type ProcessWorkStep,
  type WorkProcess,
} from "./processSteps.ts";

export type { WorkStop } from "../phaseWords.ts";

/** Where the card stands: under a chat request, or in a taken task's chapter, whose head names it. */
export type WorkCardPlace = "chat" | "chapter";

export interface WorkCardInput {
  readonly place: WorkCardPlace;
  /** The request's words (a chat card) or the task's title (a chapter's card). */
  readonly title: string;
  /** The Draft's number, once its Mate opened one. */
  readonly draft?: number | undefined;
  readonly process: WorkProcess;
}

/**
 * A crew piece's card in its builder's own conversation: the piece by its title, its builder's
 * Work and the owner's Review (`PieceProcess`). It is one piece of a task, so it has no line.
 */
export interface PieceCardInput {
  readonly title: string;
  readonly process: PieceProcess;
}

/** Where the work stands, as its line and word say it. */
export interface WorkStanding {
  readonly stop: WorkStop;
  readonly stopName: string;
  readonly word: string;
  readonly tone: "busy" | "attention" | "ok" | "failed";
  /** Work runs at its stop: the stop breathes. */
  readonly pulse: boolean;
  /** Its step is the reader's. */
  readonly waits: boolean;
}

/**
 * A stop glyph's ink: its stop's own, or the failed ink where it failed. A step that is the
 * reader's keeps its stop's own ink; its words say it waits (`WorkStanding.waits`).
 */
export type WorkGlyphTone = "own" | "failed";

export type WorkCardLead =
  /** Before a Draft, the Mate that builds it leads its card, working while it builds. */
  | { readonly kind: "mate"; readonly mate: ProcessMate; readonly state: "working" | "idle" }
  /** A crew's card is headed by the crew: its lead's face and its name. */
  | { readonly kind: "crew"; readonly crew: ProcessCrew }
  /** Once a Draft exists, the work's stop glyph. */
  | {
      readonly kind: "glyph";
      readonly stop: WorkStop;
      readonly label: string;
      readonly tone: WorkGlyphTone;
    };

export interface WorkCardHead {
  readonly lead: WorkCardLead;
  readonly title: string;
  /** `#N` beside the title once a Draft exists. */
  readonly tag?: string | undefined;
  /**
   * The line and the card's word: a chat card's, and a chapter's once its Draft is numbered (its
   * head may stand a screen above it).
   */
  readonly line?: WorkStanding | undefined;
  /** Whom the head names: their steps drop their actor line (`processSteps`' `said`). */
  readonly said?: ProcessSaid | undefined;
  /**
   * The crew whose work it is, quiet after the title, where the title is not its name: on a Mate
   * of several crews, the same lead may lead each.
   */
  readonly crewName?: string | undefined;
}

/** A task taken into the Mate that waits its turn: its folded row's stop, title and word. */
export interface UpNextWork {
  readonly stop: WorkStop;
  readonly stopName: string;
  readonly title: string;
  readonly word: string;
}

/* ------------------------------------------------------------ standing */

function standing(
  stop: WorkStop,
  word: string,
  tone: WorkStanding["tone"],
  extra: { readonly pulse?: boolean; readonly waits?: boolean } = {},
): WorkStanding {
  return {
    stop,
    stopName: WORK_PHASE_WORDS[stop],
    word,
    tone,
    pulse: extra.pulse ?? false,
    waits: extra.waits ?? false,
  };
}

const owns = (person: ProcessPerson, reader: ProcessReader) => person.id === reader.person.id;

/**
 * Where the work stands for this reader. Once HQ stands it: the stop its Work state lights (the
 * one `WORK_PHASE` that `workLine` lights) and its Work step's word, ink and turn (`workStep`), a
 * merge this tab pressed running in place until HQ's step says so, a Draft its Mate is at again
 * (`changing`) In progress and busy, whatever turn HQ gives. Before HQ stands it, work its
 * Mate still builds or left short of a Draft stands In progress in the conversation's own words.
 */
export function cardStanding(process: WorkProcess, reader: ProcessReader): WorkStanding {
  const mine = owns(process.owner, reader);
  const yours = (word: string) =>
    mine
      ? standing(1, word, "attention", { waits: true })
      : standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true });
  switch (process.at) {
    case "planning":
      return (process.needs ?? []).length > 0
        ? yours(NEEDS_YOU_WORD)
        : standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true });
    case "plan":
      return yours(WORK_CARD_WORDS.planToAccept);
    case "building": {
      const asks =
        (process.needs ?? []).length > 0 ||
        (process.pieces ?? []).some((piece) => ["asks", "review", "failed"].includes(piece.state));
      return asks
        ? yours(NEEDS_YOU_WORD)
        : standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true });
    }
    case "opening":
      return process.finish === "person"
        ? yours(NEEDS_YOU_WORD)
        : standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true });
    // Its Mate at it again: In progress and busy, nobody's turn until it stops.
    case "draft":
      return process.changing === true && process.hold === undefined
        ? standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true })
        : stepStanding(process.step);
    case "checked":
      return process.merging === true
        ? stepStanding({
            state: process.step.state,
            word: workCellText("C11", { mate: process.mate.name }).word,
            tone: "busy",
            waits: false,
          })
        : stepStanding(process.step);
    default:
      return stepStanding(process.step);
  }
}

/**
 * A step HQ stands: its state's stop, its shortest words, and its ink from its tone and turn. The
 * work card's head says it, and every surface that stands one work as the card does reads it.
 */
export function stepStanding(step: ProcessWorkStep): WorkStanding {
  const stop = WORK_PHASE[step.state];
  const tone: WorkStanding["tone"] =
    step.tone === "failed"
      ? "failed"
      : step.waits
        ? "attention"
        : step.tone === "busy" || stop < 3
          ? "busy"
          : "ok";
  return standing(stop, workPhaseLine(step), tone, {
    pulse: step.tone === "busy",
    waits: step.waits,
  });
}

/**
 * A step's inks as its card stands it (`stepStanding`), for rows that draw a change beside its
 * card. A compact row's ink (a git row, a chip, a project card's change line): failed or the
 * reader's turn in amber, busy while work runs at its stop, ok once merged. A ladder row's rung
 * (`standingRungTone`). A step with no stop (ended, not read) has no standing: off, rung unknown.
 */
export function stepInks(step: WorkStep): {
  readonly ink: ServiceStatusToneId;
  readonly rung: WorkRungTone;
} {
  const { state } = step;
  if (state !== "making" && state !== "checked" && state !== "merged" && state !== "live")
    return { ink: "off", rung: "unknown" };
  const card = stepStanding({ ...step, state });
  const ink =
    card.tone === "failed" || card.waits
      ? "attention"
      : card.pulse
        ? "busy"
        : card.stop >= 3
          ? "ok"
          : "off";
  return { ink, rung: standingRungTone(card) };
}

/**
 * Where a task's chapter stands, as its head and the capsule pinning it say it: its stop (none
 * where it ended any other way), its word, its ink, whether work runs there and whether the step
 * is the reader's. A task with no change of its own says it in its record's quiet ink while its
 * brief waits behind another turn.
 */
export interface ChapterStanding {
  readonly stop: WorkStop | null;
  readonly word: string;
  readonly tone: WorkStanding["tone"] | "quiet";
  readonly pulse: boolean;
  readonly waits: boolean;
  /** Whether its line has a Live stop (`workLiveStop`). */
  readonly liveStop?: boolean | undefined;
}

/** A task's own record, where its chapter reads where it stands before a change of it is read. */
export interface ChapterRecord {
  /** Where its record says it stands; `null` until that is read. */
  readonly status: TaskStatus | null;
  /** HQ's Work state of the change linked to it, on its record. */
  readonly linkedStanding?: WorkState | undefined;
  /** Whether HQ says its work can reach Production, on its record; absent: not said. */
  readonly reach?: HqWorkReach | undefined;
  /** Its brief waits behind the turn under way on its Mate (`nextOnItsMate`). */
  readonly briefQueued?: true;
  /** Its Mate answered it without a change (`answeredByItsMate`). */
  readonly answered?: TaskAnswered | undefined;
}

/** A change's moment as a work card reads it, and whom for (`useChangeMoment`). */
export interface ChapterChange {
  readonly process: WorkProcess | null;
  readonly reader: ProcessReader;
}

const RESTING = { tone: "quiet", pulse: false } as const;
const STILL = { tone: "busy", pulse: false } as const;

/** The ink of a task's record at each Work state: at work while making, still in review, then landed. */
const RECORD_INK: Readonly<Record<WorkState, Pick<ChapterStanding, "tone" | "pulse">>> = {
  notStarted: RESTING,
  making: { tone: "busy", pulse: true },
  checked: STILL,
  merged: { tone: "ok", pulse: false },
  live: { tone: "ok", pulse: false },
  ended: RESTING,
};

/**
 * Where a task stands by its own record, while no change of it is read: its Work as the one stop
 * engine reads it (`taskWorkStep`), at the stop of its Work state and that stop's word. Its word
 * is its record's own where the record says more: answered without a change (Replied, waiting on
 * the reader where they may mark it done, as the pill and the Board stand it, else in its stop's
 * still ink), failed, or its brief waits its turn (Up next). Work that ended has no stop and says
 * how it ended.
 */
function recordStanding(task: ChapterRecord): ChapterStanding | null {
  const { status } = task;
  if (status === null) return null;
  const step = taskWorkStep(status, task.linkedStanding);
  const stop: WorkStop | null = WORK_PHASE[step.state];
  const at = (
    word: string,
    ink: Pick<ChapterStanding, "tone" | "pulse">,
    waits = false,
  ): ChapterStanding => ({ stop, word, ...ink, waits });
  if (task.answered !== undefined)
    return task.answered.yours
      ? at(WORK_CARD_WORDS.replied, { tone: "attention", pulse: false }, true)
      : at(WORK_CARD_WORDS.replied, STILL);
  if (status === "failed") return at(FAILED_WORD, { tone: "failed", pulse: false });
  if (stop === null)
    return at(taskWorkWord(step), status === "done" ? { tone: "ok", pulse: false } : RESTING);
  // A stop under way rests; work whose change is open for review stands still at its stop.
  if (status === "stopping") return at(WORK_PHASE_WORDS[stop], RESTING);
  if (status === "review") return at(WORK_PHASE_WORDS[stop], STILL);
  if (step.state === "making" && task.briefQueued === true)
    return at(WORK_CARD_WORDS.upNext, RESTING);
  return at(WORK_PHASE_WORDS[stop], RECORD_INK[step.state]);
}

/**
 * Where a task's chapter stands: the moment of the change HQ links to the task, as that change's
 * card says it (`cardStanding`), once the change is read; until then, what the task's own record
 * says (`recordStanding`). So the head and its capsule read Ready to accept over a card that waits
 * for Accept, never the Board lane's In progress. Its line has a Live stop where HQ says the task's
 * work can reach Production (`workLiveStop`): the change's own answer once it is read, else the
 * `reach` on the task's record, which HQ gives a task with no change too.
 */
export function chapterStanding(
  task: ChapterRecord,
  change?: ChapterChange,
): ChapterStanding | null {
  const record = recordStanding(task);
  const process = change?.process ?? null;
  if (
    change !== undefined &&
    process !== null &&
    (record === null || (record.stop !== null && record.tone !== "failed"))
  )
    return { ...cardStanding(process, change.reader), liveStop: process.liveStop === true };
  return record === null
    ? null
    : { ...record, liveStop: workLiveStop(record.stop === 4 ? "live" : undefined, task.reach) };
}

/** How the card runs what HQ asks of the reader; its label is the ask's press (`WORK_ASK_PRESSES`). */
const ASK_ACTS: Partial<Record<HqWorkAsk["kind"], ProcessPress["act"]>> = {
  fix: "ask-to-fix",
  retry: "ask-to-fix",
  accept: "accept-draft",
  "accept-merge": "accept-draft",
  merge: "merge",
};

/**
 * What stops an accepted change short of its merge, from HQ's record: its standing line's step
 * (`changeWorkStep`, the step the strip and Needs you read) where that is a failure, a merge
 * GitHub's lost connection holds (C13), a change brought over before the Preview existed
 * (C10-not-yet), or a turn of the reader's with a press its moment does not have, and HQ's Work ask as that turn's press. On C13 the press is the step's own Reconnect
 * GitHub, offered only to a reader HQ asks to reconnect. `who` is whose step it is: the reader
 * where HQ gives them the turn (`changeWorkPeople`). None where the moment says it all (a check
 * that runs, a merge to press).
 */
export function workHold(
  step: Pick<WorkStep, "cell" | "word" | "tone" | "waits" | "primary">,
  ask: HqWorkAsk | null | undefined,
  {
    mateName,
    who,
    reason,
    told,
  }: {
    readonly mateName: string;
    readonly who: ProcessWho;
    /** Why its check failed, where its build says. */
    readonly reason?: string | undefined;
    /** Its Mate took HQ's notice of the failure. */
    readonly told?: boolean | undefined;
  },
): ProcessHold | undefined {
  const word = workWordWithoutTurn(step.word);
  if (step.cell === "C13") {
    const reconnect = step.primary?.id === "reconnect" ? step.primary : undefined;
    return {
      word,
      failed: false,
      who,
      ...(reconnect === undefined
        ? {}
        : { press: { act: "reconnect-github", label: reconnect.label, look: "primary" } }),
    };
  }
  const act = ask == null || !step.waits ? undefined : ASK_ACTS[ask.kind];
  // Its rule stopping its automatic Accept (D7) is no failure: its Accepts stay the reader's.
  const failed = step.tone === "failed" && step.cell !== "D7";
  // Brought over before the Preview existed (C10-not-yet), it never ran there: nothing failed, yet
  // it holds the change short of its merge until an Accept puts it there.
  if (!failed && act !== "ask-to-fix" && step.cell !== "C10-not-yet") return undefined;
  return {
    word,
    failed,
    who,
    ...(failed && reason !== undefined ? { reason } : {}),
    ...(failed && told === true ? { told: true } : {}),
    ...(act === undefined || ask == null
      ? {}
      : { press: { act, label: WORK_ASK_PRESSES[ask.kind].label(mateName), look: "primary" } }),
  };
}

/** The roles HQ names in place of people, as a line names them. */
const ROLE_ACTORS = {
  mergers: "a merger",
  "structure-writers": "an Owner or Admin",
} as const;

const PEOPLE = new Intl.ListFormat("en", { type: "disjunction" });

/** Whom HQ names for a change's next move (`workNamed`). */
export interface WorkNamed {
  /**
   * Whose move it is: the reader where HQ names them among others, else its first person; its
   * Mate; a role.
   */
  readonly who: ProcessWho;
  /** How a line names them all: "you", "Rhea or Ivo", the Mate's name, "a merger". */
  readonly name: string;
  /** Whether the line's verb takes them as many ("you" included). */
  readonly plural: boolean;
}

/**
 * Whom HQ names for a change's next move, the one reading of its `next.who`: people by their user
 * ids, the change's Mate, or a role (any merger, an Owner or Admin). None where HQ names nobody.
 */
export function workNamed(
  next: HqChangeNext | null | undefined,
  reader: Pick<StandingReader, "mateName" | "userId" | "person" | "picture">,
): WorkNamed | undefined {
  const who = next?.who;
  if (who == null) return undefined;
  if (who === "mate") return { who: { kind: "mate" }, name: reader.mateName, plural: false };
  if (who === "mergers" || who === "structure-writers")
    return {
      who: { kind: "role", words: ROLE_ACTORS[who] },
      name: ROLE_ACTORS[who],
      plural: false,
    };
  const { userId } = reader;
  const id = userId !== undefined && who.includes(userId) ? userId : who[0];
  if (id === undefined) return undefined;
  const nameOf = (each: string) => reader.person(each) ?? "a teammate";
  const names = who.map((each) => (each === userId ? "you" : nameOf(each)));
  return {
    who: { kind: "person", person: { id, name: nameOf(id), picture: reader.picture?.(id) } },
    name: PEOPLE.format(names),
    plural: names.length > 1 || names[0] === "you",
  };
}

/** Who a change's surfaces name, read once from HQ's facts (`changeWorkPeople`). */
export interface ChangeWorkPeople {
  readonly reader: ProcessPerson;
  /** Who accepts its Draft: always a person. */
  readonly owner: ProcessPerson;
  /** Who merges it once checked. */
  readonly merger: ProcessWho;
  /** Whose move it is now: a hold's step (`workHold`'s `who`) and the Board row's lead. */
  readonly holder: ProcessWho;
}

/** A person by HQ's user id, named by the reader's directory; one it no longer knows reads "Someone", never the raw id. */
function namedPerson(
  id: string,
  names: {
    readonly person?: ((userId: string) => string | undefined) | undefined;
    readonly picture?: ((userId: string) => string | null | undefined) | undefined;
  },
): ProcessPerson {
  return {
    id,
    name: names.person?.(id) ?? PROCESS_STEP_WORDS.someone,
    picture: names.picture?.(id),
  };
}

/**
 * Who a change's card, its sheet, its standing line and its Board row name, from HQ's facts and
 * what HQ offers the reader. Its move is the reader's where HQ offers them the step (Accept,
 * Merge) or waits on them; else whom HQ names next (`workNamed`); else its Mate's, whose work it
 * is, never its author's where HQ did not name them. The author owns the change. With no author,
 * the Accept offer or person HQ names supplies the owner. Its merger and the reader's offer can
 * differ from its owner.
 */
export function changeWorkPeople(
  change: {
    readonly next?: HqChangeNext | null | undefined;
    readonly authorUserId?: string | null | undefined;
  },
  offers: { readonly accept: boolean; readonly merge: boolean; readonly waits: boolean },
  reader: Pick<StandingReader, "mateName" | "userId" | "person" | "picture">,
): ChangeWorkPeople {
  const personOf = (id: string) => namedPerson(id, reader);
  const you: ProcessPerson =
    reader.userId === undefined
      ? { id: "", name: PROCESS_STEP_WORDS.you }
      : {
          id: reader.userId,
          name: reader.person(reader.userId) ?? PROCESS_STEP_WORDS.you,
          picture: reader.picture?.(reader.userId),
        };
  const named = workNamed(change.next, reader);
  const author =
    typeof change.authorUserId === "string" ? personOf(change.authorUserId) : undefined;
  const owner = author ?? (offers.accept || named?.who.kind !== "person" ? you : named.who.person);
  // Only HQ names the merger: the reader where it offers them Merge, whom it names next to merge,
  // else the role. A merge candidate or the author would be a person HQ never asked.
  const mergeNamed = change.next?.move === "merge" ? named : undefined;
  const merger: ProcessWho = offers.merge
    ? { kind: "person", person: you }
    : (mergeNamed?.who ?? { kind: "role", words: ROLE_ACTORS.mergers });
  const holder: ProcessWho = offers.waits
    ? { kind: "person", person: you }
    : (named?.who ?? { kind: "mate" });
  return { reader: you, owner, merger, holder };
}

/* ------------------------------------------------------------ the head */

function glyphOf(at: WorkStanding): WorkCardLead {
  return {
    kind: "glyph",
    stop: at.stop,
    label: at.stopName,
    tone: at.tone === "failed" ? "failed" : "own",
  };
}

/** The crew a work's card names after its title, where it has a named one. */
export const crewNameOf = (process: WorkProcess): string | undefined =>
  process.crew === undefined || process.crew.name === "" ? undefined : process.crew.name;

/** The head of a work's card: who leads it, its title, its number, its line with its word. */
export function workCardHead(card: WorkCardInput, reader: ProcessReader): WorkCardHead {
  const at = cardStanding(card.process, reader);
  const chat = card.place === "chat";
  // A numbered card says where it stands wherever it is: a chapter's head may be a screen above.
  const line = chat || card.draft !== undefined ? at : undefined;
  const { crew, mate } = card.process;
  const crewName = crewNameOf(card.process);
  const said = workSaid(card.process, card.draft !== undefined);
  if (card.draft !== undefined)
    return {
      lead: glyphOf(at),
      title: card.title,
      tag: WORK_CARD_WORDS.number(card.draft),
      line,
      ...(crewName === undefined ? {} : { crewName }),
      ...(said === undefined ? {} : { said }),
    };
  if (crew !== undefined)
    return {
      lead: { kind: "crew", crew },
      title: chat ? card.title : crew.name,
      line,
      said,
      crewName: chat ? crewName : undefined,
    };
  const building =
    card.process.at === "planning" ||
    card.process.at === "building" ||
    card.process.at === "opening";
  // A builder's own piece is led by its builder, whose face its conversation already wears.
  const leader = card.process.part?.builder ?? mate;
  return {
    lead: { kind: "mate", mate: leader, state: building ? "working" : "idle" },
    title: chat ? card.title : leader.name,
    line,
    said,
  };
}

/**
 * Who a work's card names in its head, so its steps drop their line of it: the crew whose work it
 * is, where the head names one; before a Draft, the Mate that leads the card (a builder's own
 * piece: its builder). The work's sheet draws the same steps under its own head, so it reads it too.
 */
export function workSaid(process: WorkProcess, draft: boolean): ProcessSaid | undefined {
  const { crew } = process;
  if (draft) return crew === undefined || crew.name === "" ? undefined : { kind: "crew" };
  if (crew !== undefined) return { kind: "crew" };
  return { kind: "mate", id: (process.part?.builder ?? process.mate).id };
}

/** The head of a piece's card: its builder, working while it builds, and the piece's title. */
export function pieceCardHead(card: PieceCardInput): WorkCardHead {
  const { builder, at } = card.process;
  return {
    lead: { kind: "mate", mate: builder, state: at === "building" ? "working" : "idle" },
    title: card.title,
    said: { kind: "mate", id: builder.id },
  };
}

/* ------------------------------------------------------------ up next */

/** A task taken into the Mate that waits its turn behind the work under way: a folded Up next row. */
export function upNextWork(title: string): UpNextWork {
  return { stop: 1, stopName: WORK_PHASE_WORDS[1], title, word: WORK_CARD_WORDS.upNext };
}

/* ------------------------------------------------------------ from the facts */

/** Whose work it is and who builds it: every moment's frame. */
export interface WorkFrame {
  readonly mate: ProcessMate;
  /** Who accepts its Draft. */
  readonly owner: ProcessPerson;
  readonly crew?: ProcessCrew | undefined;
}

/**
 * What HQ's record of a change says that its moment reads once, here: who accepted it and when,
 * whether its Preview check runs, whether a merge is under way, where Stage and the release that
 * carries it stand with it.
 */
export interface WorkChangeRecord {
  /** HQ's Work row of the change. */
  readonly work?:
    | {
        readonly busy?: ReadonlyArray<string> | undefined;
        readonly failed?: ReadonlyArray<string> | undefined;
        readonly stands?:
          | { readonly stage: boolean; readonly release: string | null }
          | null
          | undefined;
      }
    | null
    | undefined;
  readonly acceptedVersion?:
    | {
        readonly acceptedBy?: string | undefined;
        readonly byRule?: boolean | undefined;
        readonly acceptedAt: string;
      }
    | undefined;
  readonly previewBuild?: HqChange["previewBuild"];
  readonly standing?:
    | {
        readonly draft?: { readonly kind: string } | null | undefined;
        readonly change?: { readonly kind: string } | null | undefined;
      }
    | null
    | undefined;
}

/** The application's next release, which carries a merged change, and how far its run is. */
export interface WorkNextRelease {
  readonly release?: Pick<HqWork["release"], "tag" | "inFlight"> | undefined;
  readonly meter?: { readonly done: number; readonly total: number } | null | undefined;
}

/** A change as HQ reports it, in the facts its card draws. */
export interface WorkChangeFacts {
  readonly number: number;
  /**
   * HQ's Work step of it (`changeWorkStep`): where HQ stands its work, in its cell's words. A state
   * absent or unknown until HQ's verdict is read stands nowhere.
   */
  readonly step: Omit<ProcessWorkStep, "state"> & { readonly state: WorkStep["state"] };
  /** Whether HQ says its work can reach Production (`reach`): its line's Live stop. */
  readonly reach?: HqWorkReach | undefined;
  /** How long its Mate built it, where the conversation knows. */
  readonly builtMs?: number | undefined;
  /** HQ's record: its Accept, Preview check, merge, Stage and release are read from it. */
  readonly record?: WorkChangeRecord | undefined;
  /** Names a person HQ records by their user id. */
  readonly person?: ((userId: string) => string | undefined) | undefined;
  /** The platform's picture of a person `person` names. */
  readonly picture?: ((userId: string) => string | null | undefined) | undefined;
  /** The pull request it is mirrored to on GitHub, once its Accept opened one. */
  readonly pullRequest?: ProcessPullRequest | undefined;
  /** Its Preview check, part by part. */
  readonly check: ReadonlyArray<ProcessCheckPart>;
  /** Who merges it once checked. */
  readonly merger: ProcessWho;
  /** What HQ's Merge does here, where its delivery says more than the plain words (Stage follows). */
  readonly mergeSays?: string | undefined;
  readonly mergedAt?: string | null | undefined;
  /** It merged through GitHub, as HQ's merge record says (`via`). */
  readonly mergedOnGithub?: boolean | undefined;
  /** The application's next release, which may carry it once merged. */
  readonly nextRelease?: WorkNextRelease | undefined;
  readonly live?: { readonly tag: string; readonly at?: string | undefined } | undefined;
  /** What stops it short of its merge, as HQ says it (`workHold`). */
  readonly hold?: ProcessHold | undefined;
  /** This tab pressed its Merge; HQ's own merging standing is read from the record. */
  readonly merging?: boolean | undefined;
  /** The Accepts HQ offers the reader on its Draft (`draftAccepts`), where its host read them. */
  readonly accepts?: ReadonlyArray<ProcessAccept> | undefined;
  /** The Draft that holds it (HQ's `heldBy`): its work was combined into that one. */
  readonly heldBy?: number | undefined;
  /** The offer to open its site during Accept, once it serves at an address. */
  readonly site?: Extract<WorkProcess, { at: "draft" }>["site"];
  /** HQ offers the reader Drop on it (`may`). */
  readonly mayDrop?: boolean | undefined;
  /** HQ offers the reader Let it try again on it. */
  readonly mayTryAgain?: boolean | undefined;
  /** Its Mate is pushing to its Draft now, as HQ's step says (D1, D10). */
  readonly changing?: boolean | undefined;
  /** The Drafts HQ combined into it. */
  readonly includes?: ReadonlyArray<ProcessNamedDraft> | undefined;
  /** The unmerged Draft it is built on, which must merge first. */
  readonly waitsOn?: ProcessNamedDraft | undefined;
}

/**
 * The moment a change stands at: a Draft until accepted, its check while it runs, checked until
 * merged (Merge running in place while its merge is under way), then merged and live, In main
 * taking its time once the change says it. `null` for a change that ended or never started: it
 * has no steps.
 */
export function workMoment(frame: WorkFrame, change: WorkChangeFacts): WorkProcess | null {
  const { state } = change.step;
  const work = {
    process: "work",
    ...frame,
    liveStop: workLiveStop(state, change.reach),
  } as const;
  const record = change.record ?? {};
  const accepted = acceptedOf(record, change);
  const reaccepted = changedSinceAccept(record, change);
  const checkRuns = previewRuns(record);
  const merging = change.merging === true || record.standing?.change?.kind === "merging";
  const stage = workStage(record.work);
  const release = carryingRelease(record.work, change.nextRelease);
  const checking = change.check.some((part) => part.state !== "done");
  switch (state) {
    // A work HQ has not stood anywhere draws no stop and no step.
    case undefined:
    case "unknown":
    case "notStarted":
    case "ended":
      return null;
  }
  const step: ProcessWorkStep = { ...change.step, state };
  switch (state) {
    case "making":
      // Accepted, it stands at its check: running, or stopped where HQ holds it.
      return accepted !== undefined && (checking || change.hold !== undefined)
        ? {
            ...work,
            step,
            at: "checking",
            accepted,
            check: change.check,
            ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
            ...(change.hold === undefined ? {} : { hold: change.hold }),
            ...(change.hold?.failed === true && change.changing === true ? { changing: true } : {}),
          }
        : {
            ...work,
            step,
            at: "draft",
            tookMs: change.builtMs,
            draft: change.number,
            ...(change.accepts === undefined ? {} : { accepts: change.accepts }),
            ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }),
            ...(change.site === undefined ? {} : { site: change.site }),
            ...(change.mayDrop === true ? { mayDrop: true } : {}),
            ...(change.mayTryAgain === true ? { mayTryAgain: true } : {}),
            ...(change.changing === true ? { changing: true } : {}),
            ...(reaccepted === undefined ? {} : { changedSinceAccept: reaccepted }),
            ...(change.includes === undefined || change.includes.length === 0
              ? {}
              : { includes: change.includes }),
            ...(change.hold?.failed === true ? { hold: change.hold } : {}),
          };
    case "checked":
      // HQ calls a work checked from its Accept on: while its Preview check runs it stands at
      // the check, its Merge still ahead, never at a Merge that waits on someone.
      if (checkRuns && change.hold === undefined && !merging)
        return {
          ...work,
          step,
          at: "checking",
          // Checked with no accept HQ recorded: done, by nobody named, at no time.
          accepted: accepted ?? {},
          check: change.check,
          ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
        };
      return {
        ...work,
        step,
        at: "checked",
        accepted: accepted ?? {},
        ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
        checkParts: change.check.length,
        ...(record.standing?.change?.kind === "rebuild-failed" ? { checkNotPassed: true } : {}),
        merger: change.merger,
        mergeSays: change.mergeSays,
        // A merge under way is what holds it now; a hold returns if the merge does not go through.
        ...(merging ? { merging: true } : change.hold === undefined ? {} : { hold: change.hold }),
        ...(!merging && change.hold?.failed === true && change.changing === true
          ? { changing: true }
          : {}),
        ...(change.waitsOn === undefined ? {} : { waitsOn: change.waitsOn }),
      };
    case "merged":
      return {
        ...work,
        step,
        at: "merged",
        ...(change.mergedAt == null ? {} : { inMainAt: change.mergedAt }),
        ...(change.mergedOnGithub === true ? { onGithub: true } : {}),
        ...(stage === undefined ? {} : { stage }),
        ...(release === undefined ? {} : { release }),
      };
    case "live":
      return change.live === undefined
        ? null
        : {
            ...work,
            step,
            at: "live",
            ...(change.mergedAt == null ? {} : { inMainAt: change.mergedAt }),
            ...(change.mergedOnGithub === true ? { onGithub: true } : {}),
            ...(stage === undefined ? {} : { stage }),
            live: change.live,
          };
  }
}

/** A checked change whose Merge was just pressed: Merge runs in place until HQ's record moves. */
export function mergePressed(process: WorkProcess, press: string | undefined): WorkProcess {
  return press === "merge" && process.at === "checked" ? { ...process, merging: true } : process;
}

/**
 * The Accepts HQ offers the reader on a Draft, among the presses it offers them, in HQ's order and
 * in the words every surface gives them (`offeredPressWords`): the one reading of the offers for a
 * work's card and its sheet.
 */
export function draftAccepts(
  presses: ReadonlyArray<HqChangePress>,
  context: PressContext,
): ReadonlyArray<ProcessAccept> {
  const first = firstAcceptOf(presses);
  return presses.flatMap((press): ReadonlyArray<ProcessAccept> =>
    press === "accept" || press === "accept-merge"
      ? [
          {
            act: press === "accept" ? "accept-draft" : "accept-merge",
            ...offeredPressWords(press, first, context),
          },
        ]
      : [],
  );
}

/**
 * Where Stage stands with a merged change, from HQ's work row: building while its build runs, failed
 * where it failed, done where Stage runs it; none without that evidence (an application with no Stage).
 */
function workStage(work: WorkChangeRecord["work"]): ProcessStage | undefined {
  if (work?.busy?.includes("stage") === true) return "running";
  if (work?.failed?.includes("stage") === true) return "failed";
  return work?.stands?.stage === true ? "done" : undefined;
}

/**
 * The release a merged change goes out in: the application's next release, where HQ says it carries
 * the change — running once it is in flight, failed where the change's release failed.
 */
function carryingRelease(
  work: WorkChangeRecord["work"],
  { release, meter }: WorkNextRelease = {},
): Extract<WorkProcess, { at: "merged" }>["release"] {
  const tag = release?.inFlight ?? release?.tag;
  if (tag == null || work?.stands?.release !== "carried") return undefined;
  if (work.failed?.includes("release") === true) return { tag, state: "failed" };
  if (release?.inFlight == null) return { tag, state: "ready" };
  return meter == null ? { tag, state: "running" } : { tag, state: "running", ...meter };
}

/**
 * Who accepted a change and when: its accepted version's (no one drawn for a rule's accept or one
 * HQ names nobody for), or, while its Accept's check runs and HQ holds no accepted version yet, the
 * start of that check's build, by nobody named: HQ does not say who pressed Accept until then.
 * Nobody once HQ says new work stands since that Accept: the Draft waits for its Accept again.
 */
function acceptedOf(
  change: WorkChangeRecord,
  names: Pick<WorkChangeFacts, "person" | "picture">,
): { readonly by?: ProcessPerson | undefined; readonly at: string } | undefined {
  if (change.standing?.change?.kind === "newer-work") return undefined;
  const version = change.acceptedVersion;
  if (version !== undefined)
    return version.acceptedBy === undefined || version.byRule === true
      ? { at: version.acceptedAt }
      : {
          by: namedPerson(version.acceptedBy, names),
          at: version.acceptedAt,
        };
  const build = change.previewBuild;
  return change.standing?.draft?.kind === "accepting" && build?.origin === "accept"
    ? { at: build.at }
    : undefined;
}

/**
 * Whom an earlier Accept is put on, where HQ says new work stands since it (`newer-work`): the
 * Draft waits for its Accept again. No one named for a rule's accept.
 */
function changedSinceAccept(
  change: WorkChangeRecord,
  names: Pick<WorkChangeFacts, "person" | "picture">,
): { readonly by?: ProcessPerson | undefined } | undefined {
  if (change.standing?.change?.kind !== "newer-work") return undefined;
  const version = change.acceptedVersion;
  return version?.acceptedBy === undefined || version.byRule === true
    ? {}
    : { by: namedPerson(version.acceptedBy, names) };
}

/** The pull request a change's Accept opened on GitHub, as its row draws it; none once GitHub closed it. */
export function openedPullRequest(
  pullRequest: Pick<NonNullable<HqChange["pullRequest"]>, "number" | "state"> | undefined,
): ProcessPullRequest | undefined {
  return pullRequest === undefined || pullRequest.state === "closed"
    ? undefined
    : { number: pullRequest.number };
}

/**
 * Whether its Preview check is under way: HQ stands its Draft at accepting (from the Accept's own
 * answer on, before any build exists), or its build is queued or building.
 */
function previewRuns(change: WorkChangeRecord): boolean {
  const state = change.previewBuild?.state;
  return change.standing?.draft?.kind === "accepting" || state === "queued" || state === "building";
}

/** Its Preview check part by part: each part's last step, done once its health check passed. */
export function previewCheck(build: HqChange["previewBuild"]): ReadonlyArray<ProcessCheckPart> {
  if (build === undefined) return [{ name: PLACE_WORDS.preview, state: "queued" }];
  const parts = new Map<string, ProcessCheckPart["state"]>();
  for (const step of build.steps ?? []) {
    if (parts.get(step.part) === "failed") continue;
    parts.set(
      step.part,
      step.state === "failed"
        ? "failed"
        : step.state === "passed" && (step.phase === "health" || build.state === "passed")
          ? "done"
          : "running",
    );
  }
  if (parts.size > 0) return [...parts].map(([name, state]) => ({ name, state }));
  const state =
    build.state === "passed"
      ? "done"
      : build.state === "queued"
        ? "queued"
        : build.state === "building"
          ? "running"
          : "failed";
  return [{ name: PLACE_WORDS.preview, state }];
}

/** One phase of a Draft's check, a failed one with why. */
type CheckStep = ProcessCheckPart & { readonly reason?: string | undefined };

/** A build's phases in the order Zerops runs them. */
const CHECK_PHASES = ["build", "deploy", "health"] as const;

/**
 * A Draft's check step by step, as its sheet's Checks fold lists it: each phase the build reported,
 * in the order Zerops runs them, in the worst state any part reached it (failed, then running, then
 * done), a failed one carrying the part's reason; a build that waits with nothing reported yet is
 * one queued Build. HQ reports no phase's time, so none carries one.
 */
export function previewCheckSteps(build: HqChange["previewBuild"]): ReadonlyArray<CheckStep> {
  if (build === undefined) return [];
  const steps = build.steps ?? [];
  if (steps.length === 0)
    return build.state === "queued" || build.state === "building"
      ? [{ name: BUILD_PHASE_WORDS.build, state: "queued" }]
      : [];
  return CHECK_PHASES.flatMap((phase): ReadonlyArray<CheckStep> => {
    const reached = steps.filter((step) => step.phase === phase);
    if (reached.length === 0) return [];
    const name = BUILD_PHASE_WORDS[phase];
    if (reached.some((step) => step.state === "failed")) {
      const reason = build.parts?.find(
        (part) => part.outcome === "failed" && part.phase === phase,
      )?.reason;
      return [{ name, state: "failed", ...(reason === undefined ? {} : { reason }) }];
    }
    return [{ name, state: reached.some((step) => step.state === "started") ? "running" : "done" }];
  });
}

/** A conversation's work with no Draft yet, as its turns stand. */
export interface DraftlessFacts extends WorkFrame {
  /** HQ's lines of the Mate's work (`HqMateWork["lines"]`). */
  readonly lines: ReadonlyArray<MateWorkLine> | undefined;
  readonly conversationId: string;
  /** Under a chat request, or in the chapter of the taken task it is the work of. */
  readonly place: WorkCardPlace;
  /** The request heading the turn the card stands at, or its chapter's task: its title. */
  readonly title: string;
  /** The Mate's turn runs. */
  readonly running: boolean;
  readonly workedMs?: number | undefined;
}

/**
 * What a conversation's work with no Draft yet draws, once its Mate changed code in a copy its chat
 * holds (`chatDraftlessWork`): talk, plans and audits draw nothing (d_68e34f45). While the Mate's
 * turn runs, an In progress card per copy; once it stops, one quiet line counting what the copies
 * hold. Opening a Draft is the Mate's own step (d_2f7b046f), so neither is ever the person's step.
 */
export type DraftlessWork =
  | {
      readonly kind: "working";
      readonly cards: ReadonlyArray<{ readonly line: MateWorkLine; readonly card: WorkCardInput }>;
    }
  | { readonly kind: "left"; readonly files: number; readonly commits: number };

/**
 * A conversation's work with no Draft yet (`DraftlessWork`), or null where it holds none. In a
 * taken task's chapter its card is that chapter's, which the chapter's heading names: its own head
 * says only who works on it.
 */
export function draftlessWorkCards(facts: DraftlessFacts): DraftlessWork | null {
  const lines = chatDraftlessWork(facts.lines, facts.conversationId);
  if (lines.length === 0) return null;
  if (!facts.running)
    return {
      kind: "left",
      files: lines.reduce((sum, line) => sum + line.unsaved, 0),
      commits: lines.reduce((sum, line) => sum + line.unpushed, 0),
    };
  const { mate, owner, crew, title, workedMs } = facts;
  return {
    kind: "working",
    cards: lines.map((line) => ({
      line,
      card: {
        place: facts.place,
        title,
        process: { process: "work", mate, owner, crew, at: "building", tookMs: workedMs },
      },
    })),
  };
}
