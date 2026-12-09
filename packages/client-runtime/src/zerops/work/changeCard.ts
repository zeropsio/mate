/**
 * A change's card under the newest Mate answer that changed it: which of its finite moments it
 * stands at and so how much room it takes (whole, one row, a receipt), where it stands on its path
 * (In progress · In review · Merged · Live), the one line that says it, its one main press with how
 * far each destination takes it, the quiet presses beside it, what it offers once merged, and each
 * stop's phase as its tooltip says it. One derivation over the moment `changeWorkProcess` stood and
 * the stop `cardStanding` gave it; the card draws this answer and decides nothing.
 */
import { elapsedWords } from "@t3tools/shared/timeWords";

import { changePressWords } from "../applicationLadder.ts";
import { PLACE_WORDS, PROCESS_PRESS_WORDS, PROCESS_STEP_WORDS, STOP_WORDS } from "../phaseWords.ts";
import {
  draftAcceptor,
  whoIsReader,
  type ProcessAct,
  type ProcessHold,
  type ProcessReader,
  type WorkProcess,
} from "./processSteps.ts";
import { cardStanding, crewNameOf } from "./workCard.ts";

/** A stop on the card's path, from 0: In progress, In review, Merged, Live. */
export type PathStop = 0 | 1 | 2 | 3;

/**
 * The card's finite set of moments (d_d8008640): each is drawn one way. A first version to see, the
 * Draft tuned version after version, its Mate making the next one, its check running, checked and
 * waiting on the reader, a failed check, the card moving on by itself toward a farther stop (a merge
 * or a release under way), merged, and live.
 */
export type ChangeCardMoment =
  | "first-version"
  | "iterating"
  | "making"
  | "checking"
  | "checked"
  | "waiting"
  | "failed"
  | "playing"
  | "merged"
  | "live";

/**
 * How much room the card takes, by whether the reader is on turn: the whole card for a first
 * version and where it waits on them, one row while they tune it or it runs by itself, a receipt
 * once live. The reader may always open a row or a receipt to the whole card by hand.
 */
export type ChangeCardSize = "full" | "row" | "receipt";

export const CHANGE_CARD_SIZE: Readonly<Record<ChangeCardMoment, ChangeCardSize>> = {
  "first-version": "full",
  iterating: "row",
  making: "row",
  checking: "row",
  checked: "full",
  waiting: "row",
  failed: "full",
  playing: "row",
  merged: "row",
  live: "receipt",
};

/** How far a press takes the card: its label, the last stop it moves through and what it does. */
export interface ChangeCardDestination {
  readonly act: ProcessAct;
  readonly label: string;
  /** The last stop it moves the card through: hovered, the path tints up to it. */
  readonly toward: PathStop;
  /** What it does, said where the line under the path stands while it is hovered. */
  readonly leads: string;
}

/**
 * The card's one main press: it moves the card one stop on, and its ▾ lists every destination HQ
 * offers from here, the nearest first (Accept, …and merge). It never remembers a farther choice.
 */
export interface ChangeCardPress {
  readonly destinations: ReadonlyArray<ChangeCardDestination>;
  /** It waits, and says why: its Mate is making a newer version. */
  readonly waits?: string | undefined;
}

/** A press beside the main one that moves the card nowhere. */
export interface ChangeCardQuiet {
  readonly act: ProcessAct;
  readonly label: string;
  /** Filled: the one thing to do here, where no press moves the card (Ask to fix it). */
  readonly primary?: true | undefined;
}

/**
 * What the card offers once merged, a quiet word each on one line: people may not want it, so it
 * never pushes; `open-release` opens the release that carries it.
 */
export interface ChangeCardOffer {
  readonly act: "put-live" | "release" | "open-release" | "stage";
  readonly label: string;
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
  readonly moment: ChangeCardMoment;
  readonly size: ChangeCardSize;
  readonly at: PathStop;
  /** Failed ink on its stop and number. */
  readonly failed: boolean;
  /** Work runs at its stop: the stop breathes. */
  readonly pulse: boolean;
  /** The one line that says where it stands, in plain words. */
  readonly line: string;
  /** The crew whose work it is, named after the title (`crewNameOf`). */
  readonly crewName?: string | undefined;
  readonly press?: ChangeCardPress | undefined;
  readonly quiet: ReadonlyArray<ChangeCardQuiet>;
  /** Its check runs: Stop is offered beside it. */
  readonly stoppable: boolean;
  /** The stop the card moves toward by itself: the band stays lit up to it. */
  readonly playing?: PathStop | undefined;
  readonly offers: ReadonlyArray<ChangeCardOffer>;
  /**
   * Which site its picture shows: its Draft's until accepted, and again where its check failed
   * (the Draft still runs), else its Preview's.
   */
  readonly shows: "draft" | "preview";
  readonly tips: ReadonlyArray<PhaseTip>;
}

/** What the reader may do once it is merged, as the application's Work and HQ's offers say. */
export interface ChangeCardFacts {
  readonly number: number;
  /** The application's name. */
  readonly app: string;
  /** The application has a Production. */
  readonly production: boolean;
  /** HQ offers the reader the next release (`releaseAction`): put-live sets Production up first. */
  readonly release?: "put-live" | "release" | undefined;
  /** HQ offers the reader a Stage the application lacks. */
  readonly stage: boolean;
  /**
   * An earlier answer of this conversation left this Draft already (`placeWork`): the version the
   * card stands under is not its first.
   */
  readonly again: boolean;
}

const inMain = (since: string | undefined): string =>
  `In main${since === undefined ? "" : ` since ${since}`}`;

export const CHANGE_CARD_WORDS = {
  open: (number: number) => `Open #${String(number)}: what changed, every version`,
  openBeside: "Opens beside the chat",
  more: "More",
  stop: "Stop",
  happens: "What happens",
  means: "What it means",
  expand: "Show the whole card",
  collapse: "Back to one line",
  howFar: (number: number) => `How far #${String(number)} goes`,
  copyLink: "Copy link",
  close: (number: number) => `Drop #${String(number)}…`,
  merge: "Merge",
  firstVersion: (app: string, mate: string) =>
    `Only people in ${app} can open it. Tell ${mate} what to change, or accept it when it is right.`,
  making: (mate: string) => `${mate} is making a new version`,
  acceptWaits: (mate: string) => `Accept waits for ${mate}'s new version`,
  checking: (step: string) => `${step} · it goes on if you leave`,
  checkStep: (part: string, index: number, total: number) =>
    total === 1
      ? `Checking ${part} on its Preview`
      : `Checking ${part} on its Preview · ${String(index + 1)} of ${String(total)}`,
  checked: (took: string | undefined) =>
    ["Checked: it works on its Preview, built as Production builds it", took]
      .filter(Boolean)
      .join(" · "),
  failed: (word: string) =>
    `${word.charAt(0).toUpperCase()}${word.slice(1)}. Your Draft still runs.`,
  merging: "Merging into main · it goes on if you leave",
  releasing: (tag: string) => `Putting ${tag} live · it goes on if you leave`,
  merged: (since: string | undefined) => `${inMain(since)} · your users see nothing yet`,
  /** Merged, and the release that carries it failed: the line says so, its offer opens it. */
  releaseFailed: (since: string | undefined) =>
    `${inMain(since)} · ${PROCESS_STEP_WORDS.releaseFailed}`,
  live: (tag: string, at: string | undefined) =>
    at === undefined ? `Live in ${tag}` : `Live in ${tag} · ${at}`,
  leadsAccept: "Builds this version on its Preview and checks it. Nothing else changes.",
  leadsAcceptNoMerge: "Builds this version on its Preview and checks it; then someone merges it.",
  leadsMerge:
    "Adds it to main, the code every next version is built from. Your users see nothing yet.",
  buildLog: "See the build log",
  putLive: (app: string) => `Put ${app} live…`,
  release: (tag: string) => `Put ${tag} live…`,
  stage: "Try it on a Stage…",
} as const;

const NO_QUIET: ReadonlyArray<ChangeCardQuiet> = [];
const NO_OFFERS: ReadonlyArray<ChangeCardOffer> = [];

/** The places a change passes, its Draft's by its number. */
const placesOf = (number: number): ReadonlyArray<string> => [
  `${PLACE_WORDS.draft} #${String(number)}`,
  PLACE_WORDS.preview,
  "main",
  PLACE_WORDS.production,
];

/** Each stop's tooltip, the press that brings the work there named against where it stands. */
function phaseTips(
  process: WorkProcess,
  at: PathStop,
  facts: ChangeCardFacts,
  destinations: ReadonlyArray<ChangeCardDestination>,
): ReadonlyArray<PhaseTip> {
  const n = `#${String(facts.number)}`;
  const mate = process.mate.name;
  const places = placesOf(facts.number);
  const bringer = (stop: PathStop): string | undefined => {
    const press = destinations.find((candidate) => candidate.toward === stop);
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
      head: `${mate} builds it on its Draft.`,
      places,
      place: 0,
      happens: `${mate} writes the code and runs it on Draft ${n}, where you try every version.`,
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
      head: "It is in your app's code.",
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
      happens: `Putting a version live builds main on Production, at ${facts.app}'s public address.`,
      means: facts.production
        ? `It goes out with the next version of ${facts.app} you put live.`
        : `${facts.app} has no Production yet: it is set up the first time you put it live.`,
      foot: foot(3, "Putting a version live takes it here, once it is merged."),
    },
  ];
}

/** How long a check took, where HQ recorded it. */
const tookWords = (ms: number | undefined): string | undefined =>
  ms === undefined ? undefined : elapsedWords(ms, { style: "clock", notation: "units" });

/**
 * The Accept a Draft offers the reader, nearest stop first whatever HQ's order (`draftAccepts`
 * words them): Accept moves it to In review, …and merge on to Merged. None where HQ offers the
 * reader no Accept.
 */
function draftPress(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  reader: ProcessReader,
): ChangeCardPress | undefined {
  const acceptor = draftAcceptor(process, reader);
  if (acceptor.kind !== "reader") return undefined;
  const merges = acceptor.accepts.some((offer) => offer.act === "accept-merge");
  const destinations = acceptor.accepts
    .map(({ act, label }): ChangeCardDestination =>
      act === "accept-draft"
        ? {
            act,
            label,
            toward: 1,
            leads: merges ? CHANGE_CARD_WORDS.leadsAccept : CHANGE_CARD_WORDS.leadsAcceptNoMerge,
          }
        : { act, label, toward: 2, leads: changePressWords("accept-merge").sentence ?? label },
    )
    .sort((a, b) => a.toward - b.toward);
  return { destinations };
}

/** Quiet beside a Draft's Accept: asking its Mate to change it, where the reader may accept it. */
function draftAsk(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  reader: ProcessReader,
): ReadonlyArray<ChangeCardQuiet> {
  return draftAcceptor(process, reader).kind === "reader"
    ? [
        {
          act: "ask-to-change",
          label: PROCESS_PRESS_WORDS.askToChangeDraft(process.mate.name).label,
        },
      ]
    : NO_QUIET;
}

/**
 * A Draft HQ stands failed, by its cell: its accepted version's check failed (D6) at In review;
 * its rule stopped its automatic Accept (D7) or it could not be built or prepared (D8) at In
 * progress, where it was never accepted. HQ's Accepts stay; the build log only where a build ran.
 */
function failedDraft(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  press: ChangeCardPress | undefined,
): Pick<ChangeCardModel, "at" | "quiet" | "press"> {
  const { cell, failedBuild } = process.step;
  const fix: ReadonlyArray<ChangeCardQuiet> =
    cell === "D7"
      ? process.mayTryAgain === true
        ? [{ act: "try-again", label: changePressWords("try-again").label }]
        : NO_QUIET
      : [
          {
            act: "ask-to-fix",
            label: PROCESS_PRESS_WORDS.askToFix(process.mate.name).label,
            ...(press === undefined ? { primary: true as const } : {}),
          },
        ];
  return {
    at: cell === "D6" ? 1 : 0,
    quiet: [...fix, ...(failedBuild === true ? [BUILD_LOG] : NO_QUIET)],
    ...(press === undefined ? {} : { press }),
  };
}

/** A hold stopping it short of its merge: failed, the reader's step, or someone else's wait. */
function holdMoment(
  hold: ProcessHold,
  reader: ProcessReader,
): { moment: ChangeCardMoment; quiet: ReadonlyArray<ChangeCardQuiet> } {
  const press =
    hold.press === undefined || !whoIsReader(hold.who, reader)
      ? NO_QUIET
      : [{ act: hold.press.act, label: hold.press.label, primary: true as const }];
  if (hold.failed) return { moment: "failed", quiet: [...press, BUILD_LOG] };
  return { moment: press.length > 0 ? "checked" : "waiting", quiet: press };
}

const BUILD_LOG: ChangeCardQuiet = { act: "open-log", label: CHANGE_CARD_WORDS.buildLog };

/** The card of a change at its moment, for this reader, with what its application offers. */
export function changeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: ChangeCardFacts,
): ChangeCardModel {
  const standing = cardStanding(process, reader);
  const crewName = crewNameOf(process);
  const mate = process.mate.name;
  const model = ((): Omit<ChangeCardModel, "size" | "tips" | "failed" | "crewName"> => {
    const base = {
      at: Math.min(3, Math.max(0, standing.stop - 1)) as PathStop,
      pulse: false,
      line: standing.word,
      quiet: NO_QUIET,
      stoppable: false,
      offers: NO_OFFERS,
      shows: "preview" as const,
    };
    switch (process.at) {
      case "draft": {
        const press = draftPress(process, reader);
        const draft = { ...base, at: 0 as const, shows: "draft" as const };
        if (process.step.tone === "failed")
          return {
            ...draft,
            moment: "failed",
            line: CHANGE_CARD_WORDS.failed(process.step.word),
            ...failedDraft(process, press),
          };
        const asked = { ...draft, quiet: draftAsk(process, reader) };
        if (process.step.readyDraft !== true)
          return {
            ...asked,
            moment: "making",
            pulse: true,
            line: CHANGE_CARD_WORDS.making(mate),
            ...(press === undefined
              ? {}
              : { press: { ...press, waits: CHANGE_CARD_WORDS.acceptWaits(mate) } }),
          };
        return facts.again
          ? { ...asked, moment: "iterating", press }
          : {
              ...asked,
              moment: "first-version",
              line: CHANGE_CARD_WORDS.firstVersion(facts.app, mate),
              press,
            };
      }
      case "planning":
      case "plan":
      case "building":
      case "opening":
        return {
          ...base,
          moment: "making",
          at: 0,
          pulse: true,
          line: CHANGE_CARD_WORDS.making(mate),
          shows: "draft",
        };
      case "checking": {
        if (process.hold !== undefined) {
          const held = holdMoment(process.hold, reader);
          return {
            ...base,
            at: 1,
            moment: held.moment,
            quiet: held.quiet,
            ...(held.moment === "failed"
              ? { line: CHANGE_CARD_WORDS.failed(process.hold.word), shows: "draft" as const }
              : { line: standing.word }),
          };
        }
        const total = process.check.length;
        const running = process.check.findIndex((part) => part.state !== "done");
        const part = process.check[running === -1 ? total - 1 : running];
        return {
          ...base,
          moment: "checking",
          at: 1,
          pulse: true,
          line: CHANGE_CARD_WORDS.checking(
            part === undefined
              ? standing.word
              : CHANGE_CARD_WORDS.checkStep(part.name, Math.max(0, running), total),
          ),
          stoppable: true,
        };
      }
      case "checked": {
        if (process.merging === true)
          return {
            ...base,
            moment: "playing",
            at: 1,
            pulse: true,
            playing: 2,
            line: CHANGE_CARD_WORDS.merging,
          };
        if (process.hold !== undefined) {
          const held = holdMoment(process.hold, reader);
          return {
            ...base,
            at: 1,
            moment: held.moment,
            quiet: held.quiet,
            ...(held.moment === "failed"
              ? { line: CHANGE_CARD_WORDS.failed(process.hold.word), shows: "draft" as const }
              : { line: standing.word }),
          };
        }
        const checked = {
          ...base,
          moment: "checked" as const,
          at: 1 as const,
          line: CHANGE_CARD_WORDS.checked(tookWords(process.checkTookMs)),
        };
        // Checked, it waits on someone else's Merge: one row, nobody's turn here.
        if (!whoIsReader(process.merger, reader))
          return { ...checked, moment: "waiting", line: standing.word };
        return {
          ...checked,
          press: {
            destinations: [
              {
                act: "merge",
                label: CHANGE_CARD_WORDS.merge,
                toward: 2,
                leads: process.mergeSays ?? CHANGE_CARD_WORDS.leadsMerge,
              },
            ],
          },
        };
      }
      case "merging":
        return {
          ...base,
          moment: "playing",
          at: 1,
          pulse: true,
          playing: 2,
          line: CHANGE_CARD_WORDS.merging,
        };
      case "merged": {
        const offers = mergedOffers(process, facts);
        const since = process.inMainAt === undefined ? undefined : reader.clock(process.inMainAt);
        if (process.release?.state === "running")
          return {
            ...base,
            moment: "playing",
            at: 2,
            pulse: true,
            playing: 3,
            line: CHANGE_CARD_WORDS.releasing(process.release.tag),
            offers,
          };
        return {
          ...base,
          moment: "merged",
          at: 2,
          line:
            process.release?.state === "failed"
              ? CHANGE_CARD_WORDS.releaseFailed(since)
              : CHANGE_CARD_WORDS.merged(since),
          offers,
        };
      }
      case "live":
        return {
          ...base,
          moment: "live",
          at: 3,
          line: CHANGE_CARD_WORDS.live(
            process.live.tag,
            process.live.at === undefined ? undefined : reader.clock(process.live.at),
          ),
        };
    }
  })();
  return {
    ...model,
    size: CHANGE_CARD_SIZE[model.moment],
    failed: model.moment === "failed",
    ...(crewName === undefined ? {} : { crewName }),
    tips: phaseTips(process, model.at, facts, model.press?.destinations ?? []),
  };
}

/**
 * Once merged: putting it live (Production set up first where there is none), else the release that
 * carries it, open to whoever reads it; and a Stage.
 */
function mergedOffers(
  process: Extract<WorkProcess, { readonly at: "merged" }>,
  facts: ChangeCardFacts,
): ReadonlyArray<ChangeCardOffer> {
  const offers: ChangeCardOffer[] = [];
  if (facts.release === "put-live")
    offers.push({ act: "put-live", label: CHANGE_CARD_WORDS.putLive(facts.app) });
  else if (process.release !== undefined) {
    const { tag, state } = process.release;
    offers.push(
      facts.release === "release" && state === "ready"
        ? { act: "release", label: CHANGE_CARD_WORDS.release(tag) }
        : { act: "open-release", label: PROCESS_PRESS_WORDS.openRelease(tag).label },
    );
  }
  if (facts.stage && process.stage === undefined)
    offers.push({ act: "stage", label: CHANGE_CARD_WORDS.stage });
  return offers;
}
