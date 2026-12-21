/**
 * A change's card under its Mate's answer in the chat: where it stands on its path (In progress ·
 * In review · Merged · Live), the line under the path and the same words short for its folded row,
 * the Draft it includes or waits on, the
 * reader's presses with how far each moves it and what each does (its tooltip), its check while it
 * runs, and each stop's phase as its tooltip says it. It offers no release: a release belongs to
 * the project and carries every merged change. Where a press says it all (ready, checked) the card
 * has no line; what went wrong stands first, after one mark, in the line's own ink. One derivation over the moment `changeWorkProcess`
 * stood and the stop `cardStanding` gave it; the card draws this answer and decides nothing.
 */
import { DateTime } from "effect";
import { changePressWords } from "../applicationLadder.ts";
import { reasonLead } from "../changeNotices.ts";
import type { ChangeCardLinks } from "../changeSites.ts";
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
  type WorkCellId,
  type WorkStop,
} from "../phaseWords.ts";
import { FIRST_PRESS, releaserLine, type MergedGateState } from "./mergedGate.ts";
import { WAIT_FOR_GITHUB } from "../standingTable.ts";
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
 * What a state says, quietly: what went wrong first, after one cross, in the line's own ink, then
 * what happened or who is on it; while its Mate works on it, the Mate's face leads that.
 */
export interface ChangeCardWords {
  /**
   * What stands in its way, after a cross, before who is on it: why its check failed, or that it
   * clashes with main. One mark and plain words: never a red sentence.
   */
  readonly flag?: string | undefined;
  readonly said?: string | undefined;
  /** Its Mate works on it now: its face, working, leads `said`. */
  readonly working?: true | undefined;
  /** Its Mate was told and has yet to start: its face, at rest, leads `said`. */
  readonly told?: true | undefined;
  /** Its Mate waits out a usage limit: its face, asleep, leads `said`. */
  readonly resting?: true | undefined;
  /** Its build runs: a spinner leads `said`. */
  readonly building?: true | undefined;
  /** Who works on it, where it is not its Mate: a builder at its own piece. */
  readonly face?: ProcessMate | undefined;
  /** The colleague whose step it is now (`waitsFor`): their face leads `said`. */
  readonly person?: ProcessPerson | undefined;
  /** The version it runs in, after `said`, once live. */
  readonly version?: { readonly tag: string } | undefined;
  /** What comes next, after `said` and a dot, where nothing of it can be opened yet. */
  readonly next?: string | undefined;
}

/**
 * A Draft this one includes, or the unmerged one it is built on and waits for: the seat's line,
 * each Draft opening its own.
 */
export interface ChangeCardRelation {
  readonly kind: "includes" | "built-on";
  readonly drafts: ReadonlyArray<ProcessNamedDraft>;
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
  /** A meter where a usual time paces it, or its steps are counted (a release's). */
  readonly meter: boolean;
  /**
   * No usual time paces it while it runs (a first build, a queued one, a release): its mark turns,
   * the one thing that moves. Still where nothing runs until a set time (a retry).
   */
  readonly turns?: boolean | undefined;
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
  /**
   * The stop's press in its seat while none of `presses` stands there: Accept or Merge, dimmed
   * while it waits (its words say for what), or running in place once pressed (`pending`). The
   * bottom row keeps its press in one place from the first request to the merge: nothing moves when
   * a Draft opens or a check passes.
   */
  readonly seat?: { readonly label: string; readonly pending: boolean } | undefined;
  /**
   * A move under way, by a press (Accept or Merge running in its seat) or by its release on its
   * way to Production: its path draws to the stop it goes to, as a hovered press draws it.
   */
  readonly toward?: PathStop | undefined;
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
  /** One of its Mate's main's previews builds now, by its run's state (`mainPreviewBuilding`). */
  readonly mainBuilding?: true | undefined;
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
   * The check, as its folded row says it: Building, never one part's service; counted where there
   * are several, the parts by name only where no tile names them (`named`). A build HQ started
   * again because main moved says so in its place.
   */
  checkStep: (
    parts: ReadonlyArray<string>,
    index: number,
    { rebuilding = false, merges = false, named = false } = {},
  ) =>
    (parts.length === 1
      ? rebuilding
        ? BUILDING_AGAIN_WORD
        : "Building"
      : `${rebuilding ? BUILDING_AGAIN_WORD : named ? "Building" : `Building ${parts.join(", ")}`} · ${String(index + 1)} of ${String(parts.length)}`) +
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
  clashes: "Clashes with the merged code",
  /** HQ told its Mate of the clash, which has yet to take it: offline, or not yet read. */
  clashNotTaken: (mate: string) => `${mate} hasn’t picked it up yet`,
  /** The part of its preview that did not build, on the folded row: its tile says it on the card. */
  didNotBuild: (part: string) => `${part} didn’t build`,
  /**
   * A merged change's way to the first release, as the Release card says it: its own step, Put
   * live, whose dialog asks before it sets Production up.
   */
  putLive: FIRST_PRESS,
  reviewRelease: "Release",
  /** The same sheet while the release that carries it is on its way: it shows how far it got. */
  openRelease: "Open release",
  /** Zerops or a preview did not answer its build: its Mate tries again, at `at` where known. */
  checkRetry: (mate: string, at: string | undefined) =>
    at === undefined
      ? "A preview didn’t answer"
      : `A preview didn’t answer · ${mate} tries again at ${at}`,
  /**
   * Its build waits queued, nothing of it built yet: behind the last merge's build where one runs
   * (zcp takes a build after a merge only then), else for its turn.
   */
  checkWaits: (mergeBuilds: boolean) =>
    mergeBuilds ? "Waits its turn: the last merge builds first" : "Waits its turn",
  changing: (mate: string) => ({ line: `${mate} is changing it`, word: `${mate} is changing it` }),
  /** Only HQ says its Mate has yet to finish it: no turn of its Mate is known at work on it. */
  finish: (mate: string) => ({ line: `Waits for ${mate} to finish it`, word: `Waits for ${mate}` }),
  /** Its copy's conversation goes on: true without claiming the change. */
  waitsWhile: (mate: string) => ({ line: `${mate} is working`, word: `${mate} is working` }),
  /** The rework known to work on it waits out a usage limit, until `at` where it is known. */
  waitsResume: (mate: string, at: string | null) => {
    const words = at === null ? `${mate} resumes soon` : `${mate} resumes at ${at}`;
    return { line: words, word: words };
  },
  /** HQ withholds its Accept until its Mate is updated (D12). */
  updateMateFirst: (mate: string) => `Update ${mate} first`,
  /** Main moved since its Preview was built (C10-main-moved): beside its Update Preview. */
  mainMoved: "Other changes merged since its check",
  /** GitHub holds its merge (C13): the reader's press frees it, else whom it waits for after. */
  githubNeeded: "Merge needs GitHub",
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
   * Before its Draft: not begun, or its Mate making it (saving its Draft is a step of that work,
   * a few seconds long, never a state of its own). Accept waits dimmed in its seat: what comes next
   * is drawn, never said.
   */
  notStarted: { line: "Not started yet.", word: "Not started yet" },
  making: (mate: string) => ({ line: `${mate} is making it`, word: `${mate} is making it` }),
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
   * Its check failed, after the cross: why, where it says, else that it failed; in which
   * repository, where the Preview builds several. The line says why whole; the word, a row's,
   * without the files it lists (`reasonLead`).
   */
  failed: (why: string | undefined, repo?: string) => {
    const where = repo === undefined ? "" : ` in ${repo}`;
    const lead = reasonLead(why);
    return {
      line: `${why ?? "Check failed"}${where}`,
      word: `${lead === undefined || lead === "" ? "Check failed" : lead}${where}`,
    };
  },
  /**
   * Its check passed and its Merge did not land: that it did not, then why, where HQ says. Where
   * it touches several repositories, its step's words name the one that did not merge first (C9),
   * so they lead.
   */
  notMerged: (why: string | undefined, repo?: string) => ({
    line:
      repo === undefined
        ? why === undefined
          ? "Didn’t merge"
          : `Didn’t merge. ${why}`
        : (why ?? `${repo} didn’t merge`),
    word: repo === undefined ? "Didn’t merge" : `Didn’t merge in ${repo}`,
  }),
  /** Failed, and its Mate pushes to it again: after the cause, its face at work. */
  fixing: (mate: string) => `${mate} is fixing it`,
  /** Failed, and its Mate took the notice: after the cause, its face at rest. */
  told: (mate: string) => `${mate} has been told`,
  /** Checked, built on a Draft not merged yet: its folded row; its card names that Draft. */
  waitsOn: ({ number }: ProcessNamedDraft) => `Waits for #${String(number)}`,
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
  /** Before the Draft it is built on, which merges first. */
  builtOn: "Waits for",
  tipAccept: (includes: ReadonlyArray<ProcessNamedDraft> | undefined) =>
    includes === undefined
      ? "Checks that this version builds and works"
      : `Checks that it builds and works, with ${numbersOf(includes)}`,
  tipAcceptMerge: "Checks it, then adds it to the code by itself",
  /** Force: for a small change its merger knows cannot break anything. */
  tipForceMerge: "Adds it to the code now, without any check",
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
    return where === undefined
      ? "Adds it to the merged code"
      : `Adds it to the merged code: ${where}`;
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
      `Merge adds ${n} to the merged code, which every next version of ${facts.app} is built from.`,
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
      `Putting a version live builds the merged code on Production, at ${facts.app}'s own address.`,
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
  const workMeans = "Nothing is built from its setup files until they are merged.";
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
      "HQ checks that its setup files are valid and merge cleanly.",
      "HQ takes it here once its setup files are valid.",
    ),
    tip(
      2,
      {
        passed: { head: "It was merged.", means: mergedMeans },
        here: { head: "It is merged.", means: mergedMeans },
        ahead: { head: "Not merged yet.", means: mergedMeans },
      },
      `Merge adds ${n} to the merged code.`,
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
        : {
            toward: 2,
            tip:
              act === "force-merge"
                ? CHANGE_CARD_WORDS.tipForceMerge
                : CHANGE_CARD_WORDS.tipAcceptMerge,
          }),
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

/**
 * In review, "Ask ‹Mate› to change it" (`cardAsksToChange`), once, and never beside "Ask ‹Mate› to
 * fix it", which asks the same Mate.
 */
function reviewAsk(
  process: WorkProcess,
  reader: ProcessReader,
  presses: ReadonlyArray<ChangeCardPress>,
  number: number | undefined,
): ChangeCardPress | undefined {
  if (process.at !== "checking" && process.at !== "checked") return undefined;
  if (!cardAsksToChange(process, reader)) return undefined;
  // One way to ask its Mate: where its fix is asked, that press leads alone.
  if (presses.some(({ act }) => act === "ask-to-change" || act === "ask-to-fix")) return undefined;
  return {
    act: "ask-to-change",
    label: PROCESS_PRESS_WORDS.askToChangeDraft(process.mate.name).label,
    look: "quiet",
    ...(number === undefined ? {} : { tip: CHANGE_CARD_WORDS.tipAskBack(number) }),
  };
}

/**
 * What a state draws before its tips, row press and tiles are added. The card carries only this
 * change's own facts: its Mate's main preview has its own door at the Mate, never a line here.
 */
type CardState = Omit<ChangeCardModel, "tips" | "rowPress" | "mateAtIt" | "links">;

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
  if (whoIsReader(process.merger, reader)) return own({}, { presses: [mergeOffer(tip)] });
  // Checked and nothing else in its way (C3), for a role HQ names in place of people ("a merger"):
  // its words, with no face.
  if (process.step.cell === "C3" && process.merger.kind === "role") {
    const said = CHANGE_CARD_WORDS.waitsFor(process.merger.words);
    return own({ line: { said }, word: { said } });
  }
  return waitingOn(base, process, reader);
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

/**
 * The card's ink from its standing's: a failure is never an alarm on the card (its cross and plain
 * words say it), so its stop keeps the ink of whose move it is.
 */
function quietTone(standing: WorkStanding): ChangeCardModel["tone"] {
  if (standing.tone !== "failed") return standing.tone;
  return standing.waits ? "attention" : "busy";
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
        ? { flag: standing.word }
        : { said: standing.word };
  const base: CardState = {
    at,
    tone: quietTone(standing),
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
        // Its Mate at work on it leads the line with its face, as when it changes a Draft; opening
        // its Draft is still its work.
        const words = CHANGE_CARD_WORDS.making(mate);
        return own(
          {
            line: { said: words.line, working: true },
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
            : holdModel(base, process.hold, reader, process.step.cell);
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
          // Waiting out a usage limit, nothing works on it: its face sleeps, its stop rests.
          const rests = crew === undefined && process.mateWait?.on === "resume";
          const mark = rests ? { resting: true as const } : { working: true as const };
          return own(
            {
              line: { said: words.line, ...mark, ...face },
              word: { said: words.word, ...mark, ...face },
            },
            { pulse: !rests },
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
        // HQ withholds its Accept until its Mate is updated: what comes first, said short.
        if (process.step.cell === "D12") {
          const first = CHANGE_CARD_WORDS.updateMateFirst(mate);
          return own(said(first, first), { presses });
        }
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
            : holdModel(base, process.hold, reader, process.step.cell);
        // Its clock runs from the build that runs: a recheck's began long after its Accept.
        const from = process.checkFrom ?? process.accepted.at;
        // Queued, nothing of it builds: it says what it waits for, its mark turning, its clock
        // from when it queued, with no usual time to overrun.
        if (process.queued === true) {
          const waits = CHANGE_CARD_WORDS.checkWaits(facts.mainBuilding === true);
          return own(
            { word: { said: waits } },
            {
              run: {
                label: CHANGE_CARD_WORDS.checkingLabel,
                steps: [waits],
                at: 0,
                ...(from === undefined ? {} : { startedAt: from }),
                meter: false,
                turns: true,
              },
            },
          );
        }
        // Nothing of it builds until its Mate tries again: it says so, and when, with no meter and
        // no clock; its stop rests.
        if (process.retry !== undefined) {
          const at = process.retry.at;
          const waits = CHANGE_CARD_WORDS.checkRetry(
            mate,
            at === undefined ? undefined : reader.clock(at),
          );
          return own(
            { word: { said: waits } },
            {
              pulse: false,
              run: {
                label: CHANGE_CARD_WORDS.checkingLabel,
                steps: [waits],
                at: 0,
                meter: false,
                turns: false,
              },
            },
          );
        }
        const total = process.check.length;
        const running = process.check.findIndex((part) => part.state !== "done");
        // Accept and merge, or Update and merge (C2): its build says the merge that follows.
        const merges = process.step.cell === "C2";
        const names = process.check.map((part) => part.name);
        // Where its tiles name every part it builds, the line counts them alone.
        const links = facts.links;
        const named =
          links !== undefined &&
          links.kind !== "none" &&
          names.every((name) => links.parts.some((part) => part.name === name));
        const steps = process.check.map((_, index) =>
          CHANGE_CARD_WORDS.checkStep(names, index, {
            rebuilding: process.rebuilding === true,
            merges,
            named,
          }),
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
            turns: facts.checkUsualMs === undefined,
          },
        });
      }
      case "checked": {
        if (process.hold !== undefined)
          return process.hold.failed
            ? failedModel(own, process.hold, reader, mate, process.changing === true)
            : holdModel(base, process.hold, reader, process.step.cell);
        if (process.merging === true) return base;
        // Its seat names the Draft it waits for, which opens; its folded row, that Draft's number.
        if (process.waitsOn !== undefined)
          return own(
            { word: { said: CHANGE_CARD_WORDS.waitsOn(process.waitsOn) } },
            { relation: { kind: "built-on", drafts: [process.waitsOn] } },
          );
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
        if (process.hold !== undefined)
          return holdModel(base, process.hold, reader, process.step.cell);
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
        // bar's Release and the menu's project row do: its stop breathes until it lands, its
        // steps fill a meter where the release counts them, and its mark turns.
        if (process.release?.state === "running" && process.outsideProduction !== true) {
          const { tag, done, total } = process.release;
          const releasing = {
            said: PLACE_STATE_WORDS.releasing,
            building: true as const,
            ...(tag === undefined ? {} : { version: { tag } }),
          };
          const step =
            tag === undefined
              ? PLACE_STATE_WORDS.releasing
              : `${PLACE_STATE_WORDS.releasing} ${tag}`;
          const counted = total !== undefined && total > 0;
          // Its press opens the same sheet, which now follows the release: anyone may watch it.
          const follow: ReadonlyArray<ChangeCardPress> = [
            { act: "open-release", label: CHANGE_CARD_WORDS.openRelease, look: "secondary" },
          ];
          return own(
            { word: releasing },
            {
              presses: follow,
              pulse: true,
              run: {
                label: PLACE_STATE_WORDS.releasing,
                steps: counted ? Array.from({ length: total }, () => step) : [step],
                at: counted ? Math.min(done ?? 0, total - 1) : 0,
                meter: counted,
                turns: true,
              },
            },
          );
        }
        // Its line says how it reaches its users: the release that carries it, or who can release.
        const told = said(words, words);
        return own(
          way.who === undefined ? told : { ...told, line: { ...told.line, next: way.who } },
          { presses: release },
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
  const asks = reviewAsk(process, reader, shown.presses, facts.number);
  const seat = stopSeat(process, at, shown.presses);
  const toward = towardOf(process, at, seat);
  // Merge running in its seat says it alone: no line beside it, nothing on its folded row.
  const { line: _line, word: _word, ...quiet } = shown;
  return {
    ...(seat?.pending === true ? quiet : shown),
    ...(asks === undefined ? {} : { presses: [...shown.presses, asks] }),
    ...(seat === undefined ? {} : { seat }),
    ...(toward === undefined ? {} : { toward }),
    ...(rowPress === undefined ? {} : { rowPress }),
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
 * next move is its Mate's, with its Mate fixing it (or yet to pick it up), beside a Draft's dimmed
 * Accept or in review in place of anything to press but the ask; where HQ hands it to people,
 * beside their presses and their mark, as HQ's next move and asks give them.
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
    // Its tile's ✕ says what went wrong: the line keeps who is on it, the row names the part.
    const { flag: _flag, ...line } = model.line ?? {};
    const { flag: _wordFlag, ...word } = model.word ?? {};
    return {
      ...model,
      line: line.said === undefined ? undefined : line,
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
    // HQ's notice still waits for its Mate: the clash, its face at rest, not yet on it.
    if (away) {
      const clash = {
        flag: CHANGE_CARD_WORDS.clashes,
        said: CHANGE_CARD_WORDS.clashNotTaken(mate),
      } as const;
      return { ...model, line: clash, word: clash };
    }
    // Its Mate on it: the clash after its cross, then its face working, as in review.
    const clash = {
      flag: CHANGE_CARD_WORDS.clashes,
      said: CHANGE_CARD_WORDS.fixing(mate),
      working: true,
    } as const;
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
          said: CHANGE_CARD_WORDS.fixing(mate),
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
  // HQ hands an accepted version's clash to people: no Merge lands it, so Merge waits dimmed in its
  // seat and Ask ‹Mate› to change it is the way on; the clash said quietly, beside the colleague HQ
  // names. Elsewhere, a Draft's, or one its Mate is at other work on, the mark stands beside what
  // the card says.
  if (!repairs && process.at === "checked") {
    if (process.hold !== undefined || process.merging === true) return model;
    const named = (words: ChangeCardWords | undefined) =>
      words?.person === undefined
        ? { flag: CHANGE_CARD_WORDS.clashes }
        : { flag: CHANGE_CARD_WORDS.clashes, said: words.said, person: words.person };
    return {
      ...model,
      line: named(model.line),
      word: named(model.word),
      presses: model.presses.filter((press) => press.act === "ask-to-change"),
    };
  }
  return {
    ...model,
    line: { ...model.line, flag: CHANGE_CARD_WORDS.clashes },
    word: { ...model.word, flag: CHANGE_CARD_WORDS.clashes },
  };
}

/** The moments whose stop's press keeps its seat: Accept from the first request, then Merge. */
const SEATED: ReadonlySet<WorkProcess["at"]> = new Set<WorkProcess["at"]>([
  "planning",
  "building",
  "opening",
  "draft",
  "checking",
  "checked",
]);

/**
 * The stop's press in its seat (`ChangeCardModel.seat`) where nothing of the reader's stands there:
 * Accept dimmed from the first request, before any Draft, until it is the reader's to press; Merge
 * dimmed from the Accept on, while its Preview builds, until it can be pressed; either running in
 * place once pressed.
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
  if (!SEATED.has(process.at)) return undefined;
  if (presses.some(({ look }) => look !== "quiet")) return undefined;
  if (at > 1) return undefined;
  return { label: at === 0 ? CHANGE_CARD_WORDS.accept : CHANGE_CARD_WORDS.merge, pending: false };
}

/**
 * Where a move under way takes the card (`ChangeCardModel.toward`): the next stop from a press
 * running in its seat; Live from a release on its way. None while nothing moves it.
 */
function towardOf(
  process: WorkProcess,
  at: PathStop,
  seat: ChangeCardModel["seat"],
): PathStop | undefined {
  if (seat?.pending === true && at < 3) return (at + 1) as PathStop;
  if (
    process.at === "merged" &&
    process.release?.state === "running" &&
    process.outsideProduction !== true
  )
    return 3;
  return undefined;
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
      return own({ line: { flag: words.line }, word: { flag: words.word } });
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
 * A failed check, or a Merge that did not land: its cause first, after one cross, in plain words. Its Mate pushing to it again, it is fixing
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
  const failed =
    hold.merge === true
      ? CHANGE_CARD_WORDS.notMerged(hold.reason, hold.repo)
      : CHANGE_CARD_WORDS.failed(why, hold.repo);
  if (hold.failed && changing) {
    const fixing = CHANGE_CARD_WORDS.fixing(mate);
    return own(
      {
        line: { flag: failed.line, said: fixing, working: true },
        word: { flag: failed.word, said: fixing, working: true },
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
      line: { flag: failed.line, said: told, told: true },
      word: { flag: failed.word, said: told, told: true },
    });
  }
  return own(
    { line: { flag: failed.line }, word: { flag: failed.word } },
    !asked ? {} : { presses: cardHoldPresses(reader, hold) },
  );
}

/** What stops it short of its merge that is no failure: its words, and its press where the step is the reader's. */
function holdModel(
  base: CardState,
  hold: ProcessHold,
  reader: ProcessReader,
  cell: WorkCellId | undefined,
): CardState {
  const press = hold.press;
  const asked = press !== undefined && whoIsReader(hold.who, reader);
  // GitHub holds its merge: the reader's press frees it, beside what it needs; else whom it waits
  // for and the move that frees it, one sentence, as its sheet says it.
  if (cell === "C13") {
    const needs = CHANGE_CARD_WORDS.githubNeeded;
    const waits =
      asked || hold.who.kind === "mate" || hold.github === undefined
        ? needs
        : WAIT_FOR_GITHUB[hold.github];
    return {
      ...base,
      line: { said: waits },
      word: { said: needs },
      ...(asked ? { presses: cardHoldPresses(reader, hold) } : {}),
    };
  }
  // Main moved: one press, Update Preview leading toward In review, Update and merge under its ▾
  // toward Merged; its line says why.
  if (cell === "C10-main-moved") {
    const presses = asked
      ? cardHoldPresses(reader, hold)
          .map((offer) => ({
            ...offer,
            look: "primary" as const,
            toward: (offer.act === "update-merge" ? 2 : 1) as PathStop,
          }))
          .sort((a, b) => a.toward - b.toward)
      : NO_PRESSES;
    return {
      ...base,
      line: { said: CHANGE_CARD_WORDS.mainMoved },
      ...(presses.length === 0 ? {} : { presses }),
    };
  }
  return !asked
    ? base
    : {
        ...base,
        presses: cardHoldPresses(reader, hold),
      };
}
