/**
 * A change's card: its stop, its one status, its presses and where it runs. One row per situation
 * (`changeNow`); a situation without a row does not compile. The view draws the answer, the folded
 * row says the same status short.
 */
import { listWords } from "@t3tools/shared/listWords";
import { DateTime } from "effect";
import { changePressWords } from "../applicationLadder.ts";
import { reasonLead } from "../changeNotices.ts";
import type { ChangeCardLinks } from "../changeSites.ts";
import { CREW_PROCESS_WORDS } from "../crew/phrases.ts";
import { mateOfflineWords, mateStoppedWords } from "../mateWord.ts";
import {
  CHECKING_WORD,
  LINK_WORDS,
  NOT_CHECKED_WORDS,
  PLACE_STATE_WORDS,
  setupMergedWhere,
  STOP_WORDS,
  WAITS_FOR_ANSWER,
  WORK_PHASE,
  WORK_PRESS_WORDS,
  type AppProduction,
  type WorkStop,
  PROCESS_STEP_WORDS as PROCESS_STEP,
} from "../phaseWords.ts";
import {
  changeNow,
  mainMovedWords,
  setupDrop,
  type ChangeNote,
  type ChangeNow,
  type ChangeTrouble,
} from "./changeNow.ts";
import { MERGE_ASK_WORDS, mergeAskOrder, type ProcessMergeAsk } from "./mergeAsk.ts";
import {
  FIRST_PRESS,
  releaseAfterMerge,
  releaserSaid,
  type MergedGateState,
} from "./mergedGate.ts";
import {
  draftAcceptor,
  holdPresses,
  holdsCardPresses,
  type ProcessAct,
  type ProcessMate,
  type ProcessNamedDraft,
  type ProcessPerson,
  mergeAsksNobody,
  mergeWord,
  processSteps,
  type ProcessReader,
  type WorkProcess,
} from "./processSteps.ts";

const MERGE = "Merge";
const REVIEW_RELEASE = "Review release…";

/** What the card's view says of its own, beside its status. */
export const CHANGE_CARD_WORDS = {
  openBeside: "Opens beside the chat",
  /** Over the parts of a Mate's merged app, after a turn's own in the list behind Open. */
  onMain: "Main",
  /**
   * In Open's tooltip, beside the address it is about, how long that address lasts: while the
   * change is open, and once merged until main runs it. Main's own stays, and says nothing.
   */
  lasts: { open: "Temporary, until it’s merged", merged: "Temporary, until main runs it" },
  more: "More",
  /** The quiet ask beside the press; its accessible name says whom it asks. */
  askToChange: "Ask to change",
  /** Once pressed, before the reader's message goes: what it says, or what sending it takes back. */
  sayWhat: "Say below what to change",
  takesBack: "Sending takes its Accept back",
  /** Who can merge it, where the reader cannot and one person can. */
  canMerge: (name: string) => `${name} can merge`,
  /** In the ···, while its check runs and HQ lets the reader stop it. */
  stopCheck: "Stop the check",
  minimise: "Minimise",
  expand: "Expand",
  copyLink: "Copy change link",
  /** The ··· item that opens Drop's confirmation, in Drop's own word. */
  drop: "Drop it…",
  /** What the number's seat says to a screen reader while no Draft numbers the work. */
  noDraft: "No Draft yet",
  /** Under the panel's running check; the chat card's compact check says none. */
  leaveRuns: "It goes on if you leave.",
  /** The ▾ beside a split press, and the head of its list: Accept options, Check again options. */
  howFar: (lead: string) => `${lead} options`,
  /** The ask to change it at Pull request: it also takes the change's Accept back. */
  tipAskBack: (number: number) =>
    `Takes back its Accept and aims your next message at #${String(number)}`,
  /** Live, before the version that brought it there; again, once a roll back took it out. */
  live: { line: "Live in", again: "Live again in", untagged: "Live" },
} as const;

/** A stop on the card's path, from 0: Draft, Pull request, main, Production. */
export type PathStop = 0 | 1 | 2 | 3;

export interface CardPress {
  readonly act: ProcessAct;
  readonly label: string;
  /** The stop the press takes it to: hovered, the path lights up to it. */
  readonly toward?: PathStop | undefined;
  /** Its one line under the ▾. */
  readonly does?: string | undefined;
  /** What it acts on, where its act alone does not say: a repository, a page on GitHub. */
  readonly target?: string | undefined;
  readonly url?: string | undefined;
  /** Whom an ask to merge asks; none, its press opens the list to pick from. */
  readonly people?: ReadonlyArray<string> | undefined;
}

/** The one status: what is wrong, who is on it or whom it waits for, how far it got. */
export interface CardStatus {
  readonly wrong?: string | undefined;
  /**
   * What is wrong, too long for the card's one line: whole under its path after the one cross, and
   * then nowhere else on the open card. `wrong` says it short where no room is for it.
   */
  readonly reason?: string | undefined;
  readonly who?:
    | { readonly face: ProcessMate | ProcessPerson; readonly at: "work" | "rest" | "asleep" }
    | undefined;
  readonly says?: string | undefined;
  /** The Drafts `says` names, each opening its own. */
  readonly drafts?: ReadonlyArray<ProcessNamedDraft> | undefined;
  /** A machine at it: a turning mark, a bar where a count or a usual time paces it, a clock. */
  readonly meter?:
    | {
        readonly done?: number;
        readonly total?: number;
        readonly usualMs?: number | undefined;
        readonly since?: string | undefined;
      }
    | undefined;
  /** Its folded row's words, only where the whole ones are too long for one. */
  readonly short?: { readonly wrong?: string; readonly says?: string } | undefined;
  /** What follows by itself, after the folded row's words: the open card's seat says it there. */
  readonly then?: string | undefined;
}

export interface ChangeCardModel {
  readonly now: ChangeNow;
  readonly stop: PathStop;
  /** Where its way ends: Production, and main for a design, which nothing runs. */
  readonly last: PathStop;
  /** The stop a move under way goes to. */
  readonly toward?: PathStop | undefined;
  /** Something moves here now: its stop turns, or its Mate stands there at work. */
  readonly moves: boolean;
  readonly status?: CardStatus | undefined;
  /**
   * What stands in the press's one seat: the reader's presses, the first the main one; the one just
   * pressed, running; what a machine does now (`runs`), said on the press it holds, a release's
   * still opening it; or, while the work waits on something else, its stop's own press (`held`),
   * dimmed. The seat is never empty from the first request until the merge lands, nor after it for a
   * reader who may release, so nothing on the card moves when a Draft opens, a check passes or a
   * merge lands; for any other reader it goes once, when HQ says the release is not theirs.
   */
  readonly press?:
    | { readonly running: string }
    | { readonly runs: string; readonly offers?: ReadonlyArray<CardPress> }
    | { readonly offers: ReadonlyArray<CardPress> }
    | { readonly held: string }
    | undefined;
  /** Whom the reader may ask to merge it, and who is asked: its presses beside the held Merge. */
  readonly mergeAsking?: ProcessMergeAsk | undefined;
  /** Merging it by hand before HQ does by itself, where HQ offers it: a row of its ···. */
  readonly mergeNow?: CardPress | undefined;
  /**
   * Its Mate can be asked to change it: the reader's next message says what. `held`, the ask keeps
   * its place from the first request to the merge while it cannot be pressed.
   */
  readonly reply: "free" | "held" | undefined;
  /** HQ offers the reader Stop on its open build: a row of its ···. */
  readonly mayStop: boolean;
  /** Where its own code runs, from its first copy until it is live: once merged, its Mate's main (`mergedCardLinks`). */
  readonly links?: Exclude<ChangeCardLinks, { readonly kind: "none" }> | undefined;
}

export interface CardFacts {
  readonly links?: ChangeCardLinks | undefined;
  readonly checkUsualMs?: number | undefined;
  readonly releaseGate?: MergedGateState | undefined;
  readonly appProduction?: AppProduction | undefined;
  /** One of its Mate's main's previews builds now, by its run's state (`mainPreviewBuilding`). */
  readonly mainBuilding?: true | undefined;
  /** The application's name, which its stops' tips say (`phaseTips`); none, the stops say nothing. */
  readonly app?: string | undefined;
  /** Who merged a change of the application last (HQ's `lastMerger`): offered first to be asked. */
  readonly lastMerger?: string | undefined;
}

/** What a situation draws. */
type Row = Pick<ChangeCardModel, "status" | "toward" | "press"> & { readonly moves?: true };
interface Reading {
  readonly work: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: CardFacts;
  readonly mate: ProcessMate;
}

const ROWS: {
  readonly [K in ChangeNow["is"]]: (
    now: Extract<ChangeNow, { readonly is: K }>,
    at: Reading,
  ) => Row;
} = {
  "not-started": () => ({ status: { says: "Not started yet" } }),
  making: (_, { mate }) => ({ moves: true, status: atWork(mate, "is making it") }),
  piece: ({ part }, { mate }) => {
    switch (part.check) {
      case "waiting":
        return part.asks === true
          ? {
              status: {
                who: { face: part.builder, at: "rest" },
                says: `${part.builder.name} asked something first`,
              },
            }
          : part.rests === undefined
            ? { moves: true, status: atWork(part.builder, "is building it") }
            : {
                status: {
                  who: { face: part.builder, at: "rest" },
                  says:
                    part.rests === "no-turn"
                      ? CREW_PROCESS_WORDS.pieceNextTurn
                      : `${part.builder.name} is building it`,
                },
              };
      case "running":
        return { moves: true, status: { says: `Its check runs on ${part.place}` } };
      case "failed":
        return { status: { wrong: `Its check on ${part.place} failed` } };
      case "done":
        return {
          moves: true,
          status: {
            says: `Built and checked. ${mate.name} opens its Draft`,
            short: { says: `${mate.name} opens its Draft` },
          },
        };
    }
  },
  pressed: ({ press }) =>
    press === "accept"
      ? { moves: true, toward: 1, press: { running: "Accepting…" } }
      : { moves: true, toward: 2, press: { running: "Merging…" } },
  "worked-on": ({ by, does, trouble }, at) => ({
    moves: true,
    status: wrong(
      trouble,
      at,
      by === undefined
        ? does === "fixing" || does === "busy"
          ? atWork(at.mate, does === "fixing" ? "is fixing it" : "is working")
          : // Its folded row says the Mate works, as its badge stands out; the card says on what.
            { ...atWork(at.mate, "is changing it"), short: { says: `${at.mate.name} is working` } }
        : { who: { face: by.lead ?? at.mate, at: "work" }, says: `${by.name} is working on it` },
    ),
  }),
  paused: ({ until, trouble }, at) => ({
    status: wrong(trouble, at, {
      who: { face: at.mate, at: "asleep" },
      says:
        until === null || until <= at.reader.now
          ? `${at.mate.name} resumes soon`
          : `${at.mate.name} resumes at ${at.reader.clock(DateTime.formatIso(DateTime.makeUnsafe(until)))}`,
    }),
  }),
  unfinished: ({ trouble }, at) => ({
    status: wrong(trouble, at, {
      says: `Waits for ${at.mate.name} to finish it`,
      short: { says: `Waits for ${at.mate.name}` },
    }),
  }),
  asks: ({ trouble }, at) => ({
    status: wrong(trouble, at, {
      who: { face: at.mate, at: "rest" },
      says: `${at.mate.name} ${saysWrong(trouble, at) ? "is asking" : WAITS_FOR_ANSWER}`,
    }),
  }),
  told: ({ taken, trouble }, at) => ({
    status: wrong(trouble, at, {
      who: { face: at.mate, at: "rest" },
      says: `${at.mate.name} ${
        saysWrong(trouble, at)
          ? taken
            ? "knows"
            : "hasn’t seen it"
          : taken
            ? "has been told"
            : "hasn’t seen it yet"
      }`,
    }),
  }),
  // Behind the last merge's build where one runs (zcp takes a build after a merge only then).
  queued: ({ since, merges }, { facts }) => ({
    moves: true,
    press: { runs: merges ? `${WAITS_ITS_TURN}, ${THEN_MERGES}` : WAITS_ITS_TURN },
    status: {
      ...(facts.mainBuilding === true ? { says: "The last merge builds first" } : {}),
      short: { says: WAITS_ITS_TURN },
      meter: { since },
    },
  }),
  "waits-for-mate": ({ merges }, { mate }) => {
    const [away, back] = mate.stopped
      ? [mateStoppedWords(mate.name), "start it and it checks this"]
      : [mateOfflineWords(mate.name), "checks it once it is back"];
    return {
      status: {
        says: `${away} · ${back}${merges ? `, ${THEN_MERGES}` : ""}`,
        short: { says: away },
      },
    };
  },
  retries: ({ at, merges }, { mate, reader }) => ({
    status: {
      says: `A preview didn’t answer${at === undefined ? "" : ` · ${mate.name} tries again at ${reader.clock(at)}`}${merges ? `, ${THEN_MERGES}` : ""}`,
      // Its row says the way on: what did not answer is the open card's to say.
      short: { says: merges ? "Tries again" : "A preview didn’t answer" },
    },
  }),
  checking: ({ parts, index, since, again, merges }, { facts }) => {
    const lead = again ? "Checking again" : CHECKING_WORD;
    const several = parts.length > 1;
    const runs =
      several && !again ? `${lead} ${String(index + 1)} of ${String(parts.length)}` : lead;
    // The parts by name only where no Open lists them.
    const named = parts.every(
      (name) =>
        facts.links?.kind !== "none" &&
        facts.links?.parts.some((part) => part.name === name) === true,
    );
    return {
      moves: true,
      // The seat of a phone holds no more beside its clock.
      press: { runs: merges ? `${again ? "Rechecks" : CHECKING_WORD}, ${THEN_MERGES}` : runs },
      status: {
        ...(several && !named ? { says: listWords(parts) } : {}),
        short: { says: runs },
        meter: { since, usualMs: facts.checkUsualMs },
      },
    };
  },
  yours: ({ hold, trouble, note }, at) => {
    const offers = hold === undefined ? offersOf(at) : holdOffers(at, hold);
    return {
      status: wrong(trouble, at, note === undefined ? {} : noteOf(note, at)),
      ...(offers.length === 0 ? {} : { press: { offers } }),
    };
  },
  "waits-for": ({ who, trouble, note }, at) => {
    const wait = noteOf(
      typeof who !== "string" && "number" in who
        ? { is: "waits-for", draft: who }
        : { is: "turn", who },
      at,
    );
    if (note === undefined) return { status: wrong(trouble, at, wait) };
    const ended = noteOf(note, at);
    return {
      status: wrong(trouble, at, {
        ...wait,
        ...ended,
        says: [wait.says, ended.says].join(". "),
      }),
    };
  },
  // Nobody asked yet, the press beside its Merge says it all: no line repeats it.
  "merge-ask": ({ ask: { asked }, trouble }, at) => ({
    status: wrong(
      trouble,
      at,
      asked.length === 0
        ? {}
        : {
            ...(asked[0] === undefined || asked.length > 1
              ? {}
              : { who: { face: asked[0], at: "rest" as const } }),
            says: MERGE_ASK_WORDS.waits(asked.map(({ name }) => name)),
          },
    ),
  }),
  // What is to be done on GitHub is its sheet's to say (`WAIT_FOR_GITHUB`).
  github: ({ hold }) => ({
    status: {
      says:
        hold.github === undefined || hold.who.kind === "mate"
          ? NEEDS_GITHUB
          : `${NEEDS_GITHUB} · ask an Owner`,
      short: { says: NEEDS_GITHUB },
    },
  }),
  said: ({ words, trouble, runs }, at) => ({
    ...(runs === true ? { moves: true as const } : {}),
    status: wrong(trouble, at, { says: words }),
  }),
  releasing: ({ tag, done, total }) => {
    const runs =
      tag === undefined ? PLACE_STATE_WORDS.releasing : `${PLACE_STATE_WORDS.releasing} ${tag}`;
    return {
      moves: true,
      toward: 3,
      status: {
        short: { says: runs },
        meter: total === undefined || total === 0 ? {} : { done: done ?? 0, total },
      },
      // Anyone may watch it: its sheet follows the release.
      press: { runs, offers: [{ act: "open-release", label: "Open release" }] },
    };
  },
  "release-failed": ({ tag }, at) => ({
    status: { wrong: `${tag ?? "Its release"} didn’t go live` },
    ...releasePress(at),
  }),
  "stage-failed": (_, at) => ({ status: { wrong: "Stage didn’t build" }, ...releasePress(at) }),
  "merged-setup": (_, at) =>
    onMain(at) ?? {
      status: {
        says:
          at.work.design === true
            ? "Merged"
            : (setupMergedWhere(at.facts.appProduction, at.work.setupVerdict, true) ?? "Merged"),
      },
    },
  // Which release it goes out in is that release's to say, one press away: the card says who can
  // make it where the reader cannot, and the release itself only while nothing offers it.
  "goes-live": ({ tag, others }, at) => {
    const who = at.facts.releaseGate === undefined ? null : releaserSaid(at.facts.releaseGate);
    const press = releasePress(at);
    const main = onMain(at);
    if (press.press !== undefined) return { ...main, ...press };
    return main ?? { status: { says: who ?? LINK_WORDS.inRelease(tag, others) } };
  },
  "goes-out-elsewhere": (_, at) =>
    onMain(at) ?? {
      status: {
        says: at.facts.appProduction === "moved" ? LINK_WORDS.moved : LINK_WORDS.outside,
      },
    },
  live: ({ tag, again }) => ({
    status: {
      says:
        tag === undefined
          ? CHANGE_CARD_WORDS.live.untagged
          : `${again ? CHANGE_CARD_WORDS.live.again : CHANGE_CARD_WORDS.live.line} ${tag}`,
    },
  }),
};

/** The card of a change for this reader. */
export function changeCard(
  work: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts = {},
): ChangeCardModel {
  const now = changeNow(work, reader);
  // One row per situation: the row of `now.is` takes exactly that situation.
  const row = (ROWS[now.is] as (now: ChangeNow, at: Reading) => Row)(now, {
    work,
    reader,
    facts,
    mate: work.mate,
  });
  const stop = stopOf(work);
  // HQ merges it by itself, now or once its check passes: its folded row, which holds no seat, says it.
  const mergesAfter =
    ("merges" in now && now.merges) ||
    (work.mergesItself === true && (now.is === "said" || now.is === "waits-for"));
  const status =
    mergesAfter && row.status !== undefined && row.status.wrong === undefined
      ? { ...row.status, then: THEN_MERGES }
      : row.status;
  const press = row.press ?? heldPress(work, now, stop, facts);
  return {
    now,
    stop,
    last: work.design === true ? 2 : 3,
    moves: row.moves === true,
    ...(row.toward === undefined ? {} : { toward: row.toward }),
    ...(status === undefined || Object.values(status).every((part) => part === undefined)
      ? {}
      : { status }),
    ...(press === undefined ? {} : { press }),
    ...(now.is === "merge-ask"
      ? {
          mergeAsking: { ...now.ask, choices: mergeAskOrder(now.ask.choices, facts.lastMerger) },
        }
      : {}),
    ...mergeNowOf(work, now, facts),
    reply: replyOf(now, work, reader, row.press),
    mayStop: work.at === "checking" && work.mayStop === true,
    ...(work.at === "live" || facts.links?.kind === "none"
      ? {}
      : facts.links === undefined
        ? {}
        : { links: facts.links }),
  };
}

/**
 * Whether the card asks its Mate to change it, beside the press in the seat: only where HQ offers its
 * Send back, the reader can write to the Mate and no crew's run works in it (its owner tells the
 * crew). On a Draft, beside an Accept that is theirs or where a clash
 * leaves them none; once accepted, all the way to its merge. Held before the first Draft, while the
 * Mate is at it and while it repairs its clash by itself, so no press beside it moves. Never beside
 * the press that asks the Mate to fix it.
 */
function replyOf(
  now: ChangeNow,
  work: WorkProcess,
  reader: ProcessReader,
  press: Row["press"],
): ChangeCardModel["reply"] {
  if (reader.asks === false || work.crew?.run !== undefined) return undefined;
  if (work.at === "planning" || work.at === "building" || work.at === "opening") return "held";
  // Accepted to merge by itself, HQ takes no ask from its author, the one it takes any from: from the
  // press until that check is over its place stands held.
  if (work.maySendBack !== true)
    return (now.is === "pressed" && now.press === "accept") ||
      (work.at === "checking" && work.owner.id === reader.person.id)
      ? "held"
      : undefined;
  if (work.at !== "draft" && work.at !== "checking" && work.at !== "checked") return undefined;
  const asks =
    press !== undefined &&
    "offers" in press &&
    press.offers?.some(({ act }) => act === "ask-to-fix" || act === "ask-to-change") === true;
  if (asks) return undefined;
  if (work.at !== "draft") return repairsMerge(now) ? "held" : "free";
  return now.is === "yours" &&
    now.hold === undefined &&
    (press !== undefined || now.trouble?.is === "clash")
    ? "free"
    : "held";
}

/**
 * Its Mate repairs by itself what stopped its merge, a clash with main or a check HQ keeps its merge
 * for: sent back now, it would lose its Accept under the repair.
 */
const repairsMerge = (now: ChangeNow): boolean =>
  (now.is === "asks" || (now.is === "worked-on" && now.does === "fixing")) &&
  (now.trouble?.is === "clash" ||
    (now.trouble?.is === "not-merged" && now.trouble.onceFixed === true));

/** Merge by hand while `mergeAsksNobody`: only where HQ offers it, and never in the seat. */
const mergeNowOf = (
  work: WorkProcess,
  now: ChangeNow,
  facts: CardFacts,
): Pick<ChangeCardModel, "mergeNow"> =>
  (work.at === "checked" || work.at === "setup") &&
  mergeAsksNobody(work) &&
  work.mayMerge === true &&
  now.is !== "pressed"
    ? { mergeNow: { ...mergeOffer(work, facts), label: PROCESS_STEP.mergeNow } }
    : {};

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
 * The stop's press while it is nobody's here to press: Accept at Draft, Merge at Pull request, and
 * the release's review for the moment after a merge in which HQ has not said what its release
 * carries. Once HQ has said, the reader has a press or none: nothing dimmed stands there for good.
 */
function heldPress(
  work: WorkProcess,
  now: ChangeNow,
  stop: PathStop,
  { releaseGate: gate }: CardFacts,
): ChangeCardModel["press"] {
  if (work.at === "merged")
    return releaseUnread(work) && gateUnsaid(gate) ? { held: REVIEW_RELEASE } : undefined;
  if (!(SEATED.has(work.at) || work.mergesItself === true) || stop > 1) return undefined;
  if (stop === 0) return { held: WORK_PRESS_WORDS.accept };
  return { held: mergeWord(work, "trouble" in now && now.trouble !== undefined) };
}

/** HQ stands it merged and has not read what its next release carries. */
const releaseUnread = (work: Extract<WorkProcess, { at: "merged" }>): boolean =>
  work.setup !== true &&
  work.design !== true &&
  work.outsideProduction !== true &&
  work.release?.state === "ready" &&
  work.release.tag === undefined;

/** The gate says nothing of this merge yet: none read, or what stood before it. */
const gateUnsaid = (gate: CardFacts["releaseGate"]): boolean =>
  gate === undefined ||
  gate.g === "unread" ||
  gate.g === "released" ||
  gate.g === "nothing" ||
  gate.g === "failed";

/** What a machine moves, as the press or the progress row that draws it: a check or a release. */
export interface ChangeCardRun {
  readonly label: string;
  readonly steps: ReadonlyArray<string>;
  readonly at: number;
  /** When it began, where HQ says: its clock runs from there. */
  readonly startedAt?: string | undefined;
  /** How long it usually takes: the bar's pace. */
  readonly usualMs?: number | undefined;
  /** A bar, where a usual time paces it or its steps are counted. */
  readonly meter: boolean;
}

/** A check nothing moves now: its row has words and no meter. */
const STILL_CHECKS: ReadonlySet<ChangeNow["is"]> = new Set(["retries", "waits-for-mate"]);

/** The card's status as a progress row: what a machine moves, and a check that waits with nothing moving. */
export function cardRun({ now, status, press }: ChangeCardModel): ChangeCardRun | undefined {
  const { meter } = status ?? {};
  const says =
    press !== undefined && "runs" in press
      ? [press.runs, status?.says].filter((part) => part !== undefined).join(" · ")
      : status?.says;
  if (says === undefined || (meter === undefined && !STILL_CHECKS.has(now.is))) return undefined;
  const [at, total] =
    now.is === "checking"
      ? [now.index, Math.max(1, now.parts.length)]
      : [meter?.done ?? 0, meter?.total ?? 1];
  return {
    label: now.is === "releasing" ? PLACE_STATE_WORDS.releasing : CHECKING_WORD,
    steps: Array.from({ length: total }, () => says),
    at: Math.min(at, total - 1),
    ...(meter?.since === undefined ? {} : { startedAt: meter.since }),
    ...(meter?.usualMs === undefined ? {} : { usualMs: meter.usualMs }),
    meter: meter?.usualMs !== undefined || meter?.total !== undefined,
  };
}

/** Where a stop stands against the work: passed, the one it stands at, or ahead, not reached. */
export type PhaseStanding = "passed" | "here" | "ahead";

/** Where `stop` stands against `at`, the stop the work stands at (-1: before anyone has it). */
const phaseStanding = (stop: PathStop, at: PathStop | -1): PhaseStanding =>
  stop < at ? "passed" : stop === at ? "here" : "ahead";

/** A stop's tip on the path: what the stop is, hovered or tapped. */
export interface PhaseTip {
  readonly stop: PathStop;
  readonly name: string;
  /** Where it stands against the work: its mark and its words say the same (`phaseStanding`). */
  readonly standing: PhaseStanding;
  /** What the stop is for the work, in the tense its standing gives: done, now, or still to come. */
  readonly head: string;
  /** What happens at this stop, and what it means for the people using the app. */
  readonly line: string;
  /** For a stop ahead, which press brings the work here; none for one it reached. */
  readonly foot: string | undefined;
}

/**
 * Each stop's tip: its name, what it is for the work in the tense of its standing (a stop the work
 * passed says what was done, the one it stands at what holds now, one ahead what will happen, never
 * as if it were done), one line of what happens there, and for a stop ahead the press that brings
 * the work there, named against where it stands. Where the work stands the path itself says.
 */
export function phaseTips(
  process: Pick<WorkProcess, "mate" | "setup" | "design" | "setupVerdict">,
  at: PathStop | -1,
  facts: {
    readonly number: number | undefined;
    readonly app: string;
    /** Main builds what was merged into it: its stop turns. */
    readonly mainBuilds?: boolean | undefined;
  } & Pick<CardFacts, "appProduction" | "releaseGate">,
  presses: ReadonlyArray<CardPress>,
): ReadonlyArray<PhaseTip> {
  const { app, appProduction } = facts;
  const n = facts.number === undefined ? "it" : `#${String(facts.number)}`;
  const mate = process.mate.name;
  // Starting a sentence: a task nobody has taken yet is built by "a Mate".
  const Mate = `${mate.charAt(0).toUpperCase()}${mate.slice(1)}`;
  const N = `${n.charAt(0).toUpperCase()}${n.slice(1)}`;
  const bringer = (stop: PathStop): string | undefined => {
    const press = presses.find((candidate) => candidate.toward === stop);
    return press === undefined ? undefined : `${press.label} takes ${n} here.`;
  };
  const tip = (
    stop: PathStop,
    heads: Record<PhaseStanding, string>,
    line: string,
    otherwise: string | undefined,
  ): PhaseTip => {
    const standing = phaseStanding(stop, at);
    return {
      stop,
      name: STOP_WORDS[stop],
      standing,
      head: heads[standing],
      line,
      foot: standing === "ahead" ? (bringer(stop) ?? otherwise) : undefined,
    };
  };
  // Production: one a release builds, none yet, one that runs outside Mate or one that moved away.
  const goesLive = (setup: boolean): PhaseTip => {
    if (appProduction === "outside" || appProduction === "moved")
      return tip(
        3,
        {
          passed: "Your users have it.",
          here: "Your users have it.",
          ahead: `${appProduction === "moved" ? LINK_WORDS.moved : LINK_WORDS.outside}.`,
        },
        appProduction === "moved" ? LINK_WORDS.movedWhy : LINK_WORDS.outsideWhy,
        undefined,
      );
    const none = appProduction === "none";
    return tip(
      3,
      {
        // The last stop: nothing passes it.
        passed: setup ? "Production has it." : "Your users have it.",
        here: setup ? "Production has it." : "Your users have it.",
        ahead: none
          ? `Goes live once ${app} has a Production.`
          : "Goes live with the next release.",
      },
      none
        ? `${app} has no Production yet: it is set up the first time you put it live.`
        : setup
          ? "Putting a version live builds Production with these setup files."
          : `Putting a version live builds main on Production, at ${app}'s own address.`,
      phaseStanding(2, at) === "ahead"
        ? (releaseAfterMerge(facts.releaseGate) ??
            "Putting a version live takes it here, once it is merged.")
        : "Putting a version live takes it here.",
    );
  };
  if (process.design === true)
    // A design's own change is drawn before it is one, and nothing runs it: HQ merges it by itself.
    return [
      tip(
        0,
        { passed: "It was drawn.", here: "It is drawn.", ahead: "It is drawn." },
        "A design saves by itself as it is drawn. It is on its way once somebody presses Merge on its canvas.",
        undefined,
      ),
      tip(
        1,
        {
          passed: "It was ready to merge.",
          here: "It is ready to merge.",
          ahead: "Ready to merge once nothing blocks it.",
        },
        "A design merges by itself: it changes nothing that runs.",
        undefined,
      ),
      tip(
        2,
        { passed: "It was merged.", here: "It is merged.", ahead: "Not merged yet." },
        "The merged code holds the design, for every Mate of the project.",
        undefined,
      ),
    ];
  if (process.setup === true)
    // A setup change passes no Draft and no Preview: its Mate changes the setup files on its
    // branch; HQ merges it by itself unless it changes how Stage or Production is built or takes a service out, which a
    // person merges; merged, Stage is built again from main; Production gets it with its next
    // release.
    return [
      tip(
        0,
        {
          passed: `${Mate} changed its setup files.`,
          here: `${Mate} changes its setup files.`,
          ahead: `${Mate} changes its setup files.`,
        },
        `${Mate} writes the setup files that say how Stage and Production are built. Nothing is built from them until they are merged.`,
        `${N} stands here while ${mate} works on it.`,
      ),
      tip(
        1,
        {
          passed: "It was ready to merge.",
          here: "It is ready to merge.",
          ahead: "Ready to merge once nothing blocks it.",
        },
        "Its setup files are checked, and if they are valid and merge cleanly, it merges by itself unless it changes how Stage or Production is built or takes a service out of the setup: then someone who may merge it does.",
        "It comes here once its setup files are valid.",
      ),
      tip(
        2,
        { passed: "It was merged.", here: "It is merged.", ahead: "Not merged yet." },
        setupMergedWhere(appProduction, process.setupVerdict) ?? "Merged",
        "It comes here by itself, or once someone who may merge it does.",
      ),
      goesLive(true),
    ];
  return [
    tip(
      0,
      {
        passed: `${Mate} built it on its Draft.`,
        here: `${Mate} builds it on its Draft.`,
        ahead: `${Mate} builds it on a Draft once it starts.`,
      },
      `${Mate} writes the code and runs it on its Draft, its own copy of ${app}, where you try every version and ask for changes in the chat.`,
      `${N} stands here while ${mate} builds it.`,
    ),
    tip(
      1,
      {
        passed: "The version you accepted was checked.",
        here: "The version you accepted is checked.",
        ahead: "Checked once you accept a version.",
      },
      "Accept takes this exact version and builds it on a Preview of its own, as Production would. Nothing changes for your users; a failed check says why on the card.",
      "Accept takes it here.",
    ),
    tip(
      2,
      {
        passed: "It was merged into main.",
        here:
          facts.mainBuilds === true
            ? "It is merged into main, and main is building."
            : "It is merged into main.",
        ahead: "Merged into main once someone merges it.",
      },
      `Merge adds ${n} to main, the code every next version of ${app} is built from. Your users get it with the next version you put live.`,
      "Someone who may merge takes it here.",
    ),
    goesLive(false),
  ];
}

/** The path's stop for a Work stop: Backlog has none of its own, a change stands at least in progress. */
export function pathStopOf(stop: WorkStop): PathStop {
  return Math.min(3, Math.max(0, stop - 1)) as PathStop;
}

/**
 * Whether its sheet stands HQ's Send back under its steps for the reader: only where the work offers
 * it, no crew's run works in it (its owner tells the crew), and the sheet does not draw its card's
 * ask to change it, which sends it back with their words. The sheet draws the card's presses only
 * on a step that holds them (`holdsCardPresses`): while a check runs, or while somebody the reader
 * may not ask is to merge, Send back is its one way back; with its foot (`footed`), the ask stands
 * there in every step. Neither stands while its Mate repairs what stopped its merge (`repairsMerge`).
 */
export function sheetSendsBack(
  process: WorkProcess,
  reader: ProcessReader,
  footed = false,
): boolean {
  if (process.maySendBack !== true || process.crew?.run !== undefined) return false;
  const { now, reply } = changeCard(process, reader);
  if (repairsMerge(now)) return false;
  return !(
    reply === "free" &&
    (footed || processSteps(process, reader, { sheet: true }).steps.some(holdsCardPresses))
  );
}

const stopOf = (work: WorkProcess): PathStop =>
  "step" in work ? pathStopOf(WORK_PHASE[work.step.state]) : 0;

const atWork = (face: ProcessMate, does: string): CardStatus => ({
  who: { face, at: "work" },
  says: `${face.name} ${does}`,
});

const THEN_MERGES = "then merges";
const WAITS_ITS_TURN = "Waits its turn";
const NEEDS_GITHUB = "Needs GitHub";
const CHECK_FAILED = "Check failed";
/** How many letters the card's one line holds: a longer reason stands whole under it. */
export const LINE_HOLDS = 44;

/**
 * Merged, and its Mate's main does not run it yet: its stop turns, which says it whole. One that did
 * not build is said in words.
 */
function onMain({ facts: { links } }: Reading): Row | undefined {
  if (links === undefined || links.kind === "none" || links.main === undefined) return undefined;
  return links.main === "failed" ? { status: { wrong: "Main didn’t build" } } : { moves: true };
}

/**
 * The one status: what is wrong after its cross, then who is on it or what is said beside it. A clash
 * with words beside it is named by its word alone: both stand on one line.
 */
function wrong(trouble: ChangeTrouble | undefined, at: Reading, said: CardStatus): CardStatus {
  if (trouble === undefined) return said;
  const { whole, lead } = wrongWords(trouble, at.facts.links);
  const beside = said.says !== undefined && said.who?.at !== "work";
  const reason =
    whole === undefined || whole.length <= LINE_HOLDS
      ? undefined
      : trouble.is === "failed" && trouble.word !== undefined
        ? `${trouble.word}. ${whole}`
        : whole;
  const line =
    reason !== undefined
      ? trouble.is === "failed"
        ? (trouble.word ?? CHECK_FAILED)
        : lead
      : beside && trouble.is === "clash"
        ? lead
        : whole;
  const short = { ...(lead === undefined ? {} : { wrong: lead }), ...said.short };
  return {
    ...said,
    ...(line === undefined ? {} : { wrong: line }),
    ...(reason === undefined ? {} : { reason }),
    ...(Object.keys(short).length === 0 ? {} : { short }),
  };
}

/** Whether the line names what is wrong itself, and what is said beside it can be shorter. */
const saysWrong = (trouble: ChangeTrouble | undefined, at: Reading): boolean =>
  trouble !== undefined && wrongWords(trouble, at.facts.links).whole !== undefined;

/**
 * The reason whole, and its lead where the whole is too long for a folded row. A part that did not
 * build, with no more said of why, is named: its Open only marks that one did not.
 */
function wrongWords(
  trouble: ChangeTrouble,
  links: ChangeCardLinks | undefined,
): { readonly whole?: string; readonly lead?: string | undefined } {
  switch (trouble.is) {
    case "clash":
      return {
        whole:
          trouble.repo === undefined ? "Clashes with merged code" : `Clashes in ${trouble.repo}`,
        lead: trouble.repo === undefined ? "Clashes" : `Clashes in ${trouble.repo}`,
      };
    case "not-merged":
      // Its merge still stands: what stopped it is said, never that it did not merge.
      if (trouble.onceFixed === true && trouble.why !== undefined) {
        const why = trouble.why.replace(/\.$/u, "");
        return { whole: trouble.repo === undefined ? why : `${why} in ${trouble.repo}`, lead: why };
      }
      return trouble.repo === undefined
        ? {
            whole: `Didn’t merge${trouble.why === undefined ? "" : `. ${trouble.why}`}`,
            lead: "Didn’t merge",
          }
        : {
            whole: trouble.why ?? `${trouble.repo} didn’t merge`,
            lead: `Didn’t merge in ${trouble.repo}`,
          };
    case "failed": {
      const part =
        links?.kind === "failed"
          ? links.parts.find(({ mark }) => mark === "failed")?.name
          : undefined;
      if (trouble.why === undefined && part !== undefined) {
        const whole = `${part} didn’t build`;
        return { whole, lead: whole };
      }
      const place =
        trouble.repo ?? (links?.kind === "failed" && links.parts.length > 1 ? part : undefined);
      const where = place === undefined ? "" : ` in ${place}`;
      const lead = reasonLead(trouble.why);
      return {
        whole: `${trouble.why ?? CHECK_FAILED}${where}`,
        lead: lead === undefined || lead === "" ? undefined : `${lead}${where}`,
      };
    }
  }
}

function noteOf(note: ChangeNote, { mate, reader }: Reading): CardStatus {
  const named = (by: ProcessPerson | undefined) => (by?.id === reader.person.id ? "you" : by?.name);
  switch (note.is) {
    case "includes":
      return { says: "Includes", drafts: note.drafts };
    case "check-stopped": {
      const by = named(note.by);
      return {
        says:
          by === undefined
            ? "Its check was stopped"
            : `${by === "you" ? "You" : by} stopped its check`,
      };
    }
    case "not-checked":
      return note.drafts === undefined
        ? { says: NOT_CHECKED_WORDS }
        : { says: `${NOT_CHECKED_WORDS} · includes`, drafts: note.drafts };
    case "changed-since":
      return { says: "Changed after Accept" };
    case "rule-stopped":
      return { says: "Its rule didn’t accept it" };
    case "update-mate":
      return { says: `Update ${mate.name} first` };
    case "main-moved":
      return { says: mainMovedWords(note.repo) };
    case "nothing-to-merge":
      return { says: PROCESS_STEP.nothingToMerge };
    case "waits-for":
      return { says: "Waits for", drafts: [note.draft] };
    case "turn":
      return typeof note.who === "string"
        ? { says: `Waits for ${note.who}` }
        : { who: { face: note.who, at: "rest" }, says: `Waits for ${note.who.name}` };
    case "github":
      return { says: NEEDS_GITHUB };
  }
}

const mergeOffer = (
  work: Extract<WorkProcess, { readonly at: "checked" | "setup" }>,
  facts: CardFacts,
): CardPress => ({
  act: "merge",
  label: MERGE,
  toward: 2,
  does: work.mergeSays ?? mergeAdds(work, facts),
});

/** The reader's presses where nothing holds it, as HQ offers them, the nearest stop first. */
function offersOf({ work, reader, facts }: Reading): ReadonlyArray<CardPress> {
  if (work.at === "draft") {
    const acceptor = draftAcceptor(work, reader);
    const accepts = acceptor.kind === "reader" ? acceptor.accepts : [];
    return [
      ...accepts
        .map(({ act, label }): CardPress =>
          act === "accept-draft"
            ? { act, label, toward: 1, does: "Builds and checks it. Nothing merges yet." }
            : {
                act,
                label,
                toward: 2,
                does:
                  act === "force-merge"
                    ? "Merges now, without the check."
                    : "Merges by itself if the checks pass.",
              },
        )
        .sort((a, b) => (a.toward ?? 0) - (b.toward ?? 0)),
      ...(work.mayTryAgain === true
        ? [
            {
              act: "try-again" as const,
              label: changePressWords("try-again").label,
              does: "Lets its rule try the automatic Accept again",
            },
          ]
        : []),
    ];
  }
  if (work.at !== "checked" && work.at !== "setup") return [];
  return [
    ...(work.mayMerge === true ? [mergeOffer(work, facts)] : []),
    ...((
      work.at === "setup" ? setupDrop(work) : work.nothingToMerge === true && work.mayDrop === true
    )
      ? [{ act: "drop" as const, label: changePressWords("drop").label }]
      : []),
  ];
}

/** What Merge does: a setup change's says where it goes from there, by HQ's reach of it. */
function mergeAdds(work: WorkProcess, { appProduction }: CardFacts): string {
  const adds = "Adds it to the merged code";
  const reach = work.setupVerdict?.reach;
  const where =
    work.at === "setup" && work.design !== true
      ? setupMergedWhere(appProduction, reach === undefined ? undefined : { reach })
      : undefined;
  return where === undefined ? adds : `${adds}: ${where}`;
}

/** A hold's presses, as its steps offer them (`holdPresses`), the nearest stop first where they move it. */
function holdOffers(
  { work, reader }: Reading,
  hold: Parameters<typeof holdPresses>[1] extends infer P ? { press?: P; also?: P } : never,
): ReadonlyArray<CardPress> {
  const offers = [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)].map(
    ({ act, label, target, url }): CardPress => ({
      act,
      label,
      ...(target === undefined ? {} : { target }),
      ...(url === undefined ? {} : { url }),
    }),
  );
  if (!("step" in work) || work.step.cell !== "C10-main-moved") return offers;
  return offers
    .map((offer): CardPress => ({ ...offer, toward: offer.act === "update-merge" ? 2 : 1 }))
    .sort((a, b) => (a.toward ?? 0) - (b.toward ?? 0));
}

/** A merged change's way to its users, as HQ's release offer gives it to the reader. */
function releasePress({ work, facts: { releaseGate: gate } }: Reading): Pick<Row, "press"> {
  if (
    gate === undefined ||
    (work.at === "merged" && (work.setup === true || work.outsideProduction === true))
  )
    return {};
  const review = {
    press: { offers: [{ act: "open-release" as const, label: REVIEW_RELEASE }] },
  };
  switch (gate.g) {
    case "ready":
    case "unknown":
    case "releasing":
      return review;
    // As after every merge: the release is theirs whatever HQ finds it carries, and its sheet says so.
    case "reading":
      return gate.yours ? review : {};
    case "failed":
      return gate.next === null ? {} : review;
    case "noProduction":
      return gate.first.kind === "yours"
        ? { press: { offers: [{ act: "open-release", label: FIRST_PRESS }] } }
        : {};
    default:
      return {};
  }
}
