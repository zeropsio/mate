import { reposToldApart } from "./changeRepos.ts";
import { changeCheck, checkWords, type CheckWords } from "./checkWords.ts";
/**
 * A piece of work's card in its Mate's conversation: what leads it, what it is called, its Draft's
 * number, and where no chapter head says them the line and the card's word. One derivation for
 * every card; the steps under the head are `processSteps`'.
 *
 * A conversation becomes a work only once its Mate changes code (`draftlessWorkCards`): talk makes no
 * card. A change HQ reports stands at the moment its facts say (`workMoment`), assembled once from
 * HQ's record (`changeWorkProcess`, `changeWork.ts`).
 */
import type { GitMiss } from "../release.ts";
import { requestedChangesOf } from "../githubWait.ts";
import type { ChangeReleaseHistory } from "../changeHistory.ts";
import { changeListTone, type ChangeWords } from "../changeWords.ts";
import { nextReleaseOthers } from "../nextReleaseLinks.ts";
import { listWords } from "@t3tools/shared/listWords";
import type { HqChange, HqChangeNext, HqChangePress } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { Says } from "@t3tools/shared/says";
import { changeWorkKey, type HqWork, type HqWorkReach } from "@t3tools/shared/hqWork";

import { changePressWords, type PressContext } from "../applicationLadder.ts";
import type { CrewOnTask } from "../crew/crews.ts";
import { crewOnTaskWords } from "../crew/phrases.ts";
import { offeredPressWords } from "./changeReviewOffers.ts";
import { chatDraftlessWork, type MateWorkLine } from "../mateWork.ts";
import type { StandingReader } from "../standingReader.ts";
import type { ProcessMergeAsk } from "./mergeAsk.ts";
import { workBuildFailed, type WorkStep, type WorkStepPress } from "./workStep.ts";
import type { MergedGateState } from "./mergedGate.ts";

import {
  PROCESS_STEP_WORDS,
  ROLE_ACTORS,
  WORK_PHASE,
  type MergedSetup,
  WORK_PHASE_WORDS,
  type WorkStop,
  WORK_CARD_WORDS,
  workPhaseLine,
} from "../phaseWords.ts";
import { BUILD_PHASE_WORDS } from "../buildWords.ts";
import { partName } from "../recipeTier.ts";
import { acceptedTime } from "../acceptedTime.ts";
import { standingRungTone, workLiveStop, type WorkRungTone } from "./workLadder.ts";
import type {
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
  if (process.offered && "step" in process) {
    const {
      reading: { now },
      waits,
    } = process.offered;
    return stepStanding({
      state: process.step.state,
      word: now.label,
      tone: changeListTone(now),
      waits,
    });
  }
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
            word: "merging",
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

const updatePresses = (offers: ReadonlyArray<HqChangePress>): ReadonlyArray<ProcessPress> =>
  offers
    .filter((press) => press === "rebuild-merge" || press === "rebuild")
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

/** What the Mate is asked to fix: what the build itself wrote where it did, else what the card names. */
function failureOf(
  { word, label, line }: ChangeWords["now"],
  check: CheckWords | undefined,
): string {
  if (word === "github-checks-people") return label;
  if (!word.endsWith("failed-people") || check?.failure !== true) return line;
  const [first] = check.failed ?? [];
  if (first?.reason === undefined || first.reason === null)
    return check.detail ?? check.cause ?? label;
  return (check.parts?.length ?? 0) > 1 ? `${first.reason} (${first.part})` : first.reason;
}

export function offeredHold(
  reading: ChangeWords,
  step: WorkStep,
  who: ProcessWho,
  offers: readonly HqChangePress[],
  standing: HqChange["standing"] | undefined,
  repos?: readonly { readonly repo: string }[],
  check?: CheckWords,
): ProcessHold | undefined {
  const { now, facts } = reading;
  const repository = now.word === "github-off" || now.word === "github-refused";
  const review = requestedChangesOf(standing?.change, reading);
  const [press, also] = repository
    ? [holdPress(step.primary, "primary"), holdPress(step.secondary, "secondary")]
    : updatePresses(offers);
  const link: ProcessPress | undefined = review?.url
    ? { act: "open-review", label: "Open the review", look: "secondary", url: review.url }
    : (review || now.word === "github-review") && step.primary?.id === "open-pr"
      ? holdReviewPress(step.primary)
      : undefined;
  const failed = now.tone === "danger";
  const stands = failed || (now.tone === "warning" && !now.moving);
  if (!stands && !press && !link) return;
  return {
    word: now.label,
    failed,
    who,
    press,
    also: link ?? also,
    ...(stands && { reason: failureOf(now, check) }),
    ...(repository && step.github && { github: step.github }),
    ...((now.word === "clash-people" || now.word === "clash-handed") && {
      clash: true,
      clashIn: reposToldApart(facts.repos ?? [], repos),
    }),
  };
}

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
  /** Whose move it is now: a hold's step and the Board row's lead. */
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
  readonly said?: HqChange["said"];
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
        readonly buildId?: string | undefined;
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
  readonly release?:
    | (Pick<HqWork["release"], "tag" | "inFlight" | "reason" | "carries"> & {
        /** Its last one failed on the way to a Git production: how much of it was not pushed. */
        readonly missed?: GitMiss;
      })
    | undefined;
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
    ...(gate.g === "failed" && gate.pushes === true ? { missed: gate.missed ?? "none" } : {}),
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
  readonly offered?: WorkProcess["offered"];
  readonly number: number;
  /**
   * HQ's Work step of it (`workStep`): where HQ stands its work, in its cell's words. A state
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
  /** What stops it short of its merge, as HQ says it. */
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

const MERGES: ReadonlySet<string> = new Set(["merge", "ask", "take-back"]);

/** What HQ offers while a crew works in the change: no merge, nor an ask for one. */
const withoutMerge = (offered: NonNullable<WorkProcess["offered"]>) => ({
  ...offered,
  order: offered.order.filter((act) => !MERGES.has(act)),
  mergeAsking: undefined,
});

/**
 * The moment a change stands at: a Draft until accepted, and again while a crew's run is in it,
 * its check while it runs, checked until merged (Merge running in place while its merge is under
 * way), then merged and live, In main taking its time once the change says it. `null` for a change
 * that ended or never started: it has no steps.
 */
export function workMoment(frame: WorkFrame, change: WorkChangeFacts): WorkProcess | null {
  const record = change.record ?? {};
  const { offered } = change;
  const word = offered?.reading.now.word;
  const newerDraft =
    offered?.reading.facts.side === "draft" &&
    offered.reading.besideFacts?.side === "change" &&
    offered.check?.origin !== "accept";
  const repairing = word === "failed-mate" || word === "recheck-failed-mate";
  const merging =
    change.merging === true ||
    word === "merging" ||
    word === "merging-part" ||
    word === "merging-asked";
  const mergeFollows =
    offered?.check?.active &&
    (offered.check.origin === "accept" ? record.acceptWish === "merge" : record.automaticMerge);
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
    ...(offered && { offered: crewAtIt ? withoutMerge(offered) : offered }),
    ...frame,
    liveStop: workLiveStop(state, change.reach),
    // A change on its way into main cannot go back: no Send back while its merge is under way.
    ...(change.maySendBack === true && !merging && (offered || !mergeFollows)
      ? { maySendBack: true as const }
      : {}),
    ...(change.turn === undefined ? {} : { turn: change.turn }),
    ...(word === "github-optional-mate" &&
    record.next?.who === "mate" &&
    record.next.move === "describe"
      ? { mateFixes: true as const }
      : {}),
    ...(record.acceptWish === "merge" ? { fixMerges: true as const } : {}),
    ...(record.automaticMerge === true ? { mergesItself: true as const } : {}),
    ...(change.setup === true ? { setup: true as const } : {}),
    ...(change.design === true ? { design: true as const } : {}),
    ...(change.setup === true
      ? { setupVerdict: { setup: change.setupVerdict, reach: change.reach } }
      : {}),
  } as const;
  const check = state === "merged" || state === "live" ? changeCheck(record) : offered?.check;
  const accepted = acceptedOf(record, change, check, newerDraft);
  const checkRuns = check?.active === true;
  const stage = workStage(record.work);
  const release = carryingRelease(record.work, change.number, change.nextRelease);
  const others = nextReleaseOthers(change.nextRelease?.release?.carries, change.number);
  // Each time a release took it live and a roll back took it out, before where it stands now.
  const before = change.releases?.before ?? [];
  const checking = checkRuns;
  const checkPassed = check?.says.word === "passed";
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
  const step: ProcessWorkStep = {
    ...change.step,
    state,
    ...(crewAtIt && !offered ? { waits: false } : {}),
  };
  // An open setup change is never a Draft: no Accept and no Preview check stand on it.
  if (change.setup === true && (state === "making" || state === "checked"))
    return {
      ...work,
      step,
      at: "setup",
      ...(change.builtMs === undefined ? {} : { tookMs: change.builtMs }),
      by:
        word === "waits-setup"
          ? "setup"
          : word === "filling" || word === "judging"
            ? "hq"
            : word === "refused-mate" || word === "clash-mate"
              ? "mate"
              : word === "refused-people"
                ? "review"
                : word === "setup-mergeable"
                  ? "merger"
                  : word === "nobody-merges"
                    ? "no-merger"
                    : "nobody",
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
            ...(newerDraft || word === "accept-undone"
              ? { changedSinceAccept: true as const }
              : {}),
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
          ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
          ...(crewAtIt ? { changing: true } : {}),
        };
      return {
        ...work,
        step,
        at: "checked",
        accepted: accepted ?? {},
        ...(change.pullRequest === undefined ? {} : { pullRequest: change.pullRequest }),
        ...(!checkPassed ? { checkNotPassed: true } : {}),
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
  const first = presses.find((press) => press === "accept" || press === "accept-merge");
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
    return {
      ...(failed == null ? {} : { tag: failed }),
      state: "failed",
      ...(release?.missed === undefined ? {} : { missed: release.missed }),
    };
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
  check: ReturnType<typeof checkWords>,
  newerDraft: boolean,
): { readonly by?: ProcessPerson | undefined; readonly at: string } | undefined {
  const build = change.previewBuild;
  const running = check?.active && build?.origin === "accept" ? { at: build.at } : undefined;
  if (newerDraft) return running;
  const version = change.acceptedVersion;
  if (version !== undefined) {
    const at = acceptedTime({ acceptedVersion: version, previewBuild: build });
    return version.acceptedBy === undefined || version.byRule === true
      ? { at }
      : { by: namedPerson(version.acceptedBy, names), at };
  }
  return running;
}

/** The pull request a change's Accept opened on GitHub, as its row draws it; none once GitHub closed it. */
export function openedPullRequest(
  pullRequest: Pick<HqPullRequest, "number" | "state" | "url"> | undefined,
): ProcessPullRequest | undefined {
  return pullRequest === undefined || pullRequest.state === "closed"
    ? undefined
    : { number: pullRequest.number, url: pullRequest.url };
}

export function previewCheck(build: HqChange["previewBuild"]): ReadonlyArray<ProcessCheckPart> {
  const check = checkWords(build);
  if (!check) return [];
  const parts = new Map<string, ProcessCheckPart["state"]>();
  for (const { part, phase, state } of check.steps ?? []) {
    if (parts.get(part) === "failed") continue;
    parts.set(
      part,
      state === "passed" && phase === "health"
        ? "done"
        : state === "failed" || state === "stopped" || state === "unfinished"
          ? state
          : check.active && check.says.moving
            ? "running"
            : "queued",
    );
  }
  for (const { part, outcome } of check.parts ?? []) {
    parts.set(part, outcome === "ok" ? "done" : outcome === "failed" ? "failed" : "unfinished");
  }
  return [...parts].map(([hostname, state]) => ({ name: partName(hostname), state }));
}

type CheckStep = ProcessCheckPart & { readonly reason?: string | undefined };

export function previewCheckSteps(build: HqChange["previewBuild"]): ReadonlyArray<CheckStep> {
  const check = checkWords(build);
  if (!check) return [];
  const phases = ["build", "deploy", "health"] as const;
  return phases.flatMap((phase): CheckStep[] => {
    const reached = check.steps?.filter((step) => step.phase === phase) ?? [];
    const failed = check.failed?.filter((part) => part.phase === phase) ?? [];
    const name = BUILD_PHASE_WORDS[phase];
    if (failed.length || reached.some((step) => step.state === "failed")) {
      const reason = failed
        .map((part) => [partName(part.part), part.reason].filter(Boolean).join(" · "))
        .join("\n");
      return [{ name, state: "failed", ...(reason && { reason }) }];
    }
    if (!reached.length) return [];
    const state = reached.find((step) => step.state !== "passed")?.state;
    return [
      {
        name,
        state:
          state === "started"
            ? check.says.moving
              ? "running"
              : "queued"
            : state === "stopped" || state === "unfinished"
              ? state
              : "done",
      },
    ];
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
