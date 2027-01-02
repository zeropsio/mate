/**
 * A change's card: its stop, its one status, its presses and where it runs. One row per situation
 * (`changeNow`); a situation without a row does not compile. The view draws the answer, the folded
 * row says the same status short.
 */
import { actPress } from "./actPresses.ts";
import { changePressWords } from "../applicationLadder.ts";
import { checksAgain, pastLabel } from "../changeWords.ts";

export { pastLabel };
import { type CheckWords, checkWords } from "./checkWords.ts";
import type { ChangeCardLinks } from "../changeSites.ts";
import { CREW_PROCESS_WORDS } from "../crew/phrases.ts";
import {
  CHECKING_WORD,
  LINK_WORDS,
  PLACE_STATE_WORDS,
  setupMergedWhere,
  STOP_WORDS,
  WORK_PHASE,
  WORK_PRESS_WORDS,
  PROCESS_PRESS_WORDS,
  type AppProduction,
  type WorkStop,
  PROCESS_STEP_WORDS as PROCESS_STEP,
} from "../phaseWords.ts";
import { changeNow, type ChangeNow } from "./changeNow.ts";
import { mergeAskOrder, type ProcessMergeAsk } from "./mergeAsk.ts";
import {
  FIRST_PRESS,
  releaseAfterMerge,
  releaserSaid,
  type MergedGateState,
} from "./mergedGate.ts";
import {
  holdPresses,
  processSteps,
  type ProcessAct,
  type ProcessMate,
  type ProcessNamedDraft,
  type ProcessPerson,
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
  /** An Accept whose check failed: pressed again it checks the same version, and is called that. */
  again: {
    accept: {
      label: "Check again",
      does: "Checks this version again. If it passes, it becomes a change.",
    },
    merge: {
      label: "Check again and merge",
      does: "Checks this version again, then merges it by itself when it passes.",
    },
  },
  /** In the ···, while its check runs and HQ lets the reader stop it. */
  stopCheck: "Stop the check",
  minimise: "Minimise",
  expand: "Expand",
  copyLink: "Copy change link",
  /** The ··· item that opens Drop's confirmation, in Drop's own word. */
  drop: "Drop it…",
  /** What the number's seat says to a screen reader while no Draft numbers the work. */
  noDraft: "No Draft yet",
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
  readonly askOffer?: ProcessMergeAsk["offer"];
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
   * Why its check failed, past what its short words say: whole under its path after the one cross,
   * and then nowhere else on the open card. `wrong` says it short where no room is for it.
   */
  readonly reason?: string | undefined;
  /** `says` names what failed itself: nothing beside it marks the failure again. */
  readonly fails?: true | undefined;
  /** Somebody else's words beside its own (GitHub's, a review's): whole under its path. */
  readonly aside?: string | undefined;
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
  readonly menu?: ReadonlyArray<CardPress>;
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
  /**
   * A failure its Mate no longer repairs: asking the Mate is the card's first press, and `again`, the
   * press that tries it once more, stands where Ask to change stood, which would ask the Mate twice.
   */
  readonly repair?: { readonly again?: CardPress | undefined } | undefined;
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

const deliveryRows: {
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
  said: ({ words }) => ({ status: { says: words } }),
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

/** Why HQ dims a press, where the change's own word says the same (HQ's `changes/standing/say.go`). */
const SAID_BY_ITS_WORD = new Set([
  "mate-repairs",
  "mate-old",
  "judging",
  "combined",
  "check-open",
  "unread",
  "github",
  "base",
]);

/** A failure its Mate no longer repairs by itself: the press that moves it asks the Mate to. */
const ASKS_A_FIX = new Set([
  "failed-people",
  "recheck-failed-people",
  "clash-people",
  "clash-handed",
  "github-checks-people",
]);

function offeredCard(
  work: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts,
  offered: NonNullable<WorkProcess["offered"]>,
): ChangeCardModel {
  const { reading, check: selected, order, accepts, mergeAsking } = offered;
  const check = !selected?.active
    ? selected
    : checkWords(selected.source, {
        mate: work.mate.name,
        time: reader.clock,
        ...(work.mate.stopped && { host: { stopped: true, canStart: true } }),
        ...(facts.mainBuilding && { mainPreviewBuilding: true }),
        ...(selected.wish && { wish: { buildId: selected.id, action: selected.wish } }),
      });
  const { seat } = reading;
  const now = check && reading.now === selected?.says ? check.says : reading.now;
  const beside = check && reading.beside === selected?.says ? check.says : reading.beside;
  const held = reading.may.find((item) => item.act === seat && "not" in item);
  const stop = stopOf(work);
  const offers: CardPress[] = [];
  const menu: CardPress[] = [];
  let mergeNow: CardPress | undefined;
  const asks = reader.asks !== false && !reader.signIn && !work.crew?.run;
  // The word already says why HQ dims its press; the Mate at work and a reason of a newer HQ say more.
  const more = held && "not" in held && !SAID_BY_ITS_WORD.has(held.not) ? held.line : undefined;
  const failure = more === undefined ? failureWhole(now.word, check) : undefined;
  // Said whole under the path, its short cause leaves the line.
  const line =
    failure !== undefined && check?.cause !== undefined
      ? now.line.replace(` ${check.cause}.`, "")
      : (more ?? now.line);
  const names = more === undefined ? reading.now.names : undefined;
  const waitsFix = seat === "send-back" && !held && !now.moving && ASKS_A_FIX.has(now.word);
  const again = checksAgain(reading, check);
  // Its Mate at work on what HQ dims the seat's press for: the seat says the Mate's work, not the press.
  const mends = held !== undefined && "not" in held && held.not === "mate-repairs";
  for (const press of mends ? [] : order) {
    switch (press) {
      case "accept":
      case "accept-merge":
      case "force-merge": {
        const accept = accepts.find(
          ({ act }) => act === (press === "accept" ? "accept-draft" : press),
        );
        const words =
          again && press !== "force-merge"
            ? CHANGE_CARD_WORDS.again[press === "accept" ? "accept" : "merge"]
            : accept && { label: accept.label, does: accept.sentence };
        if (accept && words)
          offers.push({ act: accept.act, ...words, toward: press === "accept" ? 1 : 2 });
        break;
      }
      case "merge": {
        const merge = mergeOffer(work, facts);
        if (seat !== "merge") mergeNow = { ...merge, label: PROCESS_STEP.mergeNow };
        else offers.push(merge);
        break;
      }
      case "rebuild":
      case "rebuild-merge": {
        const { label, sentence } = changePressWords(press);
        offers.push({
          act: press === "rebuild" ? "update-preview" : "update-merge",
          label,
          toward: press === "rebuild" ? 1 : 2,
          does: sentence,
        });
        break;
      }
      case "try-again":
        offers.push({ act: press, label: changePressWords(press).label });
        break;
      case "not-now":
      case "decline-ask":
        menu.push({ act: press, label: changePressWords(press).label });
        break;
    }
  }
  // The only way on where HQ seats no press: the repository's own, or Drop of what main holds already.
  const onward: CardPress[] = [];
  if ("hold" in work && work.hold) {
    for (const item of [work.hold.press, work.hold.also]) {
      if (item && actPress(item.act) === undefined) onward.push(...holdPresses(reader, item));
    }
  }
  if (reading.now.word === "nothing-left" && order.includes("drop"))
    onward.push({ act: "drop", label: CHANGE_CARD_WORDS.drop });
  const primary = offers.findIndex(({ act }) => actPress(act) === seat);
  if (primary < 0 && !waitsFix) menu.push(...offers.splice(0));
  else if (primary > 0) offers.unshift(...offers.splice(primary, 1));
  const fix = PROCESS_PRESS_WORDS.askToFix(work.mate.name);
  const fixes =
    waitsFix && !work.crew?.run
      ? holdPresses(reader, { act: "ask-to-fix", look: "primary", ...fix }).map(
          ({ act, label }): CardPress => ({
            act,
            label,
            ...(act === "ask-to-fix" && { does: fix.tip }),
          }),
        )
      : [];
  // Two presses at most: the ask, and trying it once more; its other ways on are in its ···.
  const repair = fixes.length > 0 ? { again: offers.shift() } : undefined;
  if (repair) menu.unshift(...offers.splice(0));
  offers.unshift(...fixes);
  if (offers.length === 0 && seat === null) offers.push(...onward);
  else menu.push(...onward.filter(({ act }) => act !== "drop"));
  const pressing =
    work.at === "draft" && work.accepting
      ? again
        ? "Checking…"
        : "Accepting…"
      : "merging" in work && work.merging
        ? "Merging…"
        : undefined;
  const running = check?.active && check.says.moving;
  const review = reading.facts.review || reading.besideFacts?.review || reading.now.aside;
  // Its press says it all, live or as it runs: nothing repeats it.
  const quiet =
    (pressing === "Merging…" && now.word === "merging") ||
    (offers.length > 0 &&
      !held &&
      (now.word === "ready" || now.word === "mergeable") &&
      !reading.facts.reason);
  const includes = work.at === "draft" ? work.includes : undefined;
  const says = [
    !quiet && !names && line,
    beside?.label,
    check &&
      !check.active &&
      (check.failure ||
        check.says.word === "skipped" ||
        (check.says.word === "stopped" && now.word === "ready-stopped")) &&
      !now.word.startsWith("clash-") &&
      // A failed check is the sentence itself: it names what failed where its reader can act.
      !/(?:^|-)failed-/u.test(`${now.word} ${beside?.word}`) &&
      !`${now.label}. ${line}`.includes(check.says.line) &&
      check.says.line,
    check?.active &&
      now.label !== check.says.label &&
      beside?.label !== check.says.label &&
      check.says.label,
    // The change it names closes the line: its chip opens it.
    names ? names.lead : includes && "Includes",
  ]
    .filter((part) => typeof part === "string" && part !== "")
    // A whole sentence ends itself: no dot follows its full stop.
    .reduce<string>(
      (told, part) => (told ? `${told}${told.endsWith(".") ? " " : " · "}${part}` : String(part)),
      "",
    );
  const wrong = now.tone === "danger" ? now.label : undefined;
  // The press that runs says its label at every width; a wide seat says its Mate's (`seatLeaves`).
  const runs = offers.length === 0 && running ? check.says.label : undefined;
  const told = [wrong, runs].reduce<string>(
    (rest, label) => (label === undefined ? rest : pastLabel(label, rest)),
    says,
  );
  const asked = now.word === "asked-by-you" ? mergeAsking?.asked[0] : undefined;
  // What the Mate itself moves, never a check or a merge: its face works on the stop.
  const mateMoves =
    now.moving && !running && (reading.next?.who === "mate" || now.word.startsWith("ready-"));
  const status: CardStatus = {
    ...(wrong && { wrong }),
    ...(told && { says: told }),
    ...(asked && { who: { face: asked, at: "rest" } }),
    ...(mateMoves && { who: { face: work.mate, at: "work" } }),
    ...(!wrong && !quiet && { short: { says: names?.lead ?? now.label } }),
    ...(failure !== undefined && { reason: failure }),
    ...(check?.failure && check.cause && told.includes(check.cause) && { fails: true as const }),
    ...(review && { aside: review }),
    ...(names ? { drafts: [names] } : includes && { drafts: includes }),
    ...(running && {
      meter: {
        since: check.says.since ?? undefined,
        usualMs: facts.checkUsualMs,
      },
    }),
  };
  let press: ChangeCardModel["press"];
  if (offers.length > 0) press = { offers };
  else if (runs) press = { runs };
  else if (work.at !== "setup") press = { held: stop === 0 ? WORK_PRESS_WORDS.accept : MERGE };
  return {
    now: changeNow(work),
    stop,
    last: work.design ? 2 : 3,
    ...(pressing && { toward: pressing === "Merging…" ? (2 as const) : (1 as const) }),
    moves: now.moving || beside?.moving === true,
    status,
    press: pressing ? { running: pressing } : press,
    ...(menu.length && !pressing ? { menu } : {}),
    mergeNow: pressing ? undefined : mergeNow,
    mergeAsking:
      mergeAsking && !pressing
        ? { ...mergeAsking, choices: mergeAskOrder(mergeAsking.choices, facts.lastMerger) }
        : undefined,
    // It keeps its place from the first request to the merge: held while a press runs, or while HQ
    // takes nothing back, so what stands after it never slides.
    // Pressed, it keeps its place until the check it started takes the seat.
    ...(repair && { repair }),
    reply:
      asks && !repair && work.at !== "merged" && work.at !== "setup"
        ? order.includes("send-back") && !pressing
          ? "free"
          : "held"
        : undefined,
    mayStop: order.includes("stop"),
    links: facts.links?.kind === "none" ? undefined : facts.links,
  };
}

/** The card of a change for this reader. */
export function changeCard(
  work: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts = {},
): ChangeCardModel {
  if (work.offered) return offeredCard(work, reader, facts, work.offered);
  const now = changeNow(work);
  // One row per situation: the row of `now.is` takes exactly that situation.
  const row = (deliveryRows[now.is] as (now: ChangeNow, at: Reading) => Row)(now, {
    work,
    reader,
    facts,
    mate: work.mate,
  });
  const stop = stopOf(work);
  const status = row.status;
  const before = work.at === "planning" || work.at === "building" || work.at === "opening";
  const press =
    row.press ??
    (work.at === "merged" && releaseUnread(work) && gateUnsaid(facts.releaseGate)
      ? { held: REVIEW_RELEASE }
      : before
        ? { held: WORK_PRESS_WORDS.accept }
        : undefined);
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
    reply: before && reader.asks !== false && !work.crew?.run ? "held" : undefined,
    mayStop: false,
    ...(work.at === "live" || facts.links?.kind === "none"
      ? {}
      : facts.links === undefined
        ? {}
        : { links: facts.links }),
  };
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

/** The card's status as a progress row: what a machine moves, and a check that waits with nothing moving. */
export function cardRun({ now, status, press }: ChangeCardModel): ChangeCardRun | undefined {
  const { meter } = status ?? {};
  const says =
    press !== undefined && "runs" in press
      ? [press.runs, status?.says].filter((part) => part !== undefined).join(" · ")
      : status?.says;
  if (says === undefined || meter === undefined) return undefined;
  const [at, total] = [meter?.done ?? 0, meter?.total ?? 1];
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
 * ask to change it, which sends it back with their words.
 */
export function sheetSendsBack(process: WorkProcess, reader: ProcessReader): boolean {
  if (process.maySendBack !== true || process.crew?.run !== undefined) return false;
  const { repair, reply } = changeCard(process, reader);
  return reply !== "free" && repair === undefined;
}

/**
 * What a sheet stands of its card's presses: the ones its seat holds, which no step offers again,
 * and the rest of the card's ··· that no step draws, for the sheet's own ···. While a crew leads,
 * the seat stands in no sheet.
 */
export function sheetPresses(
  process: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts = {},
  /** What the sheet stands under its steps (`sheetFootPresses`). */
  foot: ReadonlyArray<string> = [],
): { readonly seated: ReadonlyArray<ProcessAct>; readonly menu: ReadonlyArray<CardPress> } {
  const card = changeCard(process, reader, facts);
  const seated =
    process.crew?.run === undefined && card.press !== undefined && "offers" in card.press
      ? [...(card.press.offers ?? []), ...(card.repair?.again ? [card.repair.again] : [])].map(
          ({ act }) => act,
        )
      : [];
  const drawn = new Set<ProcessAct>([
    ...seated,
    ...processSteps(process, reader, { sheet: true, seated }).steps.flatMap((item) =>
      item.kind === "step" ? item.presses.map(({ act }) => act) : [],
    ),
  ]);
  const stop: CardPress = { act: "stop-check", label: changePressWords("stop").label };
  const menu = [
    ...(card.menu ?? []),
    ...(card.mergeNow === undefined ? [] : [card.mergeNow]),
    ...(card.mayStop ? [stop] : []),
  ];
  return {
    seated,
    menu: menu.filter(({ act }) => !drawn.has(act) && !foot.includes(actPress(act) ?? "")),
  };
}

const stopOf = (work: WorkProcess): PathStop =>
  "step" in work ? pathStopOf(WORK_PHASE[work.step.state]) : 0;

const atWork = (face: ProcessMate, does: string): CardStatus => ({
  who: { face, at: "work" },
  says: `${face.name} ${does}`,
});

/**
 * Why the check it stands on failed, as the check wrote it, led by what failed in short; undefined
 * where the short words say all of it, or nothing was written.
 */
function failureWhole(word: string, check: CheckWords | undefined): string | undefined {
  if (!check?.failure || !/(?:^|-)failed-(?:mate|people)$/u.test(word)) return undefined;
  const whole = (check.failed?.[0]?.reason ?? check.detail ?? "").trim();
  const said = whole.replace(/\.$/u, "");
  if (said === "" || check.cause?.includes(said)) return undefined;
  if (check.cause !== undefined && whole.startsWith(check.cause)) return whole;
  return `${check.cause ?? CHECK_FAILED}. ${whole}`;
}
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

const mergeOffer = (work: WorkProcess, facts: CardFacts): CardPress => ({
  act: "merge",
  label: MERGE,
  toward: 2,
  does: ("mergeSays" in work && work.mergeSays) || mergeAdds(work, facts),
});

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
