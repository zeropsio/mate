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
import type { StageCheck, StageCheckPart } from "../activity/checkProgress.ts";
import { changePressWords } from "../applicationLadder.ts";
import { CHANGE_SITES_WORDS, placedSites, type ChangeSites } from "../changeSites.ts";
import { MAIN_PREVIEW_WORDS, type MainPreviewFailure } from "../mainPreview.ts";
import {
  CHECK_NOT_PASSED_WORD,
  CHECKING_WORD,
  PLACE_WORDS,
  PROCESS_PRESS_WORDS,
  STOP_WORDS,
  STOPPED_WORD,
} from "../phaseWords.ts";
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
import { cardStanding, crewNameOf, type WorkStanding } from "./workCard.ts";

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
  readonly said?: string | undefined;
  /** Its Mate works on it now: its face, working, leads `said`. */
  readonly working?: true | undefined;
  /** Who works on it, where it is not its Mate: a builder at its own piece. */
  readonly face?: ProcessMate | undefined;
  /** The colleague whose step it is now (`waitsFor`): their face leads `said`. */
  readonly person?: ProcessPerson | undefined;
  /** The version it goes out in or runs in, after `said`: dashed while it is not live yet. */
  readonly version?: { readonly tag: string; readonly next: boolean } | undefined;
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
  /** A meter only where it can move: several parts to count, or a usual time to pace one by. */
  readonly meter: boolean;
}

/** A stop's tooltip: what the phase is, where the work is, what happens and what it means. */
export interface PhaseTip {
  readonly stop: PathStop;
  readonly name: string;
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
   * Where it runs right now, part by part, each to open beside the chat or in a new tab
   * (`sitesNow`): its Draft, its preview's parts building from its Accept, once merged main's
   * preview, once released Production. Only a part that runs its code now opens.
   */
  readonly sites?: ChangeSites | undefined;
  /**
   * Who built it, named after the title: the crew whose work it is (`crewNameOf`), or the builder
   * whose own piece it carries.
   */
  readonly crewName?: string | undefined;
  readonly presses: ReadonlyArray<ChangeCardPress>;
  /** The folded row's one press, where the step is the reader's: the card's first, filled. */
  readonly rowPress?: ChangeCardPress | undefined;
  /** Its check, while it runs in the card. */
  readonly run?: ChangeCardRun | undefined;
  /** Stop is offered on the run. */
  readonly stoppable: boolean;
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
  /** How long the application's Preview check usually takes (`previewCheckUsualMs`); none unmeasured. */
  readonly checkUsualMs?: number | undefined;
  /** Its Mate's main's previews that did not build (`mainPreviewFailed`); none while all built. */
  readonly mainFailed?: MainPreviewFailure | undefined;
  /** Where it runs, part by part (`changeSitesOf`); none before its record and runs are read. */
  readonly sites?: ChangeSites | undefined;
  /** Production's doors (`productionSitesOf`), where it runs once released; none before read. */
  readonly productionSites?: ChangeSites | undefined;
  /**
   * The check its Mate runs on its stage before the Draft is ready (`draftStageCheck`), while it
   * runs: the card's run where HQ's own check runs none.
   */
  readonly stageCheck?: StageCheck | undefined;
}

const numbersOf = (drafts: ReadonlyArray<ProcessNamedDraft>): string =>
  drafts.map(({ number }) => `#${String(number)}`).join(", ");

/** A stage part's phase while its Mate checks it, in the words a build's steps use. */
const STAGE_PHASE_WORDS = {
  pending: "Waiting",
  build: "Building",
  deploy: "Deploying",
  health: "Checking it answers",
} as const;

export const CHANGE_CARD_WORDS = {
  openBeside: "Opens beside the chat",
  more: "More",
  /** Beside "<Mate> is changing it": goes down to the turn doing it. */
  latest: "Latest",
  stop: "Stop",
  happens: "What happens",
  means: "What it means",
  minimise: "Minimise",
  expand: "Expand",
  copyLink: "Copy link",
  /** The ··· item that opens Drop's confirmation, in Drop's own word. */
  drop: "Drop it…",
  /** Before its Mate saves it, the card's number stands as a dash. */
  unnumbered: "#–",
  merge: "Merge",
  /** Under the panel's running check; the chat card's compact check says none. */
  leaveRuns: "It goes on if you leave.",
  checkingLabel: CHECKING_WORD,
  /** A check of how its stage builds before the Draft is ready: HQ's, or its Mate's own before zcp's `previews-check`. */
  stageCheckLabel: "Checking its stage",
  /** One step of HQ's stage check (`describe`): its parts by name, counted, where there are several. */
  hqStageCheckStep: (part: string, index: number, total: number) =>
    total === 1
      ? "Checking its stage"
      : `Checking its stage · ${part} · ${String(index + 1)} of ${String(total)}`,
  /** One stage part's step while its Mate checks it: "webstage · Deploying". */
  stageCheckStep: (part: StageCheckPart) =>
    `${part.hostname} · ${STAGE_PHASE_WORDS[part.state === "pending" ? "pending" : part.phase]}`,
  /**
   * The check as the person names what it builds: the Preview, never one part's service; parts
   * by name, counted, only where there are several to tell apart. A recheck HQ started because a
   * repository's main moved says so in its place.
   */
  checkStep: (part: string, index: number, total: number, mainMoved?: string) =>
    total === 1
      ? mainMoved === undefined
        ? `Building the ${PLACE_WORDS.preview}`
        : `Checking again: other work reached ${mainMoved}`
      : `${mainMoved === undefined ? "Building" : "Checking again ·"} ${part} · ${String(index + 1)} of ${String(total)}`,
  changing: (mate: string) => ({ line: `${mate} is changing it.`, word: `${mate} is changing it` }),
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
  /** Before its Draft: not begun, its Mate making it, its Mate opening its Draft. */
  notStarted: { line: "Not started yet.", word: "Not started yet" },
  making: (mate: string) => ({ line: `${mate} is making it.`, word: `${mate} is making it` }),
  opening: (mate: string) => ({
    line: `${mate} is opening its Draft.`,
    word: `${mate} is opening its Draft`,
  }),
  /** Its check stopped by a press: the reader ("you"), a person by name, or nobody named. */
  checkStopped: (by: string | undefined) => ({
    line:
      by === undefined
        ? "Its check was stopped."
        : `${by === "you" ? "You" : by} stopped its check.`,
    word: STOPPED_WORD,
  }),
  /** Changed after an Accept: the reader's ("you"), a person's by name, or a rule's. */
  changedSinceAccept: (mate: string, by: string | undefined) => ({
    line: `${mate} changed it after ${by ?? "it was"} accepted.`,
    word: by === "you" ? "Changed after your Accept" : "Changed after its Accept",
  }),
  /** Its check failed: in which repository, where the Preview builds several, and why, where it says. */
  failed: (why: string | undefined, repo?: string) => {
    const head = repo === undefined ? "The check failed" : `The check failed in ${repo}`;
    const word = repo === undefined ? "Check failed" : `Check failed in ${repo}`;
    return {
      line: why === undefined ? `${head}.` : `${head}: ${why}.`,
      word: why === undefined ? word : `${word}: ${why}`,
    };
  },
  /** Failed, and its Mate took the notice: the cause, then who is on it. */
  /** Failed, and its Mate pushes to it again: the cause, then its face at work. */
  fixing: (mate: string) => ({
    line: `${mate} is fixing it.`,
    cause: "Check failed,",
    word: `${mate} is fixing it`,
  }),
  told: (mate: string) => ({
    line: `${mate} knows and is on it.`,
    cause: "Check failed,",
    word: `${mate} is on it`,
  }),
  waitsOn: ({ number }: ProcessNamedDraft) => ({
    line: `It passed its check, and can be merged once #${String(number)} is.`,
    word: `Waits for #${String(number)}`,
  }),
  /** Merged, where no next release is known yet. */
  merged: {
    line: "Added to the code. Your users get it with the next release.",
    word: "Goes out with the next release",
  },
  /**
   * Merged where the application has no Production yet: where it runs now, as its main's preview
   * stands (`onMainPreview`). Where that is not read, or it did not build, only that it was added:
   * a preview that did not build says so in its own note.
   */
  mergedNoProduction: {
    going: {
      line: `Added to the code. It's going onto ${PLACE_WORDS.main}.`,
      word: `Going onto ${PLACE_WORDS.main}`,
    },
    runs: {
      line: `Added to the code. It runs on ${PLACE_WORDS.main}.`,
      word: `On ${PLACE_WORDS.main}`,
    },
    added: { line: "Added to the code.", word: "Added to the code" },
  },
  /** Merged, before the version of the release that carries it. */
  goesOutIn: "Goes out in",
  /** Live, before the version it runs in. */
  live: { line: "Your users have it since", word: "Live since" },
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
  /** The ▾ beside the main Accept, and the head of its list. */
  howFar: (number: number) => `How far #${String(number)} goes`,
  /** Its rule stopped its automatic Accept: no failure, the Accepts stay the reader's. */
  ruleStopped: {
    line: "Its rule stopped the automatic Accept.",
    word: "Automatic Accept stopped",
  },
  tipTryAgain: "Lets its rule try the automatic Accept again",
} as const;

const NO_PRESSES: ReadonlyArray<ChangeCardPress> = [];

/** The places a change passes, its Draft's by its number. */
const placesOf = (number: number | undefined): ReadonlyArray<string> => [
  number === undefined ? PLACE_WORDS.draft : `${PLACE_WORDS.draft} #${String(number)}`,
  PLACE_WORDS.preview,
  "main",
  PLACE_WORDS.production,
];

/** Each stop's tooltip, the press that brings the work there named against where it stands. */
function phaseTips(
  process: WorkProcess,
  at: PathStop,
  facts: ChangeCardFacts,
  presses: ReadonlyArray<ChangeCardPress>,
): ReadonlyArray<PhaseTip> {
  const n = facts.number === undefined ? "it" : `#${String(facts.number)}`;
  const mate = process.mate.name;
  // Starting a sentence: a task nobody has taken yet is built by "a Mate".
  const Mate = `${mate.charAt(0).toUpperCase()}${mate.slice(1)}`;
  const places = placesOf(facts.number);
  const bringer = (stop: PathStop): string | undefined => {
    const press = presses.find((candidate) => candidate.toward === stop);
    return press === undefined ? undefined : `${press.label} takes ${n} here.`;
  };
  const foot = (stop: PathStop, otherwise: string): string =>
    stop < at
      ? `${n} has passed this stop.`
      : stop === at
        ? `${n} stands here now.`
        : (bringer(stop) ?? otherwise);
  return [
    {
      stop: 0,
      name: STOP_WORDS[0],
      head: `${Mate} builds it on its Draft.`,
      places,
      place: 0,
      happens: `${Mate} writes the code and runs it on its Draft, where you try every version.`,
      means: `Only people in ${facts.app} see it. Ask for a change and ${mate} makes a new version.`,
      foot: foot(0, `${n} stands here while ${mate} builds it.`),
    },
    {
      stop: 1,
      name: STOP_WORDS[1],
      head: "The version you accepted is checked.",
      places,
      place: 1,
      happens:
        "Accept takes this exact version and builds it on a Preview of its own, as Production would.",
      means: `Nothing changes for your users. If the check fails, the card says why and ${mate} can fix it.`,
      foot: foot(1, "Accept takes it here."),
    },
    {
      stop: 2,
      name: STOP_WORDS[2],
      head: "It is added to the code.",
      places,
      place: 2,
      happens: `Merge adds ${n} to main, the code every next version of ${facts.app} is built from.`,
      means: "Your users see nothing yet. It goes out with the next version you put live.",
      foot: foot(2, "Someone who may merge takes it here."),
    },
    {
      stop: 3,
      name: STOP_WORDS[3],
      head: "Your users have it.",
      places,
      place: 3,
      happens: `Putting a version live builds main on Production, at ${facts.app}'s own address.`,
      // Whether it has a Production is not known before its Draft: the tip says only what holds.
      means:
        facts.production === false
          ? `${facts.app} has no Production yet: it is set up the first time you put it live.`
          : `It goes out with the next version of ${facts.app} you put live.`,
      foot: foot(3, "Putting a version live takes it here, once it is merged."),
    },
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
  if (reader.asks === false) return presses;
  // A builder's piece is asked of its builder, in whose conversation its card stands.
  presses.push({
    act: "ask-to-change",
    label: PROCESS_PRESS_WORDS.askToChangeDraft((process.part?.builder ?? process.mate).name).label,
    look: "quiet",
    tip: CHANGE_CARD_WORDS.tipAsk(process.draft),
  });
  return presses;
}

type CardState = Omit<ChangeCardModel, "tips" | "rowPress" | "mateAtIt" | "mainFailed" | "sites">;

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
 * Where a merged change's main's previews stand with it, as their tiles mark them (`changeSites`):
 * one did not build; one is building it; all run it, awake or asleep; else unknown.
 */
function onMainPreview(sites: ChangeSites | undefined): "failed" | "going" | "runs" | undefined {
  const marks = sites?.changed.map(({ mark }) => mark) ?? [];
  if (marks.length === 0) return undefined;
  if (marks.includes("failed")) return "failed";
  if (marks.includes("busy")) return "going";
  return marks.every((mark) => mark === "running" || mark === "asleep") ? "runs" : undefined;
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

/** Long and short words of one state, said once each. */
const said = (line: string, word: string) => ({ line: { said: line }, word: { said: word } });

/** The card of a change at its moment, for this reader, with what its application offers. */
export function changeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: ChangeCardFacts,
): ChangeCardModel {
  const standing = cardStanding(process);
  const at = Math.min(3, Math.max(0, standing.stop - 1)) as PathStop;
  const crewName = crewNameOf(process) ?? process.part?.builder.name;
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
    ...(crewName === undefined ? {} : { crewName }),
    presses: NO_PRESSES,
    stoppable: false,
  };
  /** A state with its own words in place of the step's. */
  const own = (
    words: { readonly line?: ChangeCardWords; readonly word?: ChangeCardWords },
    extra: Partial<CardState> = {},
  ): CardState => {
    const { line: _line, word: _word, ...rest } = base;
    return { ...rest, ...words, ...extra };
  };
  const sites = sitesNow(process, facts);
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
        const words =
          process.at === "opening"
            ? CHANGE_CARD_WORDS.opening(mate)
            : CHANGE_CARD_WORDS.making(mate);
        return own(
          {
            line: { said: words.line, working: true },
            word: { said: words.word, working: true },
          },
          { pulse: true },
        );
      }
      case "draft": {
        if (process.hold !== undefined)
          return process.hold.failed
            ? failedModel(own, process.hold, reader, mate, process.changing === true)
            : holdModel(base, process.hold, reader);
        // Its Mate at it again outranks every Accept: nobody accepts what is still being changed.
        if (process.changing === true) {
          const words = CHANGE_CARD_WORDS.changing(mate);
          return own(
            {
              line: { said: words.line, working: true },
              word: { said: words.word, working: true },
            },
            { pulse: true },
          );
        }
        // HQ checks that its revision still builds on its stage: Accept waits for it.
        if (process.stageCheck !== undefined) {
          const { check, checkFrom, mayStop } = process.stageCheck;
          const total = check.length;
          const running = check.findIndex((part) => part.state !== "done");
          const steps = check.map((part, index) =>
            CHANGE_CARD_WORDS.hqStageCheckStep(part.name, index, total),
          );
          const index = running === -1 ? Math.max(0, total - 1) : running;
          const step = steps[index];
          return own(step === undefined ? {} : { word: { said: step } }, {
            run: {
              label: CHANGE_CARD_WORDS.stageCheckLabel,
              steps,
              at: index,
              ...(checkFrom === undefined ? {} : { startedAt: checkFrom }),
              meter: total > 1,
            },
            stoppable: mayStop === true,
          });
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
        const total = process.check.length;
        const running = process.check.findIndex((part) => part.state !== "done");
        const steps = process.check.map((part, index) =>
          CHANGE_CARD_WORDS.checkStep(part.name, index, total, process.mainMoved),
        );
        const index = running === -1 ? Math.max(0, total - 1) : running;
        const step = steps[index];
        // Its clock runs from the build that runs: a recheck's began long after its Accept.
        const from = process.checkFrom ?? process.accepted.at;
        // Its progress says it on the card; its folded row says the step it is on.
        return own(step === undefined ? {} : { word: { said: step } }, {
          run: {
            label: CHANGE_CARD_WORDS.checkingLabel,
            steps,
            at: index,
            ...(from === undefined ? {} : { startedAt: from }),
            ...(facts.checkUsualMs === undefined ? {} : { usualMs: facts.checkUsualMs }),
            meter: facts.checkUsualMs !== undefined || total > 1,
          },
          stoppable: true,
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
        if (!whoIsReader(process.merger, reader)) return waitingOn(base, process, reader);
        // Merge is the reader's: the press says it.
        return own(
          {},
          {
            presses: [
              {
                act: "merge",
                label: CHANGE_CARD_WORDS.merge,
                look: "primary",
                toward: 2,
                tip: process.mergeSays ?? CHANGE_CARD_WORDS.tipMerge,
              },
            ],
          },
        );
      }
      case "merged": {
        // No Production yet: no user gets it, and it runs where its Mate's main runs, once that
        // has built it.
        if (process.noProduction === true) {
          const stands = onMainPreview(sites);
          const words =
            CHANGE_CARD_WORDS.mergedNoProduction[
              stands === "going" || stands === "runs" ? stands : "added"
            ];
          return own(said(words.line, words.word), stands === "going" ? { pulse: true } : {});
        }
        // The release that carries it, named where the application's releases say it.
        if (process.release === undefined)
          return own(said(CHANGE_CARD_WORDS.merged.line, CHANGE_CARD_WORDS.merged.word));
        const version = { tag: process.release.tag, next: true };
        return own({
          line: { said: CHANGE_CARD_WORDS.goesOutIn, version },
          word: { said: CHANGE_CARD_WORDS.goesOutIn, version },
        });
      }
      case "live": {
        const version = { tag: process.live.tag, next: false };
        return own({
          line: { said: CHANGE_CARD_WORDS.live.line, version },
          word: { said: CHANGE_CARD_WORDS.live.word, version },
        });
      }
      default:
        return base;
    }
  })();
  const rowPress = model.presses.find((press) => press.look === "primary");
  const mainFailed = mainFailedLine(process, reader, facts.mainFailed);
  const run = model.run ?? stageCheckRun(facts.stageCheck);
  return {
    ...model,
    ...(run === undefined ? {} : { run }),
    ...(rowPress === undefined ? {} : { rowPress }),
    ...(mainFailed === undefined ? {} : { mainFailed }),
    ...(sites === undefined ? {} : { sites }),
    tips: phaseTips(process, at, facts, model.presses),
    mateAtIt: process.at === "draft" && process.changing === true && process.hold === undefined,
  };
}

/**
 * Its Mate's stage check as the card's run: one step per part, at the part it is on (the first
 * not yet passed), its clock from the check's start.
 */
function stageCheckRun(check: StageCheck | undefined): ChangeCardRun | undefined {
  if (check === undefined || check.parts.length === 0) return undefined;
  const steps = check.parts.map(CHANGE_CARD_WORDS.stageCheckStep);
  const running = check.parts.findIndex((part) => part.state !== "passed");
  return {
    label: CHANGE_CARD_WORDS.stageCheckLabel,
    steps,
    at: running === -1 ? steps.length - 1 : running,
    ...(check.startedAt === "" ? {} : { startedAt: check.startedAt }),
    meter: steps.length > 1,
  };
}

/**
 * Where it runs right now, the one answer its line and its tiles read: released, Production;
 * otherwise where its Mate's runs report says (`changeSites`: its Draft, its preview, or once
 * merged main's preview), and its preview to come from its Accept until that report names it.
 */
function sitesNow(process: WorkProcess, facts: ChangeCardFacts): ChangeSites | undefined {
  if (process.at === "live") return facts.productionSites;
  return facts.sites ?? previewToCome(process);
}

/**
 * Its preview, part by part, from its Accept until its Mate reports where it runs: each part its
 * check builds, building. Its tiles stand from the Accept on and only their state changes once the
 * report names them, so nothing pops in under its path when the check passes.
 */
function previewToCome(process: WorkProcess): ChangeSites | undefined {
  const names =
    process.at === "checking" && process.hold === undefined
      ? process.check.map(({ name }) => name)
      : process.at === "checked" && process.hold === undefined && process.merging !== true
        ? process.checkNames
        : undefined;
  if (names === undefined || names.length === 0) return undefined;
  return placedSites(
    "preview",
    names.map((name) => ({ key: name, name, mark: "busy", words: CHANGE_SITES_WORDS.building })),
    [],
  );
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
        line: { cause: failed.line, said: fixing.line, working: true },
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
      line: { cause: failed.line, said: told.line },
      word: { cause: told.cause, said: told.word },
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
