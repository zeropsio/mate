/**
 * A piece of work's card in its Mate's conversation: what leads it, what it is called, its Draft's
 * number, and where no chapter head says them the line and the card's word. One derivation for
 * every card; the steps under the head are `processSteps`'.
 *
 * A conversation becomes a work only once its Mate changes code (`draftlessWorkCards`): talk makes no
 * card. A change HQ reports stands at the moment its facts say (`workMoment`), assembled once from
 * HQ's record (`changeWorkProcess`, `changeWork.ts`).
 */
import type { ChangeReleaseHistory } from "../changeHistory.ts";
import { nextReleaseOthers } from "../nextReleaseLinks.ts";
import { listWords } from "@t3tools/shared/listWords";
import type { HqChange, HqChangeNext, HqChangePress } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { Says } from "@t3tools/shared/says";
import {
  changeWorkKey,
  type HqWork,
  type HqWorkAsk,
  type HqWorkReach,
} from "@t3tools/shared/hqWork";

import { changePressWords, type PressContext } from "../applicationLadder.ts";
import type { CrewOnTask } from "../crew/crews.ts";
import { crewOnTaskWords } from "../crew/phrases.ts";
import { firstAcceptOf, offeredPressWords } from "./changeReviewOffers.ts";
import { chatDraftlessWork, type MateWorkLine } from "../mateWork.ts";
import type { StandingReader } from "../standingReader.ts";
import type { ProcessMergeAsk } from "./mergeAsk.ts";
import type { MergedGateState } from "./mergedGate.ts";
import {
  WORK_ASK_PRESSES,
  previewCheckRuns,
  workBuildFailed,
  type ClashTurn,
  type WorkStep,
  type WorkStepPress,
} from "./workStep.ts";

import {
  PLACE_WORDS,
  PROCESS_STEP_WORDS,
  ROLE_ACTORS,
  WORK_PHASE,
  type MergedSetup,
  WORK_PHASE_WORDS,
  type WorkStop,
  WORK_CARD_WORDS,
  workCellText,
  workPhaseLine,
  workWordWithoutTurn,
} from "../phaseWords.ts";
import { BUILD_PHASE_WORDS } from "../buildWords.ts";
import { partName } from "../recipeTier.ts";
import { acceptedTime } from "../acceptedTime.ts";
import { standingRungTone, workLiveStop, type WorkRungTone } from "./workLadder.ts";
import type {
  EndedCheck,
  ProcessAccept,
  ProcessCheckPart,
  ProcessPullRequest,
  ProcessWayIn,
  ProcessStage,
  ProcessCrew,
  ProcessMate,
  ProcessMateWait,
  ProcessNamedDraft,
  ProcessPerson,
  ProcessHold,
  ProcessWho,
  ProcessPress,
  ProcessMainCheck,
  ProcessRepoMerge,
  ProcessWorkStep,
  WorkProcess,
} from "./processSteps.ts";

export type { WorkStop } from "../phaseWords.ts";

export interface WorkCardInput {
  /** The request's words (a chat card) or the task's title (a chapter's card). */
  readonly title: string;
  /** The Draft's number, once its Mate opened one. */
  readonly draft?: number | undefined;
  readonly process: WorkProcess;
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

/** A task taken into the Mate that waits its turn: its folded row's stop, title and word. */
export interface UpNextWork {
  readonly stop: WorkStop;
  readonly stopName: string;
  readonly title: string;
  readonly word: string;
  /** What keeps it from beginning, where it will not begin by itself; `null`: it will. */
  readonly reason: { readonly line: string; readonly failed: boolean } | null;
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

/**
 * Where the work stands. Once HQ stands it: the stop its Work state lights (the
 * one `WORK_PHASE` that `workLine` lights) and its Work step's word, ink and turn (`workStep`), a
 * merge this tab pressed running in place until HQ's step says so, a Draft its Mate is at again
 * (`changing`) at Draft and busy, whatever turn HQ gives. Before HQ stands it, work its
 * Mate still builds or left short of a Draft stands at Draft in the conversation's own words.
 */
export function cardStanding(process: WorkProcess): WorkStanding {
  switch (process.at) {
    case "planning":
    case "building":
    case "opening":
      return standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true });
    // Its Mate at it again: at Draft and busy, nobody's turn until it stops.
    case "draft":
      return process.changing === true &&
        process.hold === undefined &&
        process.mateWait?.on !== "finish"
        ? standing(1, WORK_PHASE_WORDS[1], "busy", { pulse: true })
        : stepStanding(process.step);
    case "checked":
    case "setup":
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

/** How the card runs what HQ asks of the reader; its label is its act's press (`WORK_ASK_PRESSES`). */
const ASK_ACTS: Partial<Record<HqWorkAsk["kind"], ProcessPress["act"]>> = {
  fix: "ask-to-fix",
  retry: "ask-to-fix",
  accept: "accept-draft",
  "accept-merge": "accept-merge",
  merge: "merge",
};

/** The acts that free a change GitHub holds (C13), by the step's press. */
const HOLD_ACTS: Readonly<Record<string, ProcessPress["act"]>> = {
  "accept-installation": "github-settings",
  "resume-installation": "open-repository",
  install: "open-repository",
  check: "open-repository",
  reconnect: "reconnect-github",
  disconnect: "disconnect-github",
  unarchive: "unarchive-github",
  "check-github": "check-github",
  "rebuild-merge": "update-merge",
  rebuild: "update-preview",
};

/**
 * The step's Open the review, beside the hold's own press: the review on GitHub that asked for
 * changes, or, while GitHub waits for an approving review, its pull request, where it is reviewed.
 */
function holdReviewPress(press: WorkStepPress | undefined): ProcessPress | undefined {
  const url =
    (press?.id === "open-review" || press?.id === "open-pr") && "url" in press.action
      ? press.action.url
      : undefined;
  return press === undefined || url === undefined
    ? undefined
    : { act: "open-review", label: press.label, look: "secondary", url };
}

/** Behind main: HQ's Check again and merge first, Check again beside it, as it offers them. */
const updatePresses = (offers: ReadonlyArray<HqChangePress>): ReadonlyArray<ProcessPress> =>
  (["rebuild-merge", "rebuild"] as const)
    .filter((press) => offers.includes(press))
    .map((press, index) => ({
      act: press === "rebuild" ? "update-preview" : "update-merge",
      label: changePressWords(press).label,
      look: index === 0 ? "primary" : "secondary",
    }));

function holdPress(
  press: WorkStepPress | undefined,
  look: ProcessPress["look"],
): ProcessPress | undefined {
  const act = press === undefined ? undefined : HOLD_ACTS[press.id];
  // Check again names the repository whose push GitHub refused.
  const action = press?.action;
  const target =
    action !== undefined && "kind" in action && action.kind === "check-github"
      ? action.repo
      : undefined;
  return act === undefined || press === undefined
    ? undefined
    : { act, label: press.label, look, ...(target === undefined ? {} : { target }) };
}

/**
 * What stops an accepted change short of its merge, from HQ's record: its standing line's step
 * (`changeWorkStep`, the step the strip and Needs you read) where that is a failure, a merge
 * GitHub's lost connection holds (C13), a change brought over before the Preview existed
 * (C10-not-yet), or a turn of the reader's with a press its moment does not have, and HQ's Work ask as that turn's press. On C13 only the reader that HQ asks
 * gets the repair press. `who` is whose step it is: the reader
 * where HQ gives them the turn (`changeWorkPeople`). None where the moment says it all (a check
 * that runs, a merge to press).
 */
export function workHold(
  step: Pick<
    WorkStep,
    "cell" | "word" | "explain" | "tone" | "waits" | "primary" | "secondary" | "github"
  >,
  ask: HqWorkAsk | null | undefined,
  {
    mateName,
    who,
    reason,
    repo,
    clashIn,
    told,
    newer,
    offers = [],
  }: {
    readonly mateName: string;
    /** HQ's offers for the reader (`may`), where the step's own presses come from no read. */
    readonly offers?: ReadonlyArray<HqChangePress> | undefined;
    readonly who: ProcessWho;
    /**
     * Newer work in its Draft that its Mate has not handed over (HQ stands the Draft working): who
     * holds it, as HQ names its describer, and the accepted version a press here still takes.
     */
    readonly newer?: { readonly by: string; readonly version?: number | undefined } | undefined;
    /** Why its check failed, where its build says. */
    readonly reason?: string | undefined;
    /** The repository whose check failed (`previewFailedRepo`), or, on C9, whose Merge HQ refused, where there are several. */
    readonly repo?: string | undefined;
    /** Where it clashes with main, for a change of several repositories. */
    readonly clashIn?: string | undefined;
    /** Its Mate took HQ's notice of the failure. */
    readonly told?: boolean | undefined;
  },
): ProcessHold | undefined {
  const word = workWordWithoutTurn(step.word);
  // Behind main (C10-main-moved) as on GitHub's lost connection: the step's own presses, Update
  // and merge for a merger with Check again beside it, Check again alone for its author.
  // Waiting for an approving review on GitHub (C6b): the pull request where it is given, beside it.
  if (step.cell === "C6b" && step.tone !== "failed") {
    const review = holdReviewPress(step.primary);
    return review === undefined
      ? undefined
      : {
          word,
          failed: false,
          who,
          also: review,
          ...(step.github === undefined ? {} : { github: step.github }),
        };
  }
  // GitHub refused the accepted head's push (C7): its words, and Check again once fixed there.
  const refusedPush = step.cell === "C7" && step.primary?.id === "check-github";
  if (step.cell === "C13" || step.cell === "C10-main-moved" || refusedPush) {
    const [
      press = holdPress(step.primary, "primary"),
      also = holdPress(step.secondary, "secondary"),
    ] = step.cell === "C10-main-moved" ? updatePresses(offers) : [];
    const remark =
      step.cell === "C10-main-moved" && newer !== undefined
        ? newerWorkRemark(newer, press)
        : undefined;
    return {
      word,
      failed: refusedPush,
      who,
      ...(refusedPush && step.explain !== undefined ? { reason: step.explain } : {}),
      ...(press === undefined ? {} : { press }),
      ...(also === undefined ? {} : { also }),
      ...(remark === undefined ? {} : { remark }),
      ...(step.github === undefined ? {} : { github: step.github }),
    };
  }
  const act = ask == null || !step.waits ? undefined : ASK_ACTS[ask.kind];
  // Its rule stopping its automatic Accept (D7) is no failure: its Accepts stay the reader's.
  const failed = step.tone === "failed" && step.cell !== "D7";
  // Brought over before the Preview existed (C10-not-yet), it never ran there: nothing failed, yet
  // it holds the change short of its merge until an Accept puts it there.
  if (!failed && act !== "ask-to-fix" && step.cell !== "C10-not-yet") return undefined;
  const review = holdReviewPress(step.primary);
  // A Merge that did not land (C9) failed at the merge, its check passed: why is the merge's own.
  const merge = step.cell === "C9";
  const why = merge ? step.explain : reason;
  return {
    word,
    failed,
    who,
    ...(review === undefined ? {} : { also: review }),
    ...(merge ? { merge: true } : {}),
    ...(step.cell === "C8" ? { clash: true } : {}),
    ...(step.cell === "C8" && clashIn !== undefined ? { clashIn } : {}),
    ...(failed && why !== undefined ? { reason: why } : {}),
    ...(failed && repo !== undefined ? { repo } : {}),
    ...(failed && told === true ? { told: true } : {}),
    ...(act === undefined || ask == null
      ? {}
      : {
          press: {
            act,
            // The press asks the Mate in the reader's conversation, whichever ask HQ named: it
            // says so (Ask ‹Mate› to fix it), never Let ‹Mate› try again, which HQ runs.
            label: WORK_ASK_PRESSES[act === "ask-to-fix" ? "fix" : ask.kind].label(mateName),
            look: "primary",
          },
        }),
  };
}

/**
 * Behind main while its Mate holds newer work not handed over: HQ rebuilds only the accepted
 * version, so the line says whose newer work waits and which version the hold's press takes.
 */
function newerWorkRemark(
  newer: { readonly by: string; readonly version?: number | undefined },
  press: ProcessPress | undefined,
): string {
  const held = `${newer.by} has newer work not handed over`;
  if (press === undefined) return held;
  const act = press.act === "update-merge" ? changePressWords("merge").label : press.label;
  const version =
    newer.version === undefined ? "the accepted version" : `version ${String(newer.version)}`;
  return `${held}; this ${act} takes ${version}`;
}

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
    name: listWords(names, "or"),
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
  /** Whom HQ names next, whatever it offers the reader; `nobody` where it names none. */
  readonly turn: ProcessWho;
  /** Whose move it is now: a hold's step (`workHold`'s `who`) and the Board row's lead. */
  readonly holder: ProcessWho;
}

/** A person by HQ's user id, named by the reader's directory; one it no longer knows reads "Someone", never the raw id. */
export function namedPerson(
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
 * Merge) or waits on them; else whom HQ names next (`workNamed`); else nobody's, never its Mate's
 * or its author's where HQ did not name them. The author owns the change. With no author,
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
  // Several people named and the reader not among them: all of them, as one name would be a pick.
  const turn: ProcessWho =
    named === undefined
      ? { kind: "nobody" }
      : named.who.kind === "person" && named.plural && named.who.person.id !== reader.userId
        ? { kind: "role", words: named.name }
        : named.who;
  const holder: ProcessWho = offers.waits ? { kind: "person", person: you } : turn;
  return { reader: you, owner, merger, turn, holder };
}

/* ------------------------------------------------------------ the head */

/* ------------------------------------------------------------ up next */

/**
 * A task taken into the Mate that waits its turn behind the work under way: a folded Up next row,
 * the one glyph every surface draws an Up next with; where one of the Mate's crews holds it
 * (`crewOnTask`), its word names that crew and the crew it waits behind. `stands` is HQ's answer
 * to why it has not begun, which replaces Up next.
 */
export function upNextWork(
  title: string,
  crewOn: CrewOnTask | null,
  stands?: Says | undefined,
): UpNextWork {
  const said = crewOn === null ? stands : undefined;
  return {
    stop: 1,
    stopName: WORK_PHASE_WORDS[1],
    title,
    word: crewOn === null ? (said?.label ?? WORK_CARD_WORDS.upNext) : crewOnTaskWords(crewOn),
    reason:
      said === undefined || said.moving
        ? null
        : { line: said.line, failed: said.tone === "danger" },
  };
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
        /** Its number: the Accept build that made it carries it (`previewBuild.version`). */
        readonly number?: number | undefined;
        readonly acceptedBy?: string | undefined;
        readonly byRule?: boolean | undefined;
        readonly acceptedAt: string;
      }
    | undefined;
  readonly previewBuild?: HqChange["previewBuild"];
  /** How far the Accept that stands on it goes, one HQ keeps for its Mate's fix included. */
  readonly acceptWish?: HqChange["acceptWish"];
  /** HQ merges it by itself, whatever it waits on. */
  readonly automaticMerge?: HqChange["automaticMerge"];
  readonly next?: HqChange["next"];
  readonly standing?:
    | {
        readonly draft?:
          | {
              readonly kind: string;
              readonly note?: string;
              /** What an `accepting` Draft waits on: `offline`, its Mate's link. */
              readonly wait?: string | undefined;
              /** The person whose Accept of it a void ended (HQ's `voidedAccept`). */
              readonly voidedAccept?: { readonly by: string } | undefined;
            }
          | null
          | undefined;
        readonly change?: { readonly kind: string; readonly repo?: string } | null | undefined;
      }
    | null
    | undefined;
}

/** The application's next release, which carries a merged change, and how far its run is. */
export interface WorkNextRelease {
  readonly release?: Pick<HqWork["release"], "tag" | "inFlight" | "reason" | "carries"> | undefined;
  readonly meter?: { readonly done: number; readonly total: number } | null | undefined;
}

/**
 * The next release a merged change goes out in, by the Merged gate's answer: Work adds which changes
 * it carries, and only while it speaks of the same version, so a candidate Work still holds names no
 * version, press or cargo once the gate has moved on.
 */
export function nextReleaseSaid(
  work: Pick<HqWork["release"], "tag" | "inFlight" | "carries"> | undefined,
  gate: MergedGateState,
  suggestion: string | null,
): NonNullable<WorkNextRelease["release"]> | undefined {
  if (work === undefined) return undefined;
  const inFlight = gate.g === "releasing" ? gate.version : null;
  const waits = !NO_CANDIDATE.has(gate.g) && work.tag !== null;
  const tag = inFlight ?? (waits ? suggestion : null);
  const same = tag !== null && (work.tag === tag || work.inFlight === tag);
  return {
    tag,
    inFlight,
    carries: same ? work.carries : null,
    reason:
      gate.g === "noProduction"
        ? "first-setup"
        : gate.g === "outside"
          ? "outside-production"
          : null,
  };
}

const NO_CANDIDATE: ReadonlySet<MergedGateState["g"]> = new Set([
  "unread",
  "nothing",
  "released",
  "outside",
  "hidden",
]);

/** A change as HQ reports it, in the facts its card draws. */
export interface WorkChangeFacts {
  readonly number: number;
  /**
   * HQ's Work step of it (`changeWorkStep`): where HQ stands its work, in its cell's words. A state
   * absent or unknown until HQ's verdict is read stands nowhere.
   */
  readonly step: Omit<ProcessWorkStep, "state"> &
    Pick<WorkStep, "readyDraft"> & { readonly state: WorkStep["state"] };
  /** Whether HQ says its work can reach Production (`reach`): its line's Live stop. */
  readonly reach?: HqWorkReach | undefined;
  /** HQ's verdict on its merge, where it is a setup change HQ judged. */
  readonly setupVerdict?: MergedSetup | undefined;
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
  /** Its repositories in HQ's merge order, each merged or not and where, where it has several. */
  readonly repoMerges?: ReadonlyArray<ProcessRepoMerge> | undefined;
  readonly mergedAt?: string | null | undefined;
  /** It was merged on GitHub, outside Mate, as HQ's standing says (never how its merge travelled). */
  readonly mergedOnGithub?: boolean | undefined;
  /** Who merged it in Mate; none where a rule did, or HQ named nobody. */
  readonly mergedBy?: ProcessPerson | undefined;
  /** Merged unchecked: main's GitHub checks on each repository HQ reads them on. */
  readonly mainChecks?: ReadonlyArray<ProcessMainCheck> | undefined;
  /** The application's next release, which may carry it once merged. */
  readonly nextRelease?: WorkNextRelease | undefined;
  /** Its way through Production's releases (`changeReleaseHistory`). */
  readonly releases?: ChangeReleaseHistory | undefined;
  /** What stops it short of its merge, as HQ says it (`workHold`). */
  readonly hold?: ProcessHold | undefined;
  /** This tab pressed its Merge, or it merges by itself now; HQ's own merging standing is read from the record. */
  readonly merging?: boolean | undefined;
  /** The Accepts HQ offers the reader on its Draft (`draftAccepts`), where its host read them. */
  readonly accepts?: ReadonlyArray<ProcessAccept> | undefined;
  /** The Draft that holds it (HQ's `heldBy`): its work was combined into that one. */
  readonly heldBy?: number | undefined;
  /** HQ offers the reader Drop on it (`may`). */
  readonly mayDrop?: boolean | undefined;
  /** Main already holds all of it, in each repository it touches, as HQ judged it. */
  readonly nothingToMerge?: boolean | undefined;
  /** HQ offers the reader Let it try again on it. */
  readonly mayTryAgain?: boolean | undefined;
  /** HQ offers the reader Send back on it, "Ask ‹Mate› to change it" (`may`). */
  readonly maySendBack?: boolean | undefined;
  /** Whom HQ names next (`changeWorkPeople`). */
  readonly turn?: ProcessWho | undefined;
  /** Its head clashes with main (`copyStanding`), and whose turn it is (`clashTurn`). */
  readonly clashes?: ClashTurn | undefined;
  /** HQ's next move is its Mate's, which waits for a person's answer about it. */
  readonly mateAsks?: true | undefined;
  /** Where it clashes, and where main moved since its check, told apart among several repositories. */
  readonly clashIn?: string | undefined;
  readonly movedIn?: string | undefined;
  /** HQ offers the reader Stop on its open build (`may`). */
  readonly mayStop?: boolean | undefined;
  /** HQ offers the reader Merge on it, pinned to the version read (`may`). */
  readonly mayMerge?: boolean | undefined;
  /** Whom the reader may ask to merge it, and who is asked (`mergeAskOf`). */
  readonly mergeAsking?: ProcessMergeAsk | undefined;
  /** Its Mate is pushing to its Draft now, as HQ's step says (D1, D10). */
  readonly changing?: boolean | undefined;
  /** It is changing only as far as its Mate's work waits on it (`ProcessMateWait`). */
  readonly mateWait?: ProcessMateWait | undefined;
  /** The Drafts HQ combined into it. */
  readonly includes?: ReadonlyArray<ProcessNamedDraft> | undefined;
  /** The unmerged Draft it is built on, which must merge first. */
  readonly waitsOn?: ProcessNamedDraft | undefined;
  /** A change of the application's setup files (`isRecipeChange`): never a Draft. */
  readonly setup?: boolean | undefined;
  /** That change is a design's own (`isDesignChange`). */
  readonly design?: boolean | undefined;
  /** The open change whose merge brings the setup it waits for, where HQ names one. */
  readonly setupWith?: number | undefined;
}

/**
 * Who takes an open setup change into main, by HQ's step of it (`workStep`'s setup cells): a clash
 * is its Mate's only while it brings main in.
 */
function setupLander(
  step: Pick<WorkChangeFacts["step"], "cell" | "tone">,
): "hq" | "setup" | "mate" | "merger" | "review" | "no-merger" | "nobody" {
  switch (step.cell) {
    case "S1":
      return "hq";
    case "C6d":
      return "setup";
    case "S2":
      return "mate";
    case "C8":
      return step.tone === "busy" ? "mate" : "nobody";
    case "S6":
    case "S7":
      return "review";
    case "S3":
    case "S4":
      return "merger";
    case "S8":
      return "no-merger";
    default:
      return "nobody";
  }
}

/**
 * The moment a change stands at: a Draft until accepted, and again while a crew's run is in it,
 * its check while it runs, checked until merged (Merge running in place while its merge is under
 * way), then merged and live, In main taking its time once the change says it. `null` for a change
 * that ended or never started: it has no steps.
 */
export function workMoment(frame: WorkFrame, change: WorkChangeFacts): WorkProcess | null {
  const record = change.record ?? {};
  // HQ says where a change stands (`work.state`). A Draft handed over that nobody accepted is a
  // Draft even where HQ still calls the version before it checked: its Accept is the press.
  const newerWork = record.standing?.change?.kind === "newer-work";
  const accepting = record.standing?.draft?.kind === "accepting";
  const newerDraft =
    change.step.state === "checked" &&
    change.step.readyDraft === true &&
    (newerWork || !previewCheckRuns(record)) &&
    !accepting &&
    change.merging !== true;
  // Newer work HQ still calls checked is its Mate's repair under the Accept HQ keeps for it: it
  // stays where HQ says, and the check of the version before is no longer its check.
  const repairing = change.step.state === "checked" && newerWork && !newerDraft && !accepting;
  // Its merge is HQ's to make now: under way, or due by itself (C11, before HQ claims it).
  const merging =
    change.merging === true ||
    record.standing?.change?.kind === "merging" ||
    change.step.cell === "C11";
  // An Accept and merge (or Update and merge) whose build runs: the person chose its merge, and
  // its Stop is the way back.
  const mergeFollows = change.step.cell === "C2";
  // A crew's run on in an open change (`ProcessCrew.run`) lands its pieces on its branch and hands
  // them over when it ends: newer work HQ does not know of yet. It stays where HQ stands it, and
  // until the run ends nobody accepts or merges it and it is nobody's turn. A merge already under
  // way, or following its check, stands as it is with its Stop, as HQ's own setup change does.
  const crewAtIt =
    frame.crew?.run !== undefined &&
    (change.step.state === "making" || change.step.state === "checked") &&
    change.setup !== true &&
    !merging &&
    !mergeFollows;
  const state = newerDraft ? "making" : change.step.state;
  const work = {
    process: "work",
    ...frame,
    liveStop: workLiveStop(state, change.reach),
    // A change on its way into main cannot go back: no Send back while its merge is under way.
    ...(change.maySendBack === true && !merging && !mergeFollows
      ? { maySendBack: true as const }
      : {}),
    ...(change.turn === undefined ? {} : { turn: change.turn }),
    ...(change.clashes === undefined ? {} : { clashes: change.clashes }),
    ...(change.clashIn === undefined ? {} : { clashIn: change.clashIn }),
    ...(change.mateAsks === undefined ? {} : { mateAsks: change.mateAsks }),
    ...(record.standing?.change?.kind === "not-merged" &&
    record.next?.who === "mate" &&
    record.next.move === "describe"
      ? { mateFixes: true as const }
      : {}),
    ...(record.acceptWish === "merge" || record.acceptWish === "live"
      ? { fixMerges: true as const }
      : {}),
    ...(record.automaticMerge === true ? { mergesItself: true as const } : {}),
    ...(change.movedIn === undefined ? {} : { movedIn: change.movedIn }),
    ...(change.setup === true ? { setup: true as const } : {}),
    ...(change.design === true ? { design: true as const } : {}),
    ...(change.setup === true
      ? { setupVerdict: { setup: change.setupVerdict, reach: change.reach } }
      : {}),
  } as const;
  const accepted = acceptedOf(record, change, repairing);
  const ended = endedCheck(record, change);
  const checkRuns = previewCheckRuns(record);
  const stage = workStage(record.work);
  const release = carryingRelease(record.work, change.number, change.nextRelease);
  const others = nextReleaseOthers(change.nextRelease?.release?.carries, change.number);
  // Each time a release took it live and a roll back took it out, before where it stands now.
  const before = change.releases?.before ?? [];
  // A check runs where HQ says one does (the Accept's answer, an open build) or one of its parts is
  // under way; with no build at all its one part only waits, and nothing runs.
  const checking = checkRuns || change.check.some((part) => part.state === "running");
  // Once merged, the steps before main stay on its sheet. A check counts as passed only when all
  // its parts passed, so a change merged unchecked never shows one.
  const checkPassed =
    change.check.length > 0 && change.check.every(({ state }) => state === "done");
  const way: ProcessWayIn = {
    ...(accepted === undefined ? {} : { accepted }),
    ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
    ...(checkPassed ? { checkParts: change.check.length } : {}),
  };
  switch (state) {
    // A work HQ has not stood anywhere draws no stop and no step.
    case undefined:
    case "unknown":
    case "notStarted":
    case "ended":
      return null;
  }
  // A crew's run in it makes its step nobody's turn until the run ends.
  const step: ProcessWorkStep = { ...change.step, state, ...(crewAtIt ? { waits: false } : {}) };
  // An open setup change is never a Draft: no Accept and no Preview check stand on it.
  if (change.setup === true && (state === "making" || state === "checked"))
    return {
      ...work,
      step,
      at: "setup",
      ...(change.builtMs === undefined ? {} : { tookMs: change.builtMs }),
      by: setupLander(change.step),
      ...(change.setupWith === undefined ? {} : { setupWith: change.setupWith }),
      merger: change.merger,
      ...(change.mayMerge === true ? { mayMerge: true } : {}),
      ...(change.mayDrop === true ? { mayDrop: true } : {}),
      ...(change.mergeSays === undefined ? {} : { mergeSays: change.mergeSays }),
      ...(change.mergeAsking === undefined ? {} : { mergeAsking: change.mergeAsking }),
      // A merge under way is what holds it now; a hold returns if the merge does not go through.
      ...(merging ? { merging: true } : change.hold === undefined ? {} : { hold: change.hold }),
    };
  switch (state) {
    case "making":
      // Accepted, it stands at its check: running, or stopped where HQ holds it. A newer Draft
      // beside its accepted version stands as a Draft: those ticks are the older version's.
      return accepted !== undefined &&
        !newerDraft &&
        !crewAtIt &&
        (checking || change.hold !== undefined)
        ? {
            ...work,
            step,
            at: "checking",
            accepted,
            check: change.check,
            ...runningCheck(record),
            ...(change.mayStop === true ? { mayStop: true } : {}),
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
            ...(change.mayDrop === true ? { mayDrop: true } : {}),
            ...(change.mayTryAgain === true ? { mayTryAgain: true } : {}),
            ...(change.changing === true || crewAtIt ? { changing: true } : {}),
            ...(change.changing === true && change.mateWait !== undefined
              ? { mateWait: change.mateWait }
              : {}),
            ...(changedSinceAccept(record) ? { changedSinceAccept: true as const } : {}),
            ...(ended === undefined ? {} : { endedCheck: ended }),
            ...(change.includes === undefined || change.includes.length === 0
              ? {}
              : { includes: change.includes }),
            ...(change.hold?.failed === true ? { hold: change.hold } : {}),
          };
    case "checked":
      // HQ calls a work checked from its Accept on: while its Preview check runs it stands at
      // the check, its Merge still ahead, never at a Merge that waits on someone.
      if (checkRuns && !repairing && change.hold === undefined && !merging)
        return {
          ...work,
          step,
          at: "checking",
          // Checked with no accept HQ recorded: done, by nobody named, at no time.
          accepted: accepted ?? {},
          check: change.check,
          ...runningCheck(record),
          ...(change.mayStop === true ? { mayStop: true } : {}),
          ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
          ...(crewAtIt ? { changing: true } : {}),
        };
      return {
        ...work,
        step,
        at: "checked",
        accepted: accepted ?? {},
        ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
        checkParts: change.check.length,
        checkNames: change.check.map(({ name }) => name),
        // Its accepted version's recheck failed, or the check of the version its kept Accept took
        // (HQ keeps a failed Accept for its fix, and stands it checked): no check passed.
        ...(record.standing?.change?.kind === "rebuild-failed" ||
        record.standing?.draft?.kind === "failed" ||
        repairing
          ? { checkNotPassed: true }
          : {}),
        ...(record.previewBuild?.state === "skipped" ? { unchecked: true } : {}),
        merger: change.merger,
        mergeSays: change.mergeSays,
        ...(change.repoMerges === undefined ? {} : { repoMerges: change.repoMerges }),
        ...(change.mayMerge === true && !crewAtIt ? { mayMerge: true } : {}),
        ...(change.mergeAsking === undefined || crewAtIt
          ? {}
          : { mergeAsking: change.mergeAsking }),
        // A merge under way is what holds it now; a hold returns if the merge does not go through.
        // One main already holds whole has nothing left to hold: another check of it leads nowhere.
        ...(merging
          ? { merging: true }
          : change.hold === undefined ||
              (change.hold.failed !== true &&
                change.nothingToMerge === true &&
                change.mayMerge !== true)
            ? {}
            : { hold: change.hold }),
        ...(crewAtIt ||
        (!merging && (change.hold?.failed === true || repairing) && change.changing === true)
          ? { changing: true }
          : {}),
        ...(repairing && change.mateWait !== undefined ? { mateWait: change.mateWait } : {}),
        ...(change.waitsOn === undefined ? {} : { waitsOn: change.waitsOn }),
        ...(change.nothingToMerge === true && change.mayMerge !== true
          ? {
              nothingToMerge: true as const,
              ...(change.mayDrop === true ? { mayDrop: true as const } : {}),
            }
          : {}),
      };
    case "merged":
      return {
        ...work,
        step,
        at: "merged",
        way,
        ...(change.mergedAt == null ? {} : { inMainAt: change.mergedAt }),
        ...(change.mergedOnGithub === true ? { onGithub: true } : {}),
        ...(change.mergedBy === undefined ? {} : { mergedBy: change.mergedBy }),
        ...(change.mainChecks === undefined ? {} : { mainChecks: change.mainChecks }),
        ...(change.repoMerges === undefined ? {} : { repoMerges: change.repoMerges }),
        ...(stage === undefined ? {} : { stage }),
        ...(before.length === 0 ? {} : { history: before }),
        ...(release === undefined ? {} : { release }),
        ...(others === undefined ? {} : { others }),
        // HQ's release gate says the application has no Production yet (`first-setup`).
        ...(change.nextRelease?.release?.reason === "first-setup" ? { noProduction: true } : {}),
        ...(change.nextRelease?.release?.reason === "outside-production"
          ? { outsideProduction: true }
          : {}),
      };
    case "live":
      // HQ's Work state is the verdict: live work stands live whether or not a release that
      // brought it is known (`changeReleaseHistory`).
      return {
        ...work,
        step,
        at: "live",
        way,
        ...(change.mergedAt == null ? {} : { inMainAt: change.mergedAt }),
        ...(change.mergedOnGithub === true ? { onGithub: true } : {}),
        ...(change.mergedBy === undefined ? {} : { mergedBy: change.mergedBy }),
        ...(change.mainChecks === undefined ? {} : { mainChecks: change.mainChecks }),
        ...(change.repoMerges === undefined ? {} : { repoMerges: change.repoMerges }),
        ...(stage === undefined ? {} : { stage }),
        ...(before.length === 0 ? {} : { history: before }),
        ...(change.releases?.live === undefined ? {} : { live: change.releases.live }),
      };
  }
}

/**
 * A Draft one of whose Accepts (`draftAccepts`) was just pressed: it runs in place, its working word
 * in its seat, until HQ's record moves it on (§9's Followed act), as `mergePressed`. One that merges
 * by itself offers no Send back from its press on, as HQ's record then says; Merge now, unchecked,
 * is its merge from the press on.
 */
export function acceptPressed(process: WorkProcess, press: string | undefined): WorkProcess {
  if (process.at !== "draft") return process;
  switch (press) {
    case "accept":
      return { ...process, accepting: true };
    case "accept-merge":
      return { ...process, accepting: true, maySendBack: undefined };
    case "force-merge":
      return { ...process, merging: true, maySendBack: undefined };
    default:
      return process;
  }
}

/**
 * A checked change whose Merge was just pressed: Merge runs in place until HQ's record moves, and
 * it offers no Send back, as while HQ merges it (`workMoment`).
 */
export function mergePressed(process: WorkProcess, press: string | undefined): WorkProcess {
  return press === "merge" && (process.at === "checked" || process.at === "setup")
    ? { ...process, merging: true, maySendBack: undefined }
    : process;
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
    press === "accept" || press === "accept-merge" || press === "force-merge"
      ? [
          {
            act: press === "accept" ? "accept-draft" : press,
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
  if (workBuildFailed(work, "stage")) return "failed";
  return work?.stands?.stage === true ? "done" : undefined;
}

/**
 * The release a merged change goes out in: the application's next release, where HQ says it carries
 * the change — running once it is in flight, failed where the change's release failed. Its version:
 * the one in flight (`inFlight`), else HQ's `tag` while it is offered, the version its slide makes
 * unless the person names another as they release it; a failed one's only while in flight.
 */
function carryingRelease(
  work: WorkChangeRecord["work"],
  number: number,
  { release, meter }: WorkNextRelease = {},
): Extract<WorkProcess, { at: "merged" }>["release"] {
  // HQ says the release that carried it failed whether or not a next one stands to carry it.
  if (workBuildFailed(work, "release")) {
    const failed = release?.inFlight;
    return failed == null ? { state: "failed" } : { tag: failed, state: "failed" };
  }
  if (release == null) return undefined;
  const carries = releaseCarries(work, number, release);
  // HQ still reads what the next release carries, as after every merge: one takes it, and which is
  // said once HQ knows, in the place it holds from the merge on.
  if (carries === "unread") return { state: "ready" };
  if (!carries) return undefined;
  const tag = release.inFlight;
  if (tag == null) return release.tag == null ? undefined : { tag: release.tag, state: "ready" };
  return meter == null ? { tag, state: "running" } : { tag, state: "running", ...meter };
}

/**
 * Whether the next release carries a merged change: HQ stands it carried, or, while a release is in
 * flight, its membership names the change, or names nothing while HQ stands the change pending (a
 * release of all of main, whose members nobody can tell apart, takes every merged change); `unread`,
 * with none in flight, while HQ still reads what the next one carries.
 */
function releaseCarries(
  work: WorkChangeRecord["work"],
  number: number,
  release: NonNullable<WorkNextRelease["release"]>,
): boolean | "unread" {
  const stands = work?.stands?.release;
  if (stands === "carried") return true;
  if (release.inFlight == null) return stands === "pending" ? "unread" : false;
  if (stands === "not-carried") return false;
  return release.carries == null
    ? stands === "pending"
    : release.carries.includes(changeWorkKey(number));
}

/**
 * Who accepted a change and when: its accepted version's (no one drawn for a rule's accept or one
 * HQ names nobody for), or, while its Accept's check runs and HQ holds no accepted version yet, the
 * start of that check's build, by nobody named: HQ does not say who pressed Accept until then.
 * Once HQ says new work stands since that Accept, the earlier Accept is no one's: the Draft waits
 * for its Accept again, and that Accept's check, while it runs, is the one drawn.
 */
function acceptedOf(
  change: WorkChangeRecord,
  names: Pick<WorkChangeFacts, "person" | "picture">,
  /** HQ keeps that Accept for its Mate's repair. */
  kept: boolean,
): { readonly by?: ProcessPerson | undefined; readonly at: string } | undefined {
  const build = change.previewBuild;
  const running =
    change.standing?.draft?.kind === "accepting" && build?.origin === "accept"
      ? { at: build.at }
      : undefined;
  if (change.standing?.change?.kind === "newer-work" && !kept) return running;
  const version = change.acceptedVersion;
  if (version !== undefined) {
    const at = acceptedTime({ acceptedVersion: version, previewBuild: build });
    return version.acceptedBy === undefined || version.byRule === true
      ? { at }
      : { by: namedPerson(version.acceptedBy, names), at };
  }
  return running;
}

/**
 * Whether its Draft waits for its Accept again: a void ended the Accept of this Draft
 * (`voidedAccept`), or new work stands since the accepted version (`newer-work`).
 */
const changedSinceAccept = ({ standing }: WorkChangeRecord): boolean =>
  standing?.draft?.voidedAccept !== undefined || standing?.change?.kind === "newer-work";

/** How its Accept's check ended without a verdict: HQ keeps it as its ready Draft's note until the next Accept or a clash. */
function endedCheck(
  change: WorkChangeRecord,
  names: Pick<WorkChangeFacts, "person" | "picture">,
): EndedCheck | undefined {
  const draft = change.standing?.draft;
  if (draft?.kind !== "ready") return undefined;
  if (draft.note === "could not build") return { is: "not-checked" };
  if (draft.note !== "stopped") return undefined;
  const by = change.previewBuild?.stoppedBy;
  return { is: "stopped", ...(by === undefined ? {} : { by: namedPerson(by, names) }) };
}

/** The pull request a change's Accept opened on GitHub, as its row draws it; none once GitHub closed it. */
export function openedPullRequest(
  pullRequest: Pick<HqPullRequest, "number" | "state" | "url"> | undefined,
): ProcessPullRequest | undefined {
  return pullRequest === undefined || pullRequest.state === "closed"
    ? undefined
    : { number: pullRequest.number, url: pullRequest.url };
}

/**
 * The check that runs: its build's start, whether HQ builds it again because main moved, whether
 * its build still waits queued, and whether its Mate waits to try its build again. A build that
 * runs goes on while its Mate's link is down, so only a queued one waits for its Mate.
 */
function runningCheck(change: WorkChangeRecord): {
  checkFrom?: string;
  rebuilding?: true;
  queued?: true;
  waitsForMate?: true;
  retry?: { at?: string };
} {
  const build = change.previewBuild;
  const queued = build?.state === "queued";
  const open = build !== undefined && (queued || build.state === "building");
  const draft = change.standing?.draft;
  const away =
    build?.wait === "offline" || (draft?.kind === "accepting" && draft.wait === "offline");
  return {
    ...(open ? { checkFrom: build.at } : {}),
    ...(queued ? { queued: true as const } : {}),
    ...(queued && away ? { waitsForMate: true as const } : {}),
    ...(open && build.wait === "unavailable"
      ? { retry: build.retryAt === undefined ? {} : { at: build.retryAt } }
      : {}),
    ...(change.standing?.change?.kind === "rebuilding" ||
    (change.standing?.draft?.kind === "accepting" && change.acceptedVersion !== undefined)
      ? { rebuilding: true as const }
      : {}),
  };
}

/**
 * Its Preview check part by part (`partName`): each part's last step, done once its health check
 * passed. A part runs only while its build is open: once the build ended, a step it left started
 * reads done where the build passed and failed where it did not. While it runs, its parts are
 * counted only where the set is known from the start, the parts its Mate stated it builds
 * (`selection`); without one the build reports parts as it reaches them, so it is the Preview alone,
 * failed where a part already failed, and no count grows while it counts.
 */
export function previewCheck(build: HqChange["previewBuild"]): ReadonlyArray<ProcessCheckPart> {
  if (build === undefined) return [{ name: PLACE_WORDS.preview, state: "queued" }];
  const open = build.state === "queued" || build.state === "building";
  const parts = new Map<string, ProcessCheckPart["state"]>();
  for (const { part } of open ? (build.selection ?? []) : []) parts.set(part, "queued");
  for (const step of build.steps ?? []) {
    if (parts.get(step.part) === "failed") continue;
    parts.set(
      step.part,
      step.state === "failed"
        ? "failed"
        : (step.state === "passed" && step.phase === "health") || build.state === "passed"
          ? "done"
          : open
            ? "running"
            : "failed",
    );
  }
  if (open && build.selection === undefined && parts.size > 0)
    return [
      {
        name: PLACE_WORDS.preview,
        state: [...parts.values()].includes("failed") ? "failed" : "running",
      },
    ];
  if (parts.size > 0)
    return [...parts].map(([hostname, state]) => ({ name: partName(hostname), state }));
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
  /** The request heading the turn the card stands at, or its chapter's task: its title. */
  readonly title: string;
  /** The Mate's turn runs. */
  readonly running: boolean;
  readonly workedMs?: number | undefined;
}

/**
 * What a conversation's work with no Draft yet draws, once its Mate changed code in a copy its chat
 * holds (`chatDraftlessWork`): talk, plans and audits draw nothing (d_68e34f45). While the Mate's
 * turn runs, a Draft card per copy; once it stops, one quiet line counting what the copies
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
        title,
        process: { process: "work", mate, owner, crew, at: "building", tookMs: workedMs },
      },
    })),
  };
}
