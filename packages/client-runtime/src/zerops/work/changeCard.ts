/**
 * A change's card under its Mate's answer in the chat: where it stands on its path (In progress ·
 * In review · Merged · Live), the line under the path and the same words short for its folded row,
 * the Draft it includes or waits on, its Mate's main's preview where it did not build, the
 * reader's presses with how far each moves it and what each does (its tooltip), its check while it
 * runs, and each stop's phase as its tooltip says it. It offers no release: a release belongs to
 * the project and carries every merged change. Where a press says it all (ready, checked) the card
 * has no line; a failure's cause stands first. One derivation over the moment `changeWorkProcess`
 * stood and the stop `cardStanding` gave it; the card draws this answer and decides nothing.
 */
import { DateTime } from "effect";
import { changePressWords } from "../applicationLadder.ts";
import { reasonLead } from "../changeNotices.ts";
import type { ChangeCardLinks } from "../changeSites.ts";
import {
  MAIN_PREVIEW_WORDS,
  mergedMainWords,
  type MainPreviewFailure,
  type MergedMainStanding,
} from "../mainPreview.ts";
import {
  BUILDING_AGAIN_WORD,
  CHECK_NOT_PASSED_WORD,
  CHECKING_WORD,
  LINK_WORDS,
  PLACE_STATE_WORDS,
  PLACE_WORDS,
  PROCESS_PRESS_WORDS,
  setupMergedWhere,
  STOP_WORDS,
  STOPPED_WORD,
  type AppProduction,
  type SetupMerged,
  type WorkStop,
} from "../phaseWords.ts";
import { releaserLine, type MergedGateState } from "./mergedGate.ts";
import {
  draftAcceptor,
  holdPresses,
  processSteps,
  whoIsReader,
  type ProcessAct,
  type ProcessHold,
  type ProcessMate,
  type ProcessNamedDraft,
  type ProcessPart,
  type ProcessPerson,
  type ProcessReader,
  type WorkProcess,
} from "./processSteps.ts";
import { cardStanding, type WorkStanding } from "./workCard.ts";

/** A stop on the card's path, from 0: In progress, In review, Merged, Live. */
export type PathStop = 0 | 1 | 2 | 3;

/** A press of the card, and the stop it moves the card to with what that means. */
export interface ChangeCardPress {
  readonly act: ProcessAct;
  readonly label: string;
  /** Quiet: a press that moves the card nowhere, after those that do. */
  readonly look: "primary" | "secondary" | "quiet";
  /** The last stop the press moves the card through: hovered, the path tints up to it. */
  readonly toward?: PathStop | undefined;
  /** What the press does: its tooltip. */
  readonly tip?: string | undefined;
}

/**
 * What a state says, in a line's own inks: what went wrong first in the failed ink, then what
 * happened or who is on it, muted; while its Mate works on it, the Mate's face leads that.
 */
export interface ChangeCardWords {
  readonly cause?: string | undefined;
  /** What stands in its way, after a cross, before who is on it: it clashes with main. */
  readonly flag?: string | undefined;
  readonly said?: string | undefined;
  /** Its Mate works on it now: its face, working, leads `said`. */
  readonly working?: true | undefined;
  /** Its Mate was told and has yet to start: its face, at rest, leads `said`. */
  readonly told?: true | undefined;
  /** Its build runs: a spinner leads `said`. */
  readonly building?: true | undefined;
  /** Who works on it, where it is not its Mate: a builder at its own piece. */
  readonly face?: ProcessMate | undefined;
  /** The colleague whose step it is now (`waitsFor`): their face leads `said`. */
  readonly person?: ProcessPerson | undefined;
  /** The version it runs in, after `said`, once live. */
  readonly version?: { readonly tag: string } | undefined;
  /** What comes next, after `said`, where nothing of it can be opened yet: its Draft. */
  readonly next?: string | undefined;
}

/** A Draft this one includes, or the unmerged one it is built on: a note under its line. */
export interface ChangeCardRelation {
  readonly kind: "includes" | "built-on";
  readonly drafts: ReadonlyArray<ProcessNamedDraft>;
}

/**
 * Main's preview of a part did not build, while the change is checked and tried against it: one
 * quiet line, with the press that asks its Mate to fix it where the Mate is the reader's.
 */
export interface ChangeCardMainFailed {
  readonly words: string;
  /** The label of the press that asks its Mate to fix it; none where the Mate is not the reader's. */
  readonly ask?: string | undefined;
}

/** A check that runs in the card, part by part. */
export interface ChangeCardRun {
  readonly label: string;
  readonly steps: ReadonlyArray<string>;
  readonly at: number;
  /** When it began, where HQ says: its clock runs from there. */
  readonly startedAt?: string | undefined;
  /** How long its application's check usually takes (`previewCheckUsualMs`): the bar's pace. */
  readonly usualMs?: number | undefined;
  /** A meter only where a usual time paces it: a first build shows its clock alone. */
  readonly meter: boolean;
}

/** A stop's tooltip: what the phase is, where the work is, what happens and what it means. */
/** Where a stop stands against the work: passed, the one it stands at, or ahead, not reached. */
export type PhaseStanding = "passed" | "here" | "ahead";

/** Where `stop` stands against `at`, the stop the work stands at (-1: before anyone has it). */
export function phaseStanding(stop: PathStop, at: PathStop | -1): PhaseStanding {
  return stop < at ? "passed" : stop === at ? "here" : "ahead";
}

export interface PhaseTip {
  readonly stop: PathStop;
  readonly name: string;
  /** Where it stands against the work: its mark and its words say the same (`phaseStanding`). */
  readonly standing: PhaseStanding;
  /** What the stop is for the work, in the tense its standing gives: done, now, or still to come. */
  readonly head: string;
  /** The places the work passes, the one it stands in at this stop. */
  readonly places: ReadonlyArray<string>;
  readonly place: number;
  readonly happens: string;
  readonly means: string;
  /** Which press brings the work here, or where it stands against this stop. */
  readonly foot: string;
}

export interface ChangeCardModel {
  readonly at: PathStop;
  readonly tone: WorkStanding["tone"];
  /** Work runs at its stop: the stop breathes. */
  readonly pulse: boolean;
  /** The line under the path; none where a press or its run says it. */
  readonly line?: ChangeCardWords | undefined;
  /** The same, short, beside the title on its folded row; none where the press says it. */
  readonly word?: ChangeCardWords | undefined;
  readonly relation?: ChangeCardRelation | undefined;
  /** Its Mate's main's preview did not build: a line under its own (`mainFailedLine`). */
  readonly mainFailed?: ChangeCardMainFailed | undefined;
  /**
   * Where it runs, as tiles (`changeCardLinks`), each to open beside the chat or in a new tab: every
   * linked part of the copy that runs its code now, its build while it builds, the part that did
   * not build; none once merged.
   */
  readonly links?: Exclude<ChangeCardLinks, { readonly kind: "none" }> | undefined;
  /**
   * Its tiles are still being read (its Mate's runs come once the card is drawn) where an open
   * change has them: the card keeps their row's room, so they never open under the reader.
   */
  readonly tilesReading?: true | undefined;
  /**
   * The builder whose own piece it carries, named after the title; a crew's work draws the crew on
   * its own line instead (`CrewOnCard`).
   */
  readonly builderName?: string | undefined;
  readonly presses: ReadonlyArray<ChangeCardPress>;
  /** The press its line's words call for, drawn inline after them: Update where they say held. */
  readonly linePress?: ChangeCardPress | undefined;
  /**
   * The stop's press in its seat while none of `presses` stands there: Accept or Merge, dimmed
   * while it waits (its words say for what), or Merge running in place (`pending`). The bottom row
   * keeps its press in one place from the handover to the merge.
   */
  readonly seat?: { readonly label: string; readonly pending: boolean } | undefined;
  /** The folded row's one press, where the step is the reader's: the card's first, filled. */
  readonly rowPress?: ChangeCardPress | undefined;
  /** Its check, while it runs in the card. */
  readonly run?: ChangeCardRun | undefined;
  readonly tips: ReadonlyArray<PhaseTip>;
  /**
   * Its Mate is at it again (`changing`): nobody's turn, so HQ's ask of the reader marks no stop
   * until it stops.
   */
  readonly mateAtIt: boolean;
}

/** What the card's phase tips say of its application. */
export interface ChangeCardFacts {
  /** Its Draft's number; none before its Mate saves it. */
  readonly number: number | undefined;
  /** The application's name. */
  readonly app: string;
  /** The application has a Production; unknown before its Draft. */
  readonly production: boolean | undefined;
  /**
   * The application's Production as its environments say it (`appProductionOf`), which says where a
   * merged setup change goes; unknown until they are told.
   */
  readonly appProduction?: AppProduction | undefined;
  /** How long the application's Preview check usually takes (`previewCheckUsualMs`); none unmeasured. */
  readonly checkUsualMs?: number | undefined;
  /** Its Mate's main's previews that did not build (`mainPreviewFailed`); none while all built. */
  readonly mainFailed?: MainPreviewFailure | undefined;
  /** One of its Mate's main's previews builds now, by its run's state (`mainPreviewBuilding`). */
  readonly mainBuilding?: true | undefined;
  /** Merged: where it stands on its Mate's main preview (`mergedMainOf`); none while unread. */
  readonly mainMerge?: MergedMainStanding | undefined;
  /** HQ offers the reader the Update of its Mate's main preview (`mateMainPreviewOf`). */
  readonly mainMayUpdate?: true | undefined;
  /** Where its card says it runs (`changeCardLinksOf`); none before its record and runs are read. */
  readonly links?: ChangeCardLinks | undefined;
  /**
   * The application's Merged gate for the reader (`mergedGateOf`, HQ's release offer): a merged
   * change offers its release only where it lets the reader release; none while unread.
   */
  readonly releaseGate?: MergedGateState | undefined;
}

const numbersOf = (drafts: ReadonlyArray<ProcessNamedDraft>): string =>
  drafts.map(({ number }) => `#${String(number)}`).join(", ");

export const CHANGE_CARD_WORDS = {
  openBeside: "Opens beside the chat",
  more: "More",
  stop: "Stop",
  happens: "What happens",
  means: "What it means",
  minimise: "Minimise",
  expand: "Expand",
  copyLink: "Copy link",
  /** The ··· item that opens Drop's confirmation, in Drop's own word. */
  drop: "Drop it…",
  merge: "Merge",
  /** Its Merge's working word, in its seat while its merge is under way (§9). */
  merging: "Merging…",
  /** What the number's seat says to a screen reader while no Draft numbers the work. */
  noDraft: "No Draft yet",
  /** Under the panel's running check; the chat card's compact check says none. */
  leaveRuns: "It goes on if you leave.",
  checkingLabel: CHECKING_WORD,
  /**
   * The check as the person names what it builds: the Preview, never one part's service; parts
   * by name, counted, only where there are several to tell apart. A build HQ started again
   * because main moved says so in its place.
   */
  checkStep: (parts: ReadonlyArray<string>, index: number, rebuilding = false, merges = false) =>
    (parts.length === 1
      ? rebuilding
        ? BUILDING_AGAIN_WORD
        : `Building the ${PLACE_WORDS.preview}`
      : `${rebuilding ? BUILDING_AGAIN_WORD : `Building ${parts.join(", ")}`} · ${String(index + 1)} of ${String(parts.length)}`) +
    (merges ? ", then it merges" : ""),
  /** The same, short, on the folded row: how far it got, never the parts. */
  checkStepWord: (total: number, index: number, rebuilding = false) =>
    total === 1
      ? rebuilding
        ? "Building again"
        : "Building"
      : `${rebuilding ? "Building again" : "Building"} · ${String(index + 1)} of ${String(total)}`,
  /** The stop's press in its seat while it is nobody's to press yet: dimmed, its words beside it. */
  accept: "Accept",
  /** Its Accept's working word, in its seat from the press until HQ's record moves (§9). */
  accepting: "Accepting…",
  /** Git judges its head clashes with main: its Mate brings main in. */
  clashes: "Clashes with main",
  clashFixing: (mate: string) => `Clashes with main · ${mate} is fixing it`,
  /** An accepted version that clashes with main where HQ asks people to have its Mate bring it in. */
  cannotMerge: (repo: string | undefined) =>
    `Can’t merge: clashes with main${repo === undefined ? "" : ` in ${repo}`}`,
  /** HQ told its Mate of the clash, which has yet to take it: offline, or not yet read. */
  clashNotTaken: (mate: string) => `${mate} hasn’t picked it up yet`,
  /** The part of its preview that did not build, on the folded row: its tile says it on the card. */
  didNotBuild: (part: string) => `${part} didn’t build`,
  /**
   * A merged change's way to its release, one verb as the Release card says it: the first
   * release's dialog (it asks before it sets Production up), or the next release's sheet.
   */
  putLive: "Release…",
  reviewRelease: "Release",
  /** The same sheet while the release that carries it is on its way: it shows how far it got. */
  seeRelease: "See progress",
  /** Zerops or a preview did not answer its build: its Mate tries again, at `at` where known. */
  checkRetry: (mate: string, at: string | undefined) =>
    at === undefined
      ? "A preview didn’t answer"
      : `A preview didn’t answer · ${mate} tries again at ${at}`,
  /**
   * Its build waits queued, nothing of it built yet: for its Mate's main preview to build main
   * before it (zcp takes a build after a merge only then), else to be taken.
   */
  checkWaits: (mate: string, mainBuilds: boolean) =>
    mainBuilds
      ? `Waits for ${MAIN_PREVIEW_WORDS.title(mate)} to build`
      : `Waits to build the ${PLACE_WORDS.preview}`,
  changing: (mate: string) => ({ line: `${mate} is changing it`, word: `${mate} is changing it` }),
  /** Only HQ says its Mate has yet to finish it: no turn of its Mate is known at work on it. */
  finish: (mate: string) => ({ line: `Waits for ${mate} to finish it`, word: `Waits for ${mate}` }),
  /** Its copy's conversation goes on: true without claiming the change. */
  waitsWhile: (mate: string) => ({
    line: `Waits while ${mate} works`,
    // A row's end draws it beside a spinner, as a build says Building.
    word: "Working",
  }),
  /** The rework known to work on it waits out a usage limit, until `at` where it is known. */
  waitsResume: (mate: string, at: string | null) => ({
    line: at === null ? `Waits until ${mate} resumes` : `Waits until ${mate} resumes, ${at}`,
    word: `Waits until ${mate} resumes`,
  }),
  /** A crew's run works in it: its next landing changes it, so nobody accepts it yet. */
  crewWorking: (crew: string) => ({
    line: `${crew} is working on it`,
    word: `${crew} is working on it`,
  }),
  /** A builder's own piece before its Draft: built on its part, checked there, then its Mate's Draft. */
  pieceBuilding: (builder: string) => ({
    line: `${builder} is building it.`,
    word: `${builder} is building it`,
  }),
  pieceChecking: (part: string) => ({
    line: `Its check runs on ${part}.`,
    word: `Checking on ${part}`,
  }),
  pieceFailed: (part: string) => ({
    line: `Its check on ${part} failed.`,
    word: `Check failed on ${part}`,
  }),
  pieceBuilt: (mate: string) => ({
    line: `Built and checked: ${mate} opens its Draft.`,
    word: `${mate} opens its Draft`,
  }),
  /**
   * Before its Draft: not begun, its Mate making it, its Mate opening its Draft. While it is
   * made there is nothing to try or accept yet: its card's line says what comes (`next`).
   */
  notStarted: { line: "Not started yet.", word: "Not started yet" },
  making: (mate: string) => ({
    line: `${mate} is making it.`,
    word: `${mate} is making it`,
    next: "Its Draft comes next.",
  }),
  opening: (mate: string) => ({
    line: `${mate} is opening its Draft.`,
    word: `${mate} is opening its Draft`,
  }),
  /** Its check stopped by a press: the reader ("you"), a person by name, or nobody named. */
  checkStopped: (by: string | undefined) => ({
    line:
      by === undefined ? "Its check was stopped" : `${by === "you" ? "You" : by} stopped its check`,
    word: STOPPED_WORD,
  }),
  /** Changed after an Accept: the reader's ("you"), a person's by name, or a rule's. */
  changedSinceAccept: (mate: string, by: string | undefined) => ({
    line: `${mate} changed it after ${by ?? "it was"} accepted`,
    word: by === "you" ? "Changed after your Accept" : "Changed after its Accept",
  }),
  /**
   * Its check failed: in which repository, where the Preview builds several, and why, where it
   * says. The line says why whole; the word, a row's, without the files it lists (`reasonLead`).
   */
  failed: (why: string | undefined, repo?: string) => {
    const head = repo === undefined ? "The check failed" : `The check failed in ${repo}`;
    const word = repo === undefined ? "Check failed" : `Check failed in ${repo}`;
    const lead = reasonLead(why);
    return {
      line: why === undefined ? head : `${head}: ${why}`,
      word: lead === undefined || lead === "" ? word : `${word}: ${lead}`,
    };
  },
  /** Failed, and its Mate took the notice: the cause, then who is on it. */
  /** Failed, and its Mate pushes to it again: the cause, then its face at work. */
  fixing: (mate: string) => ({
    line: `${mate} is fixing it`,
    cause: "Check failed,",
    word: `${mate} is fixing it`,
  }),
  told: (mate: string) => ({
    line: `${mate} has been told`,
    cause: "Check failed,",
    word: `${mate} has been told`,
  }),
  waitsOn: ({ number }: ProcessNamedDraft) => ({
    line: `It passed its check, and can be merged once #${String(number)} is`,
    word: `Waits for #${String(number)}`,
  }),
  /** Live, before the version that brought it there. */
  live: {
    line: "Live in",
    word: "Live in",
    /** Live again, before the version that brought it back after a roll back took it out. */
    again: { line: "Live again in", word: "Live again in" },
    /** Live where no release that brought it is known. */
    untagged: { line: "Live", word: "Live" },
  },
  /** The step is a colleague's to take, after their face. */
  waitsFor: (name: string) => `Waits for ${name}`,
  includes: "Includes",
  builtOn: "Built on",
  tipAccept: (includes: ReadonlyArray<ProcessNamedDraft> | undefined) =>
    includes === undefined
      ? "Checks that this version builds and works"
      : `Checks that it builds and works, with ${numbersOf(includes)}`,
  tipAcceptMerge: "Checks it, then adds it to the code by itself",
  tipMerge: "Adds it to the code; your users get it with the next release",
  tipAsk: (number: number) => `Aims your next message at #${String(number)}`,
  /** In review: the same press also takes its Accept back. */
  tipAskBack: (number: number) =>
    `Takes back its Accept and aims your next message at #${String(number)}`,
  /** The ▾ beside the main Accept, and the head of its list. */
  howFar: (number: number) => `How far #${String(number)} goes`,
  /** Its rule stopped its automatic Accept: no failure, the Accepts stay the reader's. */
  ruleStopped: {
    line: "Its rule stopped the automatic Accept",
    word: "Automatic Accept stopped",
  },
  tipTryAgain: "Lets its rule try the automatic Accept again",
  /**
   * A setup change's Merge, and where it goes once merged (`setupMergedWhere`), by HQ's reach of it:
   * nothing of a Production no release carries setup to.
   */
  tipMergeSetup: (production: AppProduction | undefined, reach?: SetupMerged["reach"]) => {
    const where = setupMergedWhere(production, reach === undefined ? undefined : { reach });
    return where === undefined ? "Adds it to main" : `Adds it to main: ${where}`;
  },
  /** A merged setup change, as every surface says it (`setupMergedWhere`). */
  setupMerged: (production: AppProduction | undefined, merged?: SetupMerged | undefined) => {
    const where = setupMergedWhere(production, merged);
    return where === undefined ? "Merged" : where;
  },
  /** A setup change HQ lets nobody merge. */
  setupNoMerger: { line: "Nobody here may merge it", word: "Nobody may merge it" },
  /** Where a setup change stands before main, by its number. */
  setupPlace: (number: number | undefined) =>
    number === undefined ? "Setup change" : `Setup change #${String(number)}`,
} as const;

const NO_PRESSES: ReadonlyArray<ChangeCardPress> = [];

/** The places a change passes, its Draft's by its number. */
const placesOf = (number: number | undefined): ReadonlyArray<string> => [
  number === undefined ? PLACE_WORDS.draft : `${PLACE_WORDS.draft} #${String(number)}`,
  PLACE_WORDS.preview,
  "main",
  PLACE_WORDS.production,
];

/** One stop's tooltip from its words in each standing, what happens there, and what brings it. */
type StopTip = (
  stop: PathStop,
  words: Record<PhaseStanding, { readonly head: string; readonly means: string }>,
  happens: string,
  otherwise: string,
) => PhaseTip;

/**
 * Each stop's tooltip, the press that brings the work there named against where it stands, its
 * words in the tense of its standing: a stop the work passed says what was done, the one it stands
 * at what holds now, one ahead what will happen and on what it waits, never as if it were done.
 */
export function phaseTips(
  process: WorkProcess,
  at: PathStop | -1,
  facts: ChangeCardFacts,
  presses: ReadonlyArray<ChangeCardPress>,
): ReadonlyArray<PhaseTip> {
  const n = facts.number === undefined ? "it" : `#${String(facts.number)}`;
  const mate = process.mate.name;
  // Starting a sentence: a task nobody has taken yet is built by "a Mate".
  const Mate = `${mate.charAt(0).toUpperCase()}${mate.slice(1)}`;
  // A setup change passes no Draft and no Preview: itself until merged, Stage, then Production.
  const places =
    process.setup === true
      ? [CHANGE_CARD_WORDS.setupPlace(facts.number), PLACE_WORDS.stage, PLACE_WORDS.production]
      : placesOf(facts.number);
  const placeOf = (stop: PathStop): number =>
    process.setup === true ? Math.max(0, stop - 1) : stop;
  const bringer = (stop: PathStop): string | undefined => {
    const press = presses.find((candidate) => candidate.toward === stop);
    return press === undefined ? undefined : `${press.label} takes ${n} here.`;
  };
  const tip: StopTip = (stop, words, happens, otherwise) => {
    const standing = phaseStanding(stop, at);
    return {
      stop,
      name: STOP_WORDS[stop],
      standing,
      ...words[standing],
      places,
      place: placeOf(stop),
      happens,
      foot:
        standing === "passed"
          ? `${n} has passed this stop.`
          : standing === "here"
            ? `${n} stands here now.`
            : (bringer(stop) ?? otherwise),
    };
  };
  if (process.setup === true)
    return setupTips(tip, { Mate, mate, n, facts, at, setup: process.setupVerdict });
  const draftMeans = `Only people in ${facts.app} see it. Ask for a change and ${mate} makes a new version.`;
  const checkMeans = `Nothing changes for your users. If the check fails, the card says why and ${mate} can fix it.`;
  const mergedMeans = "Your users see nothing yet. It goes out with the next version you put live.";
  // Whether it has a Production is not known before its Draft: the tip says only what holds.
  const liveMeans =
    facts.production === false
      ? `${facts.app} has no Production yet: it is set up the first time you put it live.`
      : `It goes out with the next version of ${facts.app} you put live.`;
  return [
    tip(
      0,
      {
        passed: { head: `${Mate} built it on its Draft.`, means: draftMeans },
        here: { head: `${Mate} builds it on its Draft.`, means: draftMeans },
        ahead: { head: `${Mate} builds it on its Draft once it starts.`, means: draftMeans },
      },
      `${Mate} writes the code and runs it on its Draft, where you try every version.`,
      `${n} stands here while ${mate} builds it.`,
    ),
    tip(
      1,
      {
        passed: { head: "The version you accepted was checked.", means: checkMeans },
        here: { head: "The version you accepted is checked.", means: checkMeans },
        ahead: { head: "Checked once you accept a version.", means: checkMeans },
      },
      "Accept takes this exact version and builds it on a Preview of its own, as Production would.",
      "Accept takes it here.",
    ),
    tip(
      2,
      {
        passed: {
          head: "It was added to the code.",
          means: `It went out to your users in a version of ${facts.app}.`,
        },
        here: { head: "It is added to the code.", means: mergedMeans },
        ahead: { head: "Added to the code once it is merged.", means: mergedMeans },
      },
      `Merge adds ${n} to main, the code every next version of ${facts.app} is built from.`,
      "Someone who may merge takes it here.",
    ),
    tip(
      3,
      {
        // The last stop: nothing passes it.
        passed: {
          head: "Your users have it.",
          means: `It is in the version of ${facts.app} your users run.`,
        },
        here: {
          head: "Your users have it.",
          means: `It is in the version of ${facts.app} your users run.`,
        },
        ahead: {
          head:
            facts.production === false
              ? `Goes live once ${facts.app} has a Production.`
              : "Goes live with the next release.",
          means: liveMeans,
        },
      },
      `Putting a version live builds main on Production, at ${facts.app}'s own address.`,
      phaseStanding(2, at) === "ahead"
        ? "Putting a version live takes it here, once it is merged."
        : "Putting a version live takes it here.",
    ),
  ];
}

/**
 * A setup change's tips: its Mate changes the setup files on its branch; HQ merges it by itself
 * unless it changes how Stage or Production is built, which a person merges; merged, Stage is
 * built again from main; Production gets it with its next release. No Draft, Accept or Preview.
 */
function setupTips(
  tip: StopTip,
  {
    Mate,
    mate,
    n,
    facts,
    at,
    setup,
  }: {
    readonly Mate: string;
    readonly mate: string;
    readonly n: string;
    readonly facts: ChangeCardFacts;
    readonly at: PathStop | -1;
    readonly setup: SetupMerged | undefined;
  },
): ReadonlyArray<PhaseTip> {
  const workMeans = "Nothing is built from its setup files until they are in main.";
  const reviewMeans =
    "HQ merges it by itself, unless it changes how Stage or Production is built: then someone who may merge it does.";
  const mergedMeans = CHANGE_CARD_WORDS.setupMerged(facts.appProduction, setup);
  const liveMeans =
    facts.appProduction === "none"
      ? `${facts.app} has no Production yet: it is set up the first time you put it live.`
      : `It goes out with the next version of ${facts.app} you put live.`;
  return [
    tip(
      0,
      {
        passed: { head: `${Mate} changed its setup files.`, means: workMeans },
        here: { head: `${Mate} changes its setup files.`, means: workMeans },
        ahead: { head: `${Mate} changes its setup files.`, means: workMeans },
      },
      `${Mate} writes the setup files that say how Stage and Production are built.`,
      `${n} stands here while ${mate} works on it.`,
    ),
    tip(
      1,
      {
        passed: { head: "It was ready to merge.", means: reviewMeans },
        here: { head: "It is ready to merge.", means: reviewMeans },
        ahead: { head: "Ready to merge once HQ can merge it.", means: reviewMeans },
      },
      "HQ checks that its setup files are valid and merge cleanly with main.",
      "HQ takes it here once its setup files are valid.",
    ),
    tip(
      2,
      {
        passed: { head: "It was added to main.", means: mergedMeans },
        here: { head: "It is in main.", means: mergedMeans },
        ahead: { head: "Added to main once it is merged.", means: mergedMeans },
      },
      `Merge adds ${n} to main.`,
      "HQ, or someone who may merge it, takes it here.",
    ),
    tip(
      3,
      {
        passed: {
          head: "Production has it.",
          means: `${facts.app}'s Production is built with it.`,
        },
        here: { head: "Production has it.", means: `${facts.app}'s Production is built with it.` },
        ahead: {
          head:
            facts.appProduction === "none"
              ? `Goes live once ${facts.app} has a Production.`
              : "Goes live with the next release.",
          means: liveMeans,
        },
      },
      "Putting a version live builds Production with these setup files.",
      phaseStanding(2, at) === "ahead"
        ? "Putting a version live takes it here, once it is merged."
        : "Putting a version live takes it here.",
    ),
  ];
}

/**
 * The Accepts a Draft offers the reader, in HQ's order and in the words its offers carry
 * (`draftAccepts`), its first filled, each with what it does; then, quiet, asking its Mate to
 * change it, which aims the reader's next message at it.
 */
function draftPresses(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  reader: ProcessReader,
): ReadonlyArray<ChangeCardPress> {
  const acceptor = draftAcceptor(process, reader);
  if (acceptor.kind !== "reader") return NO_PRESSES;
  // The nearest stop leads whatever order HQ gives them: the main press only checks it, and
  // those that go farther stand under its ▾.
  const presses = acceptor.accepts
    .map(({ act, label }): ChangeCardPress => ({
      act,
      label,
      look: "secondary",
      ...(act === "accept-draft"
        ? { toward: 1, tip: CHANGE_CARD_WORDS.tipAccept(process.includes) }
        : { toward: 2, tip: CHANGE_CARD_WORDS.tipAcceptMerge }),
    }))
    .sort((a, b) => (a.toward ?? 0) - (b.toward ?? 0))
    .map((press, index): ChangeCardPress => (index === 0 ? { ...press, look: "primary" } : press));
  if (process.mayTryAgain === true)
    presses.push({
      act: "try-again",
      label: changePressWords("try-again").label,
      look: "secondary",
      tip: CHANGE_CARD_WORDS.tipTryAgain,
    });
  if (!cardAsksToChange(process, reader)) return presses;
  // A builder's piece is asked of its builder, in whose conversation its card stands.
  presses.push({
    act: "ask-to-change",
    label: PROCESS_PRESS_WORDS.askToChangeDraft((process.part?.builder ?? process.mate).name).label,
    look: "quiet",
    tip: CHANGE_CARD_WORDS.tipAsk(process.draft),
  });
  return presses;
}

/**
 * Whether the card stands "Ask ‹Mate› to change it" for the reader, the one way back HQ's Send back
 * offers them (it withdraws the Accept and aims their next message at the change): only where the
 * work offers it (`maySendBack`, none while its merge is under way) and the reader can ask the
 * Mate; on a Draft, beside the Accepts that are theirs while nothing holds it and its Mate is not
 * at it; in review (its check running, failed or passed), after the stop's press.
 */
export function cardAsksToChange(process: WorkProcess, reader: ProcessReader): boolean {
  if (process.maySendBack !== true || reader.asks === false) return false;
  switch (process.at) {
    case "draft":
      return (
        process.hold === undefined &&
        process.changing !== true &&
        draftAcceptor(process, reader).kind === "reader"
      );
    case "checking":
    case "checked":
      return true;
    default:
      return false;
  }
}

/**
 * Whether its sheet stands HQ's Send back under its steps for the reader: only where the work
 * offers it (`maySendBack`, none while its merge is under way), no crew's run works in it (its owner
 * tells the crew, `tell-crew`), and its card does not ask its Mate instead (`cardAsksToChange`).
 */
export function sheetSendsBack(process: WorkProcess, reader: ProcessReader): boolean {
  return (
    process.maySendBack === true &&
    process.crew?.run === undefined &&
    !cardAsksToChange(process, reader)
  );
}

/** In review, "Ask ‹Mate› to change it" (`cardAsksToChange`), once. */
function reviewAsk(
  process: WorkProcess,
  reader: ProcessReader,
  presses: ReadonlyArray<ChangeCardPress>,
  number: number | undefined,
): ChangeCardPress | undefined {
  if (process.at !== "checking" && process.at !== "checked") return undefined;
  if (!cardAsksToChange(process, reader)) return undefined;
  if (presses.some(({ act }) => act === "ask-to-change")) return undefined;
  return {
    act: "ask-to-change",
    label: PROCESS_PRESS_WORDS.askToChangeDraft(process.mate.name).label,
    look: "quiet",
    ...(number === undefined ? {} : { tip: CHANGE_CARD_WORDS.tipAskBack(number) }),
  };
}

type CardState = Omit<ChangeCardModel, "tips" | "rowPress" | "mateAtIt" | "mainFailed" | "links">;

/**
 * Main's preview failing, said on a Draft and on an accepted change short of its merge: each is
 * tried and checked against main's previews; and on merged work with no Production, which runs only
 * there. Other merged work no longer is, and work before its Draft not yet. Its Mate is asked only
 * by the person whose Mate it is.
 */
function mainFailedLine(
  process: WorkProcess,
  reader: ProcessReader,
  failure: MainPreviewFailure | undefined,
): ChangeCardMainFailed | undefined {
  if (failure === undefined) return undefined;
  const tried = process.at === "draft" || process.at === "checking" || process.at === "checked";
  if (!tried && !(process.at === "merged" && process.noProduction === true)) return undefined;
  const words = MAIN_PREVIEW_WORDS.failed(failure);
  return process.owner.id === reader.person.id
    ? { words, ask: PROCESS_PRESS_WORDS.askToFix(process.mate.name).label }
    : { words };
}

/**
 * The step is a colleague's to take (`processSteps`' `waitsFor`): their face and name lead the
 * line, in place of words that would name nobody; else the state as it stands.
 */
function waitingOn(base: CardState, process: WorkProcess, reader: ProcessReader): CardState {
  const person = processSteps(process, reader).waitsFor;
  if (person === undefined) return base;
  const said = CHANGE_CARD_WORDS.waitsFor(person.name);
  return { ...base, line: { said, person }, word: { said, person } };
}

/**
 * A change ready to merge: Merge, where the step is the reader's, the press saying it all; else
 * whom it waits for (`waitingOn`).
 */
function mergeModel(
  base: CardState,
  own: (
    words: { readonly line?: ChangeCardWords; readonly word?: ChangeCardWords },
    extra?: Partial<CardState>,
  ) => CardState,
  process: Extract<WorkProcess, { readonly at: "checked" | "setup" }>,
  reader: ProcessReader,
  tip: string,
): CardState {
  if (!whoIsReader(process.merger, reader)) return waitingOn(base, process, reader);
  return own({}, { presses: [mergeOffer(tip)] });
}

/** The card's Merge, toward In main. */
const mergeOffer = (tip: string) =>
  ({ act: "merge", label: CHANGE_CARD_WORDS.merge, look: "primary", toward: 2, tip }) as const;

/** Drop, quiet: it moves the card nowhere, and opens its confirmation. */
const dropOffer = {
  act: "drop",
  label: changePressWords("drop").label,
  look: "quiet",
  tip: changePressWords("drop").sentence,
} as const;

/** Long and short words of one state, said once each. */
const said = (line: string, word: string) => ({ line: { said: line }, word: { said: word } });

/** A merged change's way to its release: its press, or who may release where the reader may not. */
interface ReleaseWay {
  readonly press?: "first" | "next";
  readonly who?: string;
}

const NO_RELEASE_WAY: ReleaseWay = {};

/**
 * What HQ's release offer gives the reader of a merged change (`mergedGateOf`): the first release's
 * dialog where HQ lets them make it, the next release's sheet where it offers them the release or
 * one runs or stopped they may release again, else the Release card's own line of who can
 * (`releaserLine`), so the card and the Release card never tell it apart. Unread, nothing to
 * release or Production hidden: neither.
 */
export function releaseWayOf(gate: MergedGateState | undefined): ReleaseWay {
  if (gate === undefined) return NO_RELEASE_WAY;
  switch (gate.g) {
    case "ready":
    case "unknown":
    case "releasing":
      return { press: "next" };
    case "failed":
      return gate.next === null ? NO_RELEASE_WAY : { press: "next" };
    case "noProduction":
      if (gate.first.kind === "yours") return { press: "first" };
      return whoReleases(gate);
    case "noRelease":
    case "noReleaser":
      return whoReleases(gate);
    default:
      return NO_RELEASE_WAY;
  }
}

/** The Release card's own line of who can, as one line: "You can't release · Ana can". */
function whoReleases(gate: MergedGateState): ReleaseWay {
  const line = releaserLine(gate);
  if (line === null) return NO_RELEASE_WAY;
  return { who: line.then === null ? line.who : `${line.who} · ${line.then}` };
}

/** The path's stop for a Work stop: Backlog has none of its own, a change stands at least in progress. */
export function pathStopOf(stop: WorkStop): PathStop {
  return Math.min(3, Math.max(0, stop - 1)) as PathStop;
}

/** The card of a change at its moment, for this reader, with what its application offers. */
export function changeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: ChangeCardFacts,
): ChangeCardModel {
  const standing = cardStanding(process);
  const at = pathStopOf(standing.stop);
  const builderName = process.part?.builder.name;
  const mate = process.mate.name;
  // Where the card has nothing of its own to say, HQ's step says it, unless it only names the stop.
  const stepWords: ChangeCardWords | undefined =
    standing.word === STOP_WORDS[at]
      ? undefined
      : standing.tone === "failed"
        ? { cause: standing.word }
        : { said: standing.word };
  const base: CardState = {
    at,
    tone: standing.tone,
    pulse: standing.pulse,
    ...(stepWords === undefined ? {} : { line: stepWords, word: stepWords }),
    ...(builderName === undefined ? {} : { builderName }),
    presses: NO_PRESSES,
  };
  /** A state with its own words in place of the step's. */
  const own = (
    words: { readonly line?: ChangeCardWords; readonly word?: ChangeCardWords },
    extra: Partial<CardState> = {},
  ): CardState => {
    const { line: _line, word: _word, ...rest } = base;
    return { ...rest, ...words, ...extra };
  };
  const model = ((): CardState => {
    switch (process.at) {
      case "planning":
      case "building":
      case "opening": {
        if (process.part !== undefined) return pieceModel(own, process.part, mate);
        if (process.at === "planning") {
          const words = CHANGE_CARD_WORDS.notStarted;
          return own(said(words.line, words.word));
        }
        // Its Mate at work on it leads the line with its face, as when it changes a Draft.
        if (process.at === "opening") {
          const words = CHANGE_CARD_WORDS.opening(mate);
          return own(
            {
              line: { said: words.line, working: true },
              word: { said: words.word, working: true },
            },
            { pulse: true },
          );
        }
        // Nothing of it opens yet: its line says its Draft comes; its row has room for who only.
        const words = CHANGE_CARD_WORDS.making(mate);
        return own(
          {
            line: { said: words.line, working: true, next: words.next },
            word: { said: words.word, working: true },
          },
          { pulse: true },
        );
      }
      case "draft": {
        // Its Accept on its way says it alone, in its seat, until HQ's record moves.
        if (process.accepting === true) return base;
        if (process.hold !== undefined)
          return process.hold.failed
            ? failedModel(own, process.hold, reader, mate, process.changing === true)
            : holdModel(base, process.hold, reader);
        // Its Mate at it again outranks every Accept: nobody accepts what is still being changed.
        if (process.changing === true) {
          // A crew's run in it: the crew says it, its lead's face leading.
          const crew = process.crew?.run === undefined ? undefined : process.crew;
          // Nothing known runs: it says whom it waits for, still, with nothing to press yet.
          if (crew === undefined && process.mateWait?.on === "finish") {
            const words = CHANGE_CARD_WORDS.finish(mate);
            return own(said(words.line, words.word));
          }
          const words =
            crew !== undefined
              ? CHANGE_CARD_WORDS.crewWorking(crew.name)
              : process.mateWait?.on === "work"
                ? CHANGE_CARD_WORDS.waitsWhile(mate)
                : process.mateWait?.on === "resume"
                  ? CHANGE_CARD_WORDS.waitsResume(
                      mate,
                      // A reset already past says no time: the Mate resumes once it is back.
                      process.mateWait.at === null || process.mateWait.at <= reader.now
                        ? null
                        : reader.clock(
                            DateTime.formatIso(DateTime.makeUnsafe(process.mateWait.at)),
                          ),
                    )
                  : CHANGE_CARD_WORDS.changing(mate);
          const face = crew?.lead === undefined ? {} : { face: crew.lead };
          return own(
            {
              line: { said: words.line, working: true, ...face },
              word: { said: words.word, working: true, ...face },
            },
            { pulse: true },
          );
        }
        // Its rule stopped its automatic Accept (D7): no failure; its Accepts stay the reader's,
        // with Let it try again where HQ offers it.
        if (process.step.cell === "D7") {
          const words = CHANGE_CARD_WORDS.ruleStopped;
          return own(
            { line: { said: words.line }, word: { said: words.word } },
            { presses: draftPresses(process, reader) },
          );
        }
        const presses = draftPresses(process, reader);
        const relation: ChangeCardRelation | undefined =
          process.includes === undefined
            ? undefined
            : { kind: "includes", drafts: process.includes };
        const words = draftWords(process, reader, mate);
        // Where Accept is the reader's, the press says it: no line.
        if (presses.length > 0 && words === undefined)
          return own(
            relation === undefined
              ? {}
              : { word: { said: `${CHANGE_CARD_WORDS.includes} ${numbersOf(relation.drafts)}` } },
            { presses, ...(relation === undefined ? {} : { relation }) },
          );
        if (words !== undefined) return own(words, { presses });
        return presses.length > 0 ? { ...base, presses } : waitingOn(base, process, reader);
      }
      case "checking": {
        if (process.hold !== undefined)
          return process.hold.failed
            ? failedModel(own, process.hold, reader, mate, process.changing === true)
            : holdModel(base, process.hold, reader);
        // Its clock runs from the build that runs: a recheck's began long after its Accept.
        const from = process.checkFrom ?? process.accepted.at;
        // Queued, nothing of it builds: it says what it waits for, with no usual time to overrun.
        if (process.queued === true) {
          const waits = CHANGE_CARD_WORDS.checkWaits(mate, facts.mainBuilding === true);
          return own(
            { word: { said: waits } },
            {
              run: {
                label: CHANGE_CARD_WORDS.checkingLabel,
                steps: [waits],
                at: 0,
                ...(from === undefined ? {} : { startedAt: from }),
                meter: false,
              },
            },
          );
        }
        // Nothing of it builds until its Mate tries again: it says so, and when, with no meter.
        if (process.retry !== undefined) {
          const at = process.retry.at;
          const waits = CHANGE_CARD_WORDS.checkRetry(
            mate,
            at === undefined ? undefined : reader.clock(at),
          );
          return own(
            { word: { said: waits } },
            {
              run: {
                label: CHANGE_CARD_WORDS.checkingLabel,
                steps: [waits],
                at: 0,
                ...(from === undefined ? {} : { startedAt: from }),
                meter: false,
              },
            },
          );
        }
        const total = process.check.length;
        const running = process.check.findIndex((part) => part.state !== "done");
        // Accept and merge, or Update and merge (C2): its build says the merge that follows.
        const merges = process.step.cell === "C2";
        const names = process.check.map((part) => part.name);
        const steps = process.check.map((_, index) =>
          CHANGE_CARD_WORDS.checkStep(names, index, process.rebuilding, merges),
        );
        const index = running === -1 ? Math.max(0, total - 1) : running;
        const step = CHANGE_CARD_WORDS.checkStepWord(total, index, process.rebuilding);
        // Its progress says it on the card; its folded row says how far it got.
        return own(total === 0 ? {} : { word: { said: step, building: true } }, {
          run: {
            label: CHANGE_CARD_WORDS.checkingLabel,
            steps,
            at: index,
            ...(from === undefined ? {} : { startedAt: from }),
            ...(facts.checkUsualMs === undefined ? {} : { usualMs: facts.checkUsualMs }),
            meter: facts.checkUsualMs !== undefined,
          },
        });
      }
      case "checked": {
        if (process.hold !== undefined)
          return process.hold.failed
            ? failedModel(own, process.hold, reader, mate, process.changing === true)
            : holdModel(base, process.hold, reader);
        if (process.merging === true) return base;
        if (process.waitsOn !== undefined) {
          const words = CHANGE_CARD_WORDS.waitsOn(process.waitsOn);
          return own(said(words.line, words.word), {
            relation: { kind: "built-on", drafts: [process.waitsOn] },
          });
        }
        return mergeModel(
          base,
          own,
          process,
          reader,
          process.mergeSays ?? CHANGE_CARD_WORDS.tipMerge,
        );
      }
      case "setup": {
        // No check ran on it: a merge HQ refused says HQ's own words, with its press.
        if (process.hold !== undefined) return holdModel(base, process.hold, reader);
        if (process.merging === true) return base;
        // Merge stands where HQ offers it to the reader, as the project page offers it; while HQ asks
        // a review, of the reader or of others, Drop also stands where HQ offers it to the reader.
        const reviewed = process.by === "review" || process.by === "no-merger";
        const drop = reviewed && process.mayDrop === true ? [dropOffer] : [];
        const noMerger =
          process.by === "no-merger"
            ? said(CHANGE_CARD_WORDS.setupNoMerger.line, CHANGE_CARD_WORDS.setupNoMerger.word)
            : {};
        if (process.mayMerge === true || drop.length > 0)
          return own(noMerger, {
            presses: [
              ...(process.mayMerge === true
                ? [
                    mergeOffer(
                      process.mergeSays ??
                        CHANGE_CARD_WORDS.tipMergeSetup(
                          facts.appProduction,
                          process.setupVerdict?.reach,
                        ),
                    ),
                  ]
                : []),
              ...drop,
            ],
          });
        if (process.by === "no-merger") return own(noMerger);
        return process.by === "merger" || process.by === "review"
          ? waitingOn(base, process, reader)
          : base;
      }
      case "merged": {
        // Its tiles say where it runs; its line, what goes out with it.
        if (process.setup === true && process.outsideProduction !== true)
          return own(
            said(
              CHANGE_CARD_WORDS.setupMerged(facts.appProduction, process.setupVerdict),
              LINK_WORDS.inRelease(process.release?.tag, undefined),
            ),
          );
        const words =
          process.outsideProduction === true
            ? LINK_WORDS.outside
            : LINK_WORDS.inRelease(process.release?.tag, process.others);
        // Its way to its users, the first release's dialog or the next release's sheet, where HQ's
        // offer lets the reader release; else the Release card's line says who can.
        const way =
          process.outsideProduction === true ? NO_RELEASE_WAY : releaseWayOf(facts.releaseGate);
        const release: ReadonlyArray<ChangeCardPress> =
          way.press === undefined
            ? NO_PRESSES
            : [
                {
                  act: "open-release",
                  label:
                    way.press === "first"
                      ? CHANGE_CARD_WORDS.putLive
                      : CHANGE_CARD_WORDS.reviewRelease,
                  look: "secondary",
                },
              ];
        // The release carrying it on its way to Production says so, by its version, as the app
        // bar's Release and the menu's project row do: its stop breathes until it lands.
        if (process.release?.state === "running" && process.outsideProduction !== true) {
          const releasing = {
            said: PLACE_STATE_WORDS.releasing,
            building: true as const,
            ...(process.release.tag === undefined ? {} : { version: { tag: process.release.tag } }),
          };
          // Its press opens the same sheet, which now follows the release: anyone may watch it.
          const follow: ReadonlyArray<ChangeCardPress> = [
            { act: "open-release", label: CHANGE_CARD_WORDS.seeRelease, look: "secondary" },
          ];
          // Its Mate's main preview still says what it serves of it, after the release (#1400).
          const mainNow =
            facts.mainMerge === undefined
              ? undefined
              : mergedMainWords(facts.mainMerge, facts.number);
          const line = mainNow === undefined ? releasing : { ...releasing, next: `· ${mainNow}` };
          return own({ line, word: releasing }, { presses: follow, pulse: true });
        }
        // Its line says what its Mate's main preview serves of it now: the version before while
        // it builds, never a gap told as a build (#1194); its folded row, where it goes.
        const main =
          facts.mainMerge === undefined
            ? undefined
            : mergedMainWords(facts.mainMerge, facts.number);
        // Held there until an Update: the reader HQ lets update it presses it after those words.
        const told = said(main ?? words, words);
        return own(
          way.who === undefined ? told : { ...told, line: { ...told.line, next: `· ${way.who}` } },
          {
            presses: release,
            ...(facts.mainMerge === "held" && facts.mainMayUpdate === true
              ? {
                  linePress: {
                    act: "update-main",
                    label: MAIN_PREVIEW_WORDS.update,
                    look: "quiet",
                  },
                }
              : {}),
          },
        );
      }
      case "live": {
        if (process.live === undefined)
          return own({
            line: { said: CHANGE_CARD_WORDS.live.untagged.line },
            word: { said: CHANGE_CARD_WORDS.live.untagged.word },
          });
        const version = { tag: process.live.tag };
        const words =
          process.live.again === true ? CHANGE_CARD_WORDS.live.again : CHANGE_CARD_WORDS.live;
        return own({
          line: { said: words.line, version },
          word: { said: words.word, version },
        });
      }
      default:
        return base;
    }
  })();
  const shown = cardSays(process, model, facts.links, mate);
  const rowPress = shown.presses.find((press) => press.look === "primary");
  const mainFailed = mainFailedLine(process, reader, facts.mainFailed);
  const asks = reviewAsk(process, reader, shown.presses, facts.number);
  const seat = stopSeat(process, at, shown.presses);
  // Merge running in its seat says it alone: no line beside it, nothing on its folded row.
  const { line: _line, word: _word, ...quiet } = shown;
  return {
    ...(seat?.pending === true ? quiet : shown),
    ...(asks === undefined ? {} : { presses: [...shown.presses, asks] }),
    ...(seat === undefined ? {} : { seat }),
    ...(rowPress === undefined ? {} : { rowPress }),
    ...(mainFailed === undefined ? {} : { mainFailed }),
    ...(facts.links === undefined || facts.links.kind === "none" ? {} : { links: facts.links }),
    ...(facts.links === undefined &&
    (process.at === "draft" || process.at === "checking" || process.at === "checked")
      ? { tilesReading: true as const }
      : {}),
    tips: phaseTips(process, at, facts, shown.presses),
    // Its Mate changes it, or repairs its clash with main as HQ's next move: HQ's ask waits for it.
    mateAtIt:
      (process.at === "draft" &&
        process.changing === true &&
        process.hold === undefined &&
        process.mateWait?.on !== "finish") ||
      ((process.clashes === "mate" || process.clashes === "mate-away") &&
        (process.at === "draft" || process.at === "checking" || process.at === "checked")),
  };
}

/**
 * What the card says where a tile or a clash says it better: a preview that did not build names
 * its part on its tile, the one mark in the failure's ink, so the card's line keeps only who is on
 * it and its folded row names the part. A head that clashes with main always says so: while HQ's
 * next move is its Mate's, with its Mate fixing it, beside a Draft's lit Accept or in review in
 * place of anything to press but the ask; where HQ hands it to people, beside their presses and
 * their mark, as HQ's next move and asks give them.
 */
function cardSays(
  process: WorkProcess,
  model: CardState,
  links: ChangeCardFacts["links"],
  mate: string,
): CardState {
  const failedPart =
    links?.kind === "failed" ? links.parts.find(({ mark }) => mark === "failed") : undefined;
  if (failedPart !== undefined) {
    const { cause: _cause, ...line } = model.line ?? {};
    const { cause: _wordCause, ...word } = model.word ?? {};
    // Its tile's ✕ carries the failure's ink: the path's stop stays in its own.
    return {
      ...model,
      ...(model.tone === "failed" ? { tone: "busy" } : {}),
      ...(line.said === undefined ? {} : { line }),
      word: { ...word, flag: CHANGE_CARD_WORDS.didNotBuild(failedPart.name) },
    };
  }
  if (process.clashes === undefined) return model;
  const repairs = process.clashes === "mate" || process.clashes === "mate-away";
  const away = process.clashes === "mate-away";
  if (
    repairs &&
    process.at === "draft" &&
    process.changing !== true &&
    process.hold === undefined
  ) {
    const clash = { said: CHANGE_CARD_WORDS.clashFixing(mate), working: true } as const;
    return { ...model, line: clash, word: clash, pulse: true };
  }
  if (
    repairs &&
    (process.at === "checking" || (process.at === "checked" && process.merging !== true))
  ) {
    // HQ's notice still waits for its Mate: its face at rest, not yet on it.
    const clash = away
      ? { flag: CHANGE_CARD_WORDS.clashes, said: CHANGE_CARD_WORDS.clashNotTaken(mate) }
      : ({
          flag: CHANGE_CARD_WORDS.clashes,
          said: CHANGE_CARD_WORDS.fixing(mate).word,
          working: true,
        } as const);
    return {
      ...model,
      line: clash,
      word: clash,
      presses: model.presses.filter(({ act }) => act === "ask-to-change"),
      run: undefined,
    };
  }
  // Shown, never repaired unasked: an accepted version says it can't be merged beside the press that
  // asks its Mate to bring main in, where HQ offers it.
  if (process.clashes === "ask" && process.at === "checked" && process.merging !== true) {
    const clash = { said: CHANGE_CARD_WORDS.cannotMerge(process.clashIn) } as const;
    return { ...model, line: { ...model.line, ...clash }, word: { ...model.word, ...clash } };
  }
  // HQ hands it to people: an accepted version's clash is HQ's step (C8), which says it beside their
  // presses and their mark. Elsewhere, a Draft's, or one its Mate is at other work on, the mark
  // stands beside what the card says.
  if (!repairs && process.at === "checked") return model;
  return {
    ...model,
    line: { ...model.line, flag: CHANGE_CARD_WORDS.clashes },
    word: { ...model.word, flag: CHANGE_CARD_WORDS.clashes },
  };
}

/**
 * The stop's press in its seat (`ChangeCardModel.seat`) where nothing of the reader's stands there:
 * a Draft's Accept, or a checked change's Merge, dimmed; Merge running in place once pressed.
 * While its Preview builds the seat holds no Merge: its build's line stands there alone, as its
 * sheet draws Merge as a step still to come, never a dead press.
 */
function stopSeat(
  process: WorkProcess,
  at: PathStop,
  presses: ReadonlyArray<ChangeCardPress>,
): ChangeCardModel["seat"] {
  if (process.at === "checked" && process.merging === true)
    return { label: CHANGE_CARD_WORDS.merging, pending: true };
  if (process.at === "draft" && process.accepting === true)
    return { label: CHANGE_CARD_WORDS.accepting, pending: true };
  if (process.at !== "draft" && process.at !== "checked") return undefined;
  if (presses.some(({ look }) => look !== "quiet")) return undefined;
  if (at > 1) return undefined;
  return { label: at === 0 ? CHANGE_CARD_WORDS.accept : CHANGE_CARD_WORDS.merge, pending: false };
}

/**
 * A builder's own piece before its Draft, by where its check on the builder's part stands: the
 * builder at work on it, its face leading the words; the check running; the check failed, its
 * cause; checked, its Mate opening the Draft.
 */
function pieceModel(
  own: (
    words: { readonly line?: ChangeCardWords; readonly word?: ChangeCardWords },
    extra?: Partial<CardState>,
  ) => CardState,
  part: ProcessPart,
  mate: string,
): CardState {
  switch (part.check) {
    case "waiting": {
      const words = CHANGE_CARD_WORDS.pieceBuilding(part.builder.name);
      return own(
        {
          line: { said: words.line, working: true, face: part.builder },
          word: { said: words.word, working: true, face: part.builder },
        },
        { pulse: true },
      );
    }
    case "running": {
      const words = CHANGE_CARD_WORDS.pieceChecking(part.place);
      return own(said(words.line, words.word), { pulse: true });
    }
    case "failed": {
      const words = CHANGE_CARD_WORDS.pieceFailed(part.place);
      return own({ line: { cause: words.line }, word: { cause: words.word } }, { tone: "failed" });
    }
    case "done": {
      const words = CHANGE_CARD_WORDS.pieceBuilt(mate);
      return own(said(words.line, words.word), { pulse: true });
    }
  }
}

/**
 * A Draft's own words where its press does not say it all: its check stopped, until its next
 * Accept, or changed since an Accept. None for a plain ready Draft; HQ's step words for one that
 * is not the reader's to accept.
 */
function draftWords(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  reader: ProcessReader,
  mate: string,
): { readonly line: ChangeCardWords; readonly word: ChangeCardWords } | undefined {
  const named = (person: ProcessPerson | undefined) =>
    person === undefined ? undefined : person.id === reader.person.id ? "you" : person.name;
  const stopped = process.checkStopped;
  if (stopped !== undefined) {
    const words = CHANGE_CARD_WORDS.checkStopped(named(stopped.by));
    return said(words.line, words.word);
  }
  const since = process.changedSinceAccept;
  if (since === undefined) return undefined;
  const words = CHANGE_CARD_WORDS.changedSinceAccept(mate, named(since.by));
  return said(words.line, words.word);
}

/** A hold's press on the card, as its steps offer it (`holdPresses`): the card's one primary. */
function cardHoldPresses(reader: ProcessReader, hold: ProcessHold): ChangeCardPress[] {
  return [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)].map(
    ({ act, label }, index) => ({ act, label, look: index === 0 ? "primary" : "secondary" }),
  );
}

/**
 * A failed check: its cause first, in the failed ink. Its Mate pushing to it again, it is fixing
 * it, its face at work and no press. Otherwise, where HQ asks the reader for its next step, their
 * press, as Needs you lists it: a Mate that took the notice and ended its turn waits on them too.
 * Told while HQ asks nobody, who is on it and no press; while HQ asks someone else, the cause alone.
 */
function failedModel(
  own: (
    words: { readonly line?: ChangeCardWords; readonly word?: ChangeCardWords },
    extra?: Partial<CardState>,
  ) => CardState,
  hold: ProcessHold,
  reader: ProcessReader,
  mate: string,
  /** Its Mate pushes to it now. */
  changing: boolean,
): CardState {
  // HQ's word for the hold says why only where it says more than that the check did not pass.
  const why = hold.reason ?? (hold.word === CHECK_NOT_PASSED_WORD ? undefined : hold.word);
  const failed = CHANGE_CARD_WORDS.failed(why, hold.repo);
  if (hold.failed && changing) {
    const fixing = CHANGE_CARD_WORDS.fixing(mate);
    return own(
      {
        line: { cause: failed.line, said: fixing.word, working: true },
        word: { cause: fixing.cause, said: fixing.word, working: true },
      },
      { pulse: true },
    );
  }
  const press = hold.press;
  const asked = press !== undefined && whoIsReader(hold.who, reader);
  // On it only while HQ asks nobody: a Mate that took the notice and waits to be asked is not.
  if (hold.told === true && press === undefined) {
    const told = CHANGE_CARD_WORDS.told(mate);
    return own({
      line: { cause: failed.line, said: told.word, told: true },
      word: { cause: told.cause, said: told.word, told: true },
    });
  }
  return own(
    { line: { cause: failed.line }, word: { cause: failed.word } },
    !asked ? {} : { presses: cardHoldPresses(reader, hold) },
  );
}

/** What stops it short of its merge that is no failure: its words, and its press where the step is the reader's. */
function holdModel(base: CardState, hold: ProcessHold, reader: ProcessReader): CardState {
  const press = hold.press;
  return press === undefined || !whoIsReader(hold.who, reader)
    ? base
    : {
        ...base,
        presses: cardHoldPresses(reader, hold),
      };
}
