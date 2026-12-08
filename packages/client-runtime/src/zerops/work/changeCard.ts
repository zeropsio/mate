/**
 * A change's card under its Mate's answer in the chat: where it stands on its path (In progress ·
 * In review · Merged · Live), the line under the path, the reader's presses with how far each moves
 * it and what it does, its check while it runs, what it offers once merged, and each stop's phase
 * as its tooltip says it. One derivation over the moment `changeWorkProcess` stood and the stop
 * `workStanding` gave it; the card draws this answer and decides nothing.
 */
import { elapsedWords } from "@t3tools/shared/timeWords";

import { PLACE_WORDS, PROCESS_PRESS_WORDS, PROCESS_STEP_WORDS, STOP_WORDS } from "../phaseWords.ts";
import {
  draftAcceptor,
  whoIsReader,
  type ProcessAct,
  type ProcessReader,
  type WorkProcess,
} from "./processSteps.ts";
import { crewNameOf, workStanding, type WorkStanding } from "./workCard.ts";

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
  /** What the press does, said where the state line stands while it is hovered. */
  readonly leads?: string | undefined;
}

/** A check that runs in the card, part by part. */
export interface ChangeCardRun {
  readonly label: string;
  readonly steps: ReadonlyArray<string>;
  readonly at: number;
  /** When it began, where HQ says: its clock runs from there. */
  readonly startedAt?: string | undefined;
}

/** What the card offers once merged, as a quiet row each; `open-release` opens the release that carries it. */
export interface ChangeCardOffer {
  readonly act: "put-live" | "release" | "open-release" | "stage";
  readonly title: string;
  readonly line: string;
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
  /** The line under the path: where it stands. */
  readonly word: string;
  /** The crew whose work it is, named after the title (`crewNameOf`). */
  readonly crewName?: string | undefined;
  readonly presses: ReadonlyArray<ChangeCardPress>;
  /** Its check, while it runs in the card. */
  readonly run?: ChangeCardRun | undefined;
  /** Stop is offered on the run. */
  readonly stoppable: boolean;
  readonly offers: ReadonlyArray<ChangeCardOffer>;
  /** Which site its picture shows: its Draft's until accepted, then its Preview's. */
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
}

export const CHANGE_CARD_WORDS = {
  open: (number: number) => `Open #${String(number)}: what changed, every version`,
  openBeside: "Open beside",
  shownBeside: "Shown beside",
  more: "More",
  stop: "Stop",
  happens: "What happens",
  means: "What it means",
  minimise: "Minimise",
  expand: "Expand",
  copyLink: "Copy link",
  close: (number: number) => `Close #${String(number)}…`,
  draftShows: (number: number) => `Draft #${String(number)} · latest version`,
  previewShows: "Preview · accepted version",
  merge: "Merge",
  leaveRuns: "It goes on if you leave.",
  checkingLabel: (number: number) => `Checking #${String(number)}`,
  checkStep: (part: string, index: number, total: number) =>
    `Building ${part} on its Preview · ${String(index + 1)} of ${String(total)}`,
  checked: (number: number, took: string | undefined) =>
    [`Checked · #${String(number)} works on its Preview`, took].filter(Boolean).join(" · "),
  merged: (since: string | undefined) =>
    [
      `Merged · in main${since === undefined ? "" : ` since ${since}`}`,
      "your users see nothing yet",
    ].join(" · "),
  live: (tag: string) => `Live in ${tag}`,
  leadsAccept: "checks this exact version on a Preview of its own",
  leadsAcceptNoMerge:
    "checks this exact version on a Preview of its own; then someone who may merge adds it to main, told in Needs you",
  leadsAcceptMerge: "checks it, then adds it to main by itself",
  leadsMerge: (number: number) =>
    `adds #${String(number)} to main, the code every next version is built from`,
  putLive: (app: string) => `Put ${app} live…`,
  putLiveLine: (app: string) => `Sets up Production: ${app} at a public address, for your users.`,
  release: (tag: string) => `Put ${tag} live…`,
  releaseLine: "Builds what is merged on Production, for your users.",
  stage: "Try it on a Stage…",
  stageLine: "Optional: everything merged runs together at its own address first.",
} as const;

const NO_PRESSES: ReadonlyArray<ChangeCardPress> = [];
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
  presses: ReadonlyArray<ChangeCardPress>,
): ReadonlyArray<PhaseTip> {
  const n = `#${String(facts.number)}`;
  const mate = process.mate.name;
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
 * The Accepts a Draft offers the reader, in the words HQ's offers carry (`draftAccepts`): Accept
 * first, Accept and merge beside it where HQ offers it, then, quiet, asking its Mate to change it.
 */
function draftPresses(
  process: Extract<WorkProcess, { readonly at: "draft" }>,
  reader: ProcessReader,
): ReadonlyArray<ChangeCardPress> {
  const acceptor = draftAcceptor(process, reader);
  if (acceptor.kind !== "reader") return NO_PRESSES;
  const accept = acceptor.accepts.find((offer) => offer.act === "accept-draft");
  const merge = acceptor.accepts.find((offer) => offer.act === "accept-merge");
  const presses: ChangeCardPress[] = [];
  if (accept !== undefined)
    presses.push({
      act: "accept-draft",
      label: accept.label,
      look: "primary",
      toward: 1,
      leads:
        merge === undefined ? CHANGE_CARD_WORDS.leadsAcceptNoMerge : CHANGE_CARD_WORDS.leadsAccept,
    });
  if (merge !== undefined)
    presses.push({
      act: "accept-merge",
      label: merge.label,
      look: accept === undefined ? "primary" : "secondary",
      toward: 2,
      leads: CHANGE_CARD_WORDS.leadsAcceptMerge,
    });
  presses.push({
    act: "ask-to-change",
    label: PROCESS_PRESS_WORDS.askToChangeDraft(process.mate.name).label,
    look: "quiet",
  });
  return presses;
}

/** The card of a change at its moment, for this reader, with what its application offers. */
export function changeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: ChangeCardFacts,
): ChangeCardModel {
  const standing = workStanding(process, reader);
  const at = Math.min(3, Math.max(0, standing.stop - 1)) as PathStop;
  const crewName = crewNameOf(process);
  const base = {
    at,
    tone: standing.tone,
    pulse: standing.pulse,
    word: standing.word,
    ...(crewName === undefined ? {} : { crewName }),
    presses: NO_PRESSES,
    stoppable: false,
    offers: NO_OFFERS,
    shows: "preview" as const,
  };
  const model = ((): Omit<ChangeCardModel, "tips"> => {
    switch (process.at) {
      case "draft":
        return { ...base, shows: "draft", presses: draftPresses(process, reader) };
      case "checking": {
        if (process.hold !== undefined) return holdModel(base, process.hold, reader);
        const total = process.check.length;
        const running = process.check.findIndex((part) => part.state !== "done");
        return {
          ...base,
          run: {
            label: CHANGE_CARD_WORDS.checkingLabel(facts.number),
            steps: process.check.map((part, index) =>
              CHANGE_CARD_WORDS.checkStep(part.name, index, total),
            ),
            at: running === -1 ? Math.max(0, total - 1) : running,
            ...(process.accepted.at === undefined ? {} : { startedAt: process.accepted.at }),
          },
          stoppable: true,
        };
      }
      case "checked": {
        if (process.hold !== undefined) return holdModel(base, process.hold, reader);
        if (process.merging === true) return base;
        if (!whoIsReader(process.merger, reader)) return base;
        return {
          ...base,
          word: CHANGE_CARD_WORDS.checked(facts.number, tookWords(process.checkTookMs)),
          presses: [
            {
              act: "merge",
              label: CHANGE_CARD_WORDS.merge,
              look: "primary",
              toward: 2,
              leads: process.mergeSays ?? CHANGE_CARD_WORDS.leadsMerge(facts.number),
            },
          ],
        };
      }
      case "merged": {
        const offers = mergedOffers(process, facts);
        // A release under way says so where it stands; its row still opens it.
        if (process.release?.state === "running") return { ...base, offers };
        const since = process.inMainAt === undefined ? undefined : reader.clock(process.inMainAt);
        return { ...base, word: CHANGE_CARD_WORDS.merged(since), offers };
      }
      case "live":
        return { ...base, word: CHANGE_CARD_WORDS.live(process.live.tag) };
      default:
        return base;
    }
  })();
  return { ...model, tips: phaseTips(process, at, facts, model.presses) };
}

/** What stops it short of its merge: its words, and its press where the step is the reader's. */
function holdModel(
  base: Omit<ChangeCardModel, "tips">,
  hold: NonNullable<Extract<WorkProcess, { readonly at: "checking" }>["hold"]>,
  reader: ProcessReader,
): Omit<ChangeCardModel, "tips"> {
  const press = hold.press;
  return press === undefined || !whoIsReader(hold.who, reader)
    ? base
    : { ...base, presses: [{ act: press.act, label: press.label, look: "primary" }] };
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
    offers.push({
      act: "put-live",
      title: CHANGE_CARD_WORDS.putLive(facts.app),
      line: CHANGE_CARD_WORDS.putLiveLine(facts.app),
    });
  else if (process.release !== undefined) {
    const { tag, state } = process.release;
    offers.push(
      facts.release === "release" && state === "ready"
        ? {
            act: "release",
            title: CHANGE_CARD_WORDS.release(tag),
            line: CHANGE_CARD_WORDS.releaseLine,
          }
        : {
            act: "open-release",
            title: PROCESS_PRESS_WORDS.openRelease(tag).label,
            line: [
              PROCESS_STEP_WORDS.goesOut(tag),
              state === "failed" ? PROCESS_STEP_WORDS.releaseFailed : undefined,
            ]
              .filter(Boolean)
              .join(" · "),
          },
    );
  }
  if (facts.stage && process.stage === undefined)
    offers.push({
      act: "stage",
      title: CHANGE_CARD_WORDS.stage,
      line: CHANGE_CARD_WORDS.stageLine,
    });
  return offers;
}
