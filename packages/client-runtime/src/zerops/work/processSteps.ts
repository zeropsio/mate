/**
 * The one derivation of a piece of work's steps: the steps of the stop a piece of work stands at, each with
 * its mark, its act, who does it, how long it took and, on the reader's own step, its
 * presses. One function feeds a work's card, its sheet's Now, the release sheet and a crew's
 * set-up; surfaces draw its answer (`ProcessLine`, `ChangeCard`) and never pick a step, a press
 * or an open row of their own.
 *
 * Its input is what the work's readers already know, said once per moment: a work in progress,
 * in review, merged or live; a release; a crew being set up. Each moment carries only its own
 * facts, so a step is never implied by a mix of flags.
 */
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { elapsedWords } from "@t3tools/shared/timeWords";

import { changePressWords } from "../applicationLadder.ts";
import type { ChangeLiveRelease, ChangeReleaseMove } from "../changeHistory.ts";
import { baseNote, baseNoteSummary } from "../baseNote.ts";
import { RELEASE_STATUS_UNKNOWN } from "../release.ts";
import type { RolloutStep } from "./releaseSteps.ts";
import type { GithubFreeMove } from "../standingTable.ts";
import { DEPLOY_NOT_BUILT } from "../flow/wayOut.ts";
import { SIGN_IN_WORDS } from "../signInWords.ts";
import { MERGE_ASK_WORDS, type ProcessMergeAsk } from "./mergeAsk.ts";
import type { ClashTurn } from "./workStep.ts";
import { CREW_PROCESS_WORDS, CREW_ROW_VERBS, crewRowVerbLine } from "../crew/phrases.ts";
import {
  LINK_WORDS,
  MAIN_CHECK_WORDS,
  PLACE_WORDS,
  PROCESS_PRESS_WORDS as PROCESS_PRESS,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  NOT_CHECKED_WORDS,
  STOPPED_WORD,
  type SetupMerged,
  type NamingWords,
  type WorkCellId,
  workPhaseLine,
} from "../phaseWords.ts";

/* ------------------------------------------------------------ input */

export interface ProcessMate {
  readonly id: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  /** Zerops lists it stopped (`matesStopped`): what waits on it says so. */
  readonly stopped?: true | undefined;
}

export interface ProcessPerson {
  readonly id: string;
  readonly name: string;
  readonly picture?: string | null | undefined;
}

/**
 * Whose a step is, as HQ names them: a person, the work's own Mate, or a role HQ names in place of
 * people (any merger, an Owner or Admin), by its words. Only a person wears a person's face.
 */
export type ProcessWho =
  | { readonly kind: "person"; readonly person: ProcessPerson }
  | { readonly kind: "mate" }
  | { readonly kind: "role"; readonly words: string }
  /** It goes on by itself, or HQ did not say: no surface names anyone. */
  | { readonly kind: "nobody" };

/** A crew: its name, its lead (if it has one) and its builders, faces in that order. */
export interface ProcessCrew {
  readonly name: string;
  readonly lead?: ProcessMate | undefined;
  readonly builders: ReadonlyArray<ProcessMate>;
  /**
   * Its run works in this change now (`crewsInDrafts`), by its Mate's environment and the
   * crew's id, whose feed tells the run: the change stands a Draft whose next step is the crew's
   * until the run ends, accepted or not (`workMoment`). Absent for a crew that only built it.
   */
  readonly run?: { readonly environmentId: string; readonly crewId: string } | undefined;
  /**
   * Its last run in this Draft ended (finished or stopped), with `pieces` of its pieces in the
   * Mate's code (`crewsInDrafts`), by the feed that tells them: the crew's part is the Draft's
   * history, no longer who works on it. Absent while the run is on, and for a crew that never ran
   * in it.
   */
  readonly built?:
    | {
        /** `null` where its Mate does not say how many. */
        readonly pieces: number | null;
        readonly environmentId: string;
        readonly crewId: string;
      }
    | undefined;
}

/**
 * What a Draft's Accept waits on where nothing says its Mate is changing it now: its copy's
 * conversation at work (`work`, any edit it makes lands there), the usage limit the rework
 * known to work on it is paused for, until `at` (`resume`; `null`: no time known), or only HQ's
 * word that its Mate has not handed it over, no turn of its Mate known at work on it (`finish`:
 * its turn may have ended, or the reader cannot see it).
 */
export type ProcessMateWait =
  | { readonly on: "work" }
  | { readonly on: "resume"; readonly at: number | null }
  | { readonly on: "finish" };

/** Who reads the block, the time it is read at, and how a clock time is written for them. */
export interface ProcessReader {
  readonly person: ProcessPerson;
  readonly now: number;
  readonly clock: (iso: string) => string;
  /**
   * `false` where the reader cannot ask the work's Mate (not their own, or a conversation they do
   * not write): no Ask ‹Mate› press is drawn for them, which would do nothing.
   */
  readonly asks?: false | undefined;
  /**
   * `true` where the work's Mate needs the reader's sign-in before it can be asked (`asks` is then
   * `false`): the press that would ask it is Sign in.
   */
  readonly signIn?: true | undefined;
}

/** A press that asks the work's Mate, drawn only for a reader who can ask it. */
function askable(reader: ProcessReader, press: ProcessPress): boolean {
  return reader.asks !== false || (press.act !== "ask-to-change" && press.act !== "ask-to-fix");
}

/** The acts that wake the work's Mate: one that needs the reader's sign-in takes none of them. */
const MATE_WAKING_ACTS: ReadonlySet<ProcessAct> = new Set<ProcessAct>([
  "ask-to-change",
  "ask-to-fix",
]);

/**
 * A hold's press, wherever it is drawn (the sheet's step, the work's card): Sign in where its Mate
 * needs the reader's sign-in before it can be woken, else its own where the reader may press it.
 */
export function holdPresses(
  reader: ProcessReader,
  press: ProcessPress | undefined,
): ProcessPress[] {
  if (press === undefined) return [];
  if (reader.signIn === true && MATE_WAKING_ACTS.has(press.act))
    return [{ act: "sign-in", label: SIGN_IN_WORDS.press, look: press.look }];
  return askable(reader, press) ? [press] : [];
}

export interface ProcessCheckPart {
  readonly name: string;
  readonly state: "queued" | "running" | "done" | "failed";
  readonly tookMs?: number | undefined;
}

/**
 * One repository of a change with several, in HQ's merge order: still to merge, or merged there and
 * where (`in Mate`, or `on GitHub` where GitHub merged a head no person merged in Mate).
 */
export interface ProcessRepoMerge {
  readonly repo: string;
  readonly merged?: "in Mate" | "on GitHub" | undefined;
}

/**
 * Main's GitHub checks on a forced merge's commit, one repository's, as HQ last read them
 * (`merge.repos[].ci`): `repo` only where the change has several.
 */
export interface ProcessMainCheck {
  readonly repo?: string | undefined;
  readonly verdict: "none" | "running" | "passed" | "failed" | "unreadable";
  readonly done: number;
  readonly total: number;
  readonly failed: ReadonlyArray<{ readonly name: string; readonly url: string | null }>;
  readonly reason: string | null;
  readonly watch: "watching" | "finished" | "stopped";
}

/** Where Stage stands with a merged change; none where HQ holds no Stage evidence: it draws no row. */
export type ProcessStage = "running" | "done" | "failed";

/** The pull request its Accept opened on GitHub; `at` only where HQ says when. */
export interface ProcessPullRequest {
  readonly number: number;
  /** Its page on GitHub, which its step's tag opens. */
  readonly url: string;
  readonly at?: string | undefined;
}

/** Who accepted a change and when; nobody where a rule did, so no person is named for it. */
export interface ProcessAccepted {
  readonly by?: ProcessPerson | undefined;
  readonly at?: string | undefined;
}

/**
 * The steps a merged change took before main, as HQ recorded them: its Accept, its pull request
 * and its Preview check. `checkParts` is set only when that check passed.
 */
export interface ProcessWayIn {
  readonly accepted?: ProcessAccepted | undefined;
  readonly pullRequest?: ProcessPullRequest | undefined;
  readonly checkParts?: number | undefined;
}

/**
 * HQ's Work step of a change, as its line stands it: its Work state, which lights the line's stop,
 * and its cell's word, ink and turn (`workStep`). Every moment HQ stands carries it.
 */
export interface ProcessWorkStep {
  readonly state: "making" | "checked" | "merged" | "live";
  readonly word: string;
  readonly summary?: string | undefined;
  readonly tone: "busy" | "failed" | "quiet";
  /** Its step is the reader's turn. */
  readonly waits: boolean;
  /** HQ's cell for its step (`workStep`): a rule's stopped Accept (D7) is no failed check. */
  readonly cell?: WorkCellId | undefined;
}

/** How the check of a Draft's last Accept ended without a verdict, by whom where HQ names them. */
export type EndedCheck =
  | { readonly is: "stopped"; readonly by?: ProcessPerson | undefined }
  | { readonly is: "not-checked" };

type WorkMoment =
  /** Not begun: its Mate (or its crew's lead) has yet to start building. */
  | { readonly at: "planning" }
  /** Being built, by the Mate or by a crew. */
  | { readonly at: "building"; readonly tookMs?: number | undefined }
  /** Worked; the Mate is opening its Draft. */
  | { readonly at: "opening"; readonly tookMs?: number | undefined }
  /** A Draft that waits for the person's Accept. */
  | {
      readonly at: "draft";
      readonly step: ProcessWorkStep;
      readonly tookMs?: number | undefined;
      readonly draft: number;
      /**
       * The Accepts HQ offers the reader, where its host read them, in HQ's order and their words:
       * the first is the step's main press, a second (Accept and merge beside Accept) stands
       * beside it. Empty: HQ offers the reader none. Not read: one Accept, its owner's.
       */
      readonly accepts?: ReadonlyArray<ProcessAccept> | undefined;
      /** The Draft that holds it (HQ's `heldBy`): its work was combined into that one. */
      readonly heldBy?: number | undefined;
      /** HQ offers the reader Drop on it: the Accept step offers it last, quiet. */
      readonly mayDrop?: true | undefined;
      /** HQ offers the reader Let it try again, where its rule stopped its automatic Accept. */
      readonly mayTryAgain?: true | undefined;
      /** Its Mate is pushing to it now (HQ's D1, D10): Accept comes back once the push lands. */
      readonly changing?: true | undefined;
      /** Its Accept was just pressed here: Accept runs in place until HQ's record moves. */
      readonly accepting?: true | undefined;
      /** Merge now, unchecked, was pressed: its merge runs in place, no Accept said on the way. */
      readonly merging?: true | undefined;
      /** What its Accept waits on where nothing says its Mate is changing it now. */
      readonly mateWait?: ProcessMateWait | undefined;
      /** An earlier version was accepted, and it changed since. */
      readonly changedSinceAccept?: true | undefined;
      /** Its last Accept's check ended without a verdict, until its next Accept or a clash. */
      readonly endedCheck?: EndedCheck | undefined;
      /** The Drafts HQ combined into it (`baseNote`'s includes): accepting it accepts them too. */
      readonly includes?: ReadonlyArray<ProcessNamedDraft> | undefined;
      /** Its Accept's check failed before HQ recorded an accepted version: what holds it. */
      readonly hold?: ProcessHold | undefined;
    }
  /** Accepted: its check runs. */
  | {
      readonly at: "checking";
      readonly step: ProcessWorkStep;
      /** Who accepted it; none where a rule did: no act is put on a person who did not do it. */
      readonly accepted: ProcessAccepted;
      readonly pullRequest?: ProcessPullRequest | undefined;
      readonly check: ReadonlyArray<ProcessCheckPart>;
      /** When the check that runs began, its build's start: a recheck's is not its Accept's. */
      readonly checkFrom?: string | undefined;
      /** A version of it was checked before: main moved under that one, or a newer one is checked. */
      readonly rebuilding?: true | undefined;
      /** Its build waits queued at HQ: no Mate took it yet, so nothing of it builds. */
      readonly queued?: true | undefined;
      /** Its Mate is offline or stopped, and nobody else takes its queued build. */
      readonly waitsForMate?: true | undefined;
      /**
       * Zerops or one of its previews did not answer its build: its Mate tries again at `at`
       * (HQ's `retryAt`), nothing of it building meanwhile.
       */
      readonly retry?: { readonly at?: string | undefined } | undefined;
      /** HQ offers the reader Stop on its open build: the running check offers it, quiet. */
      readonly mayStop?: true | undefined;
      readonly hold?: ProcessHold | undefined;
      /** Its check failed and its Mate pushes to it again. */
      readonly changing?: true | undefined;
    }
  /** Its check passed: it waits for its merger. */
  | {
      readonly at: "checked";
      readonly step: ProcessWorkStep;
      /** Who accepted it; none where a rule did: no act is put on a person who did not do it. */
      readonly accepted: ProcessAccepted;
      readonly pullRequest?: ProcessPullRequest | undefined;
      readonly checkTookMs?: number | undefined;
      readonly checkParts: number;
      /** The parts its check built, by name: its preview's, until its Mate reports where they run. */
      readonly checkNames?: ReadonlyArray<string> | undefined;
      /**
       * HQ's latest check of its accepted version did not pass (`rebuild-failed`): it failed, the
       * build service did not answer, or it was brought over before the Preview existed and never
       * ran there; or the check its kept Accept took failed (a failed Draft HQ stands checked).
       * Its Check step stands where its hold says, never done.
       */
      readonly checkNotPassed?: true | undefined;
      /** Accepted to merge unchecked, HQ skipped its check: no Check step stands on its way. */
      readonly unchecked?: true | undefined;
      readonly merger: ProcessWho;
      /**
       * HQ offers the reader Merge on the version read: the merger's step draws Merge only then,
       * so no step offers a press its sheet cannot run.
       */
      readonly mayMerge?: true | undefined;
      /** What Merge does here, where HQ's delivery says more than the plain words (Stage follows). */
      readonly mergeSays?: string | undefined;
      /** Its repositories in HQ's merge order, where it has several: the Merge step names those left. */
      readonly repoMerges?: ReadonlyArray<ProcessRepoMerge> | undefined;
      readonly hold?: ProcessHold | undefined;
      /** Its Mate pushes to it again: its check failed, or it repairs it under the Accept HQ keeps. */
      readonly changing?: true | undefined;
      readonly mateWait?: ProcessMateWait | undefined;
      /** Its merge is under way (pressed, or HQ merging it) before main holds it: Merge runs in place. */
      readonly merging?: true | undefined;
      /** The unmerged Draft it is built on, which must merge first (HQ's C6c). */
      readonly waitsOn?: ProcessNamedDraft | undefined;
      /** Main already holds all of it: HQ offers nobody its Merge, and it ends dropped. */
      readonly nothingToMerge?: true | undefined;
      /** HQ offers the reader Drop on it: the one press left where there is nothing to merge. */
      readonly mayDrop?: true | undefined;
      /** Whom the reader may ask to merge it, and who is asked (`mergeAskOf`). */
      readonly mergeAsking?: ProcessMergeAsk | undefined;
    }
  /**
   * A setup change, open: never a Draft, so no Accept and no Preview check. HQ merges it by itself,
   * its Mate first repairs what HQ can't merge, or a person merges it, as HQ's next move says.
   */
  | {
      readonly at: "setup";
      readonly step: ProcessWorkStep;
      readonly tookMs?: number | undefined;
      /**
       * Who takes it into main now: HQ itself, HQ once the setup it builds on is in main, its Mate
       * repairing it first, a merger, the people HQ asks to review what it can't land, nobody HQ lets
       * merge it, nobody asked.
       */
      readonly by: "hq" | "setup" | "mate" | "merger" | "review" | "no-merger" | "nobody";
      /** The open change whose merge brings the setup it waits for (`by: "setup"`), where HQ names one. */
      readonly setupWith?: number | undefined;
      readonly merger: ProcessWho;
      /** HQ offers the reader Merge on it. */
      readonly mayMerge?: true | undefined;
      /** HQ offers the reader Drop on it: the review step offers it beside Merge. */
      readonly mayDrop?: true | undefined;
      /** Whom the reader may ask to merge it, and who is asked (`mergeAskOf`). */
      readonly mergeAsking?: ProcessMergeAsk | undefined;
      /** What Merge does here, where HQ's delivery says more than the plain words. */
      readonly mergeSays?: string | undefined;
      /** Its merge is under way before main holds it: Merge runs in place. */
      readonly merging?: true | undefined;
      readonly hold?: ProcessHold | undefined;
    }
  /** In main and built on Stage: it goes out with the next release. */
  | {
      readonly at: "merged";
      readonly step: ProcessWorkStep;
      readonly way?: ProcessWayIn | undefined;
      /** When main took it, once its change says (HQ may call it merged a moment before). */
      readonly inMainAt?: string | undefined;
      /** It was merged on GitHub, outside Mate: GitHub is the step's actor. */
      readonly onGithub?: boolean | undefined;
      /** Who merged it in Mate: the step's actor; none where a rule did, or HQ named nobody. */
      readonly mergedBy?: ProcessPerson | undefined;
      /** Its repositories, where it has several: In main says who merged each where GitHub merged one. */
      readonly repoMerges?: ReadonlyArray<ProcessRepoMerge> | undefined;
      /** Merged unchecked: main's GitHub checks on what it merged, each repository HQ reads them on. */
      readonly mainChecks?: ReadonlyArray<ProcessMainCheck> | undefined;
      readonly stage?: ProcessStage | undefined;
      readonly stageBuildMs?: number | undefined;
      /** Each time a release took it live and a roll back took it out, oldest first. */
      readonly history?: ReadonlyArray<ChangeReleaseMove> | undefined;
      /** The application has no Production yet: it runs on its Mate's main's preview alone. */
      readonly noProduction?: true | undefined;
      /** Production is deployed outside Mate: no release of Mate's takes it out. */
      readonly outsideProduction?: true | undefined;
      /** How many other merged changes go out with it in the next release, where HQ counts them. */
      readonly others?: number | undefined;
      /** The release that carries it next, where the application's releases say it. */
      readonly release?: {
        /**
         * Its version: the one in flight, or while it is only offered the one its slide makes, the
         * version every surface names it by; none while that is unread.
         */
        readonly tag?: string | undefined;
        readonly state: "ready" | "running" | "failed";
        readonly done?: number | undefined;
        readonly total?: number | undefined;
      };
    }
  | {
      readonly at: "live";
      readonly step: ProcessWorkStep;
      readonly way?: ProcessWayIn | undefined;
      readonly inMainAt?: string | undefined;
      /** It was merged on GitHub, outside Mate: GitHub is the step's actor. */
      readonly onGithub?: boolean | undefined;
      /** Who merged it in Mate: the step's actor; none where a rule did, or HQ named nobody. */
      readonly mergedBy?: ProcessPerson | undefined;
      /** Its repositories, where it has several: In main says who merged each where GitHub merged one. */
      readonly repoMerges?: ReadonlyArray<ProcessRepoMerge> | undefined;
      /** Merged unchecked: main's GitHub checks on what it merged, each repository HQ reads them on. */
      readonly mainChecks?: ReadonlyArray<ProcessMainCheck> | undefined;
      readonly stage?: ProcessStage | undefined;
      readonly stageBuildMs?: number | undefined;
      /** Each time a release took it live and a roll back took it out before, oldest first. */
      readonly history?: ReadonlyArray<ChangeReleaseMove> | undefined;
      /** The release that brought it there this time; absent where none is known. */
      readonly live?: ChangeLiveRelease | undefined;
    };

/** One Accept HQ offers on a Draft: a plain Accept, or one that merges once its check passes. */
export interface ProcessAccept {
  readonly act: "accept-draft" | "accept-merge" | "force-merge";
  readonly label: string;
  readonly sentence?: string | undefined;
}

/**
 * A builder's own piece, worked on its part: the builder who builds it, the place its check runs
 * on, and where that check stands. The Mate still opens its Draft.
 */
export interface ProcessPart {
  readonly builder: ProcessMate;
  readonly place: string;
  readonly check: "waiting" | "running" | "done" | "failed";
  /** Its builder asked something and waits for the answer: nobody builds it meanwhile. */
  readonly asks?: true | undefined;
  /**
   * Nobody is seen building it: `no-turn`, its builder's turn ended or was stopped before it was
   * built; `unseen`, its Mate is not reached, so it stands as it last said.
   */
  readonly rests?: "no-turn" | "unseen" | undefined;
  readonly checkTookMs?: number | undefined;
  /** The Mate's Draft holds it already: its landing went out on a branch of the origin. */
  readonly drafted?: true | undefined;
}

/** A piece of work: whose it is, who builds it and the moment it stands at. */
export type WorkProcess = {
  readonly process: "work";
  /** The Mate whose work it is: it opens the Draft. */
  readonly mate: ProcessMate;
  /** The person whose steps the person's steps are: who accepts it. */
  readonly owner: ProcessPerson;
  readonly crew?: ProcessCrew | undefined;
  /** A builder's own piece on its part: Work is the builder's, then its check on the part. */
  readonly part?: ProcessPart | undefined;
  /** Whether its line has a Live stop: HQ says it can reach Production (`workLiveStop`). */
  readonly liveStop?: boolean | undefined;
  /**
   * A change of the application's setup files (`isRecipeChange`): open, it stands at `setup`;
   * merged, where its application's Production takes it (`setupMergedWhere`); its Live stop stands
   * where HQ says a release carries it to Production (`reach`).
   */
  readonly setup?: true | undefined;
  /** That change is a design's own (`isDesignChange`): it holds no setup file, and nothing runs it. */
  readonly design?: true | undefined;
  /** What HQ's Work says of a merged setup change: its verdict on the merge and its reach. */
  readonly setupVerdict?: SetupMerged | undefined;
  /**
   * HQ offers the reader Send back (`may`), "Ask ‹Mate› to change it": on a ready Draft and in
   * every Pull request state, it withdraws the Accept and the reader's next message is the ask. None
   * while its merge is under way: a change on its way into main cannot go back.
   */
  readonly maySendBack?: true | undefined;
  /**
   * Git judges its head clashes with main, and whose turn it is (`clashTurn`): its Mate bringing
   * main in, or yet to take HQ's notice, while Accept or Merge waits; the people HQ hands it to, or
   * nobody, where its Mate takes no notice.
   */
  readonly clashes?: ClashTurn | undefined;
  /** HQ's next move is its Mate's, which asked a person something about it and waits. */
  readonly mateAsks?: true | undefined;
  /** What HQ couldn't merge is its Mate's to fix, by HQ's next move. */
  readonly mateFixes?: true | undefined;
  /** HQ keeps its Accept and merge for its Mate's fix: checked, the fix merges by itself. */
  readonly fixMerges?: true | undefined;
  /** HQ merges it by itself once what it waits on allows (`automaticMerge`): no Merge is anybody's to press. */
  readonly mergesItself?: true | undefined;
  /** Whom HQ names next (`changeWorkPeople`); absent where the host read no change. */
  readonly turn?: ProcessWho | undefined;
  /** Where it clashes with main, for a change of several repositories: "api and web". */
  readonly clashIn?: string | undefined;
  /** Where main moved since its check, for a change of several repositories. */
  readonly movedIn?: string | undefined;
} & WorkMoment;

/** An application's release: offered, running, failed or live. */
export interface ReleaseProcess {
  readonly process: "release";
  readonly tag: string;
  /** The version production runs now. */
  readonly from?: string | undefined;
  readonly at: "ready" | "running" | "failed" | "live";
  /** Who pressed Release, and when; absent while it is offered. */
  readonly released?: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /** Whether the reader may release (an offer is no ask: it stands only for who may take it). */
  readonly mayRelease: boolean;
  /** Who may, where the reader may not (`PROCESS_STEP.releaser`): its first step names them. */
  readonly releaser?: string | undefined;
  /** A roll back: an earlier version released again, its first step named so. */
  readonly rollback?: boolean | undefined;
  /** HQ cannot tell how it ended: the step it stopped on says so, never that it failed. */
  readonly unknown?: true;
  /** Its steps in production as HQ says them (`ReleaseRollout.steps`). */
  readonly steps: ReadonlyArray<RolloutStep>;
  /**
   * Where production is opened (`frontDoorOf`): its front door's own domain, without its scheme
   * (none where it answers only at its Zerops address, which is never printed), whether it is
   * open yet, and the part it is; none where no part stands for it.
   */
  readonly frontDoor?:
    | { readonly host: string | undefined; readonly part: string; readonly open: boolean }
    | undefined;
  /** Why its failed step failed, in HQ's words, where it said. */
  readonly cause?: string | undefined;
  /** HQ's cause of the failed job its steps draw (`deployCauseOf`): it names the failed step. */
  readonly finding?: string | undefined;
  /**
   * The surface offers the reader a way out on its failed step (`failedDeployWayOut`): the step is
   * theirs, its presses the surface's own (`ProcessLine`'s `yours`); otherwise a failed step alike
   * for everyone.
   */
  readonly failedYours?: boolean | undefined;
  /** What the failed step offers a reader it is not: presses that only read (Open the log). */
  readonly failedReads?: ReadonlyArray<ProcessPress> | undefined;
  /** The values added to production's vault for it, by key: its first step says them once pressed. */
  readonly added?: ReadonlyArray<string> | undefined;
}

/**
 * An application's first *Put live*: the reader's press, production set up (HQ's `put_live`
 * phases before its release), then its first release's steps in production, from ready to live.
 * The steps stand the same from the press to live: rings, a spinner, then ticks.
 */
export interface PutLiveProcess {
  readonly process: "put-live";
  /** Who pressed it and when; absent before the press, and after a stop it can be pressed again. */
  readonly started?: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /**
   * The reader has a press on the run: Put live, again after it stopped, or, while HQ's run
   * waits on them (`waitsOnReader`), its review or their Continue.
   */
  readonly mayPress: boolean;
  /** HQ's run stopped for the reader, at its release's review or for their Continue. */
  readonly waitsOnReader?: boolean | undefined;
  /** Setting production up; `since` (wall ms) while it runs, HQ's words where it stopped. */
  readonly setup:
    | { readonly state: "next" | "done" }
    | { readonly state: "now"; readonly since?: number | undefined }
    | { readonly state: "failed"; readonly cause: string };
  /** The services setting it up makes, by hostname. */
  readonly parts: ReadonlyArray<string>;
  /** Its first release's steps in production as HQ says them (`ReleaseRollout.steps`). */
  readonly steps: ReadonlyArray<RolloutStep>;
  /** When HQ made its first release (wall ms), which its build begins with: HQ times no step under way. */
  readonly releasedAt?: number | undefined;
  /** The first release's version, which its deploy puts in production. */
  readonly tag?: string | undefined;
  /** Where production answers once it is live. */
  readonly site?: { readonly host: string; readonly url: string } | undefined;
  /** The choice it goes with gives no part a public address; absent where that is not known here. */
  readonly unreached?: boolean | undefined;
  /** HQ says it is live and Zerops still opens its address: the last step goes on until it does. */
  readonly opening?: true | undefined;
  /** Why a step of its release failed, in HQ's words, where it said. */
  readonly cause?: string | undefined;
  /** HQ's cause of the failed job its release's steps draw (`deployCauseOf`): it names the step. */
  readonly finding?: string | undefined;
  /**
   * The sheet offers the reader a way out on its release's failed step (`failedDeployWayOut`),
   * as a release's sheet does (`ReleaseProcess.failedYours`).
   */
  readonly failedYours?: boolean | undefined;
}

/**
 * A project's Stage being added, in Put live's grammar: the reader's press, then the Stage set
 * up from its setup files (HQ's `environment` operation for tier `stage`). The steps stand the
 * same from the press to done.
 */
export interface AddStageProcess {
  readonly process: "add-stage";
  /** Who pressed it and when; absent before the press, and after a stop it can be pressed again. */
  readonly started?: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /**
   * The reader has the press: Add a Stage, again after it stopped, the ask to fix its setup, or,
   * where it waits for them (`waitsOnReader`), their Continue.
   */
  readonly mayPress: boolean;
  /** The set-up stopped for the reader: their step holds the press that moves it on. */
  readonly waitsOnReader?: boolean | undefined;
  /** Setting the Stage up; `since` (wall ms) while it runs, HQ's words where it stopped. */
  readonly setup:
    | { readonly state: "next" | "done" }
    | { readonly state: "now"; readonly since?: number | undefined }
    | { readonly state: "failed"; readonly cause: string };
  /** The services setting it up makes, by hostname. */
  readonly parts: ReadonlyArray<string>;
}

/** A crew being set up: a working copy per builder, then its first task. */
export interface CrewSetupProcess {
  readonly process: "crew-setup";
  readonly crew: ProcessCrew;
  /** The Mate that sets it up. */
  readonly mate: ProcessMate;
  /**
   * Who created it and when, where known: a crew records neither, so a surface says the person
   * whose sign-ins its crewmates run on (the one who could press Create crew), or nobody.
   */
  readonly created: { readonly by?: ProcessPerson | undefined; readonly at?: string | undefined };
  readonly builders: ReadonlyArray<{
    readonly mate: ProcessMate;
    readonly state: "queued" | "running" | "done" | "failed";
    readonly tookMs?: number | undefined;
    readonly reason?: string | undefined;
    /** A failed copy that was made and is gone since: the crew makes it again on Rebuild its copy. */
    readonly gone?: true | undefined;
  }>;
  /** `plan`: it was made for a task, whose plan its lead writes next; `task`: it waits for one. */
  readonly next: "plan" | "task";
}

/**
 * One crew piece in its own sheet: its builder builds it, then it waits for the person's Accept,
 * which adds it to the task's work.
 */
export interface PieceProcess {
  readonly process: "piece";
  readonly id: string;
  readonly builder: ProcessMate;
  /** Who accepts it: the task's owner. */
  readonly owner: ProcessPerson;
  /**
   * `queued`: its builder has not started it (it waits its turn, or goes again after a turn that
   * broke off); `waits`: its builder asked and waits for the answer (`waitsFor`), building nothing;
   * `held`: its builder's next turn waits for its Mate's update (`waitsFor`), building nothing;
   * `next-turn`: under way, its builder in no turn as its crew's pulse says, building nothing;
   * `stopped`: it stopped, or its run did, before it was built; `checks`: built, its builder done
   * with it, its check runs; `goes-in`: accepted, on its way into the Mate's code.
   */
  readonly at:
    | "queued"
    | "building"
    | "waits"
    | "held"
    | "next-turn"
    | "stopped"
    | "checks"
    | "review"
    | "goes-in"
    | "done";
  /** When its running check began (wall ms), where its Mate says. */
  readonly checkedSince?: number | undefined;
  /** Its check passed: the step stands done. Absent where it has none, or none is known. */
  readonly checked?: true | undefined;
  /** The Mate whose code it goes into, where its crew adds it by itself, by name. */
  readonly into?: string | undefined;
  /** Whose answer it `waits` for, or whose update it is `held` for: its Mate's, by name; absent: the person's answer. */
  readonly waitsFor?: string | undefined;
  /**
   * The crewmate who judges it at `review`, or will once it is checked, its Accept asked of nobody
   * meanwhile; absent: the person's. `now`: they have a turn on it; `words`: what they are at (`crewPieceReview`).
   */
  readonly reviewer?:
    | (Pick<ProcessMate, "id" | "name" | "tint"> & {
        readonly now: boolean;
        readonly words: string;
      })
    | undefined;
  readonly tookMs?: number | undefined;
}

export type ProcessInput =
  | WorkProcess
  | ReleaseProcess
  | PutLiveProcess
  | AddStageProcess
  | CrewSetupProcess
  | PieceProcess;

/* ------------------------------------------------------------ answer */

export type ProcessActor =
  | {
      readonly kind: "person";
      readonly name: string;
      readonly person: ProcessPerson;
    }
  | {
      readonly kind: "mate";
      readonly name: string;
      readonly mate: ProcessMate;
      readonly state: "idle" | "working" | "needs";
    }
  | { readonly kind: "crew"; readonly name: string; readonly crew: ProcessCrew }
  | { readonly kind: "place"; readonly name: string }
  | { readonly kind: "github"; readonly name: string }
  /** A role HQ names in place of people: its words, never a person's face. */
  | { readonly kind: "role"; readonly name: string };

/** Another Draft a moment names: its number, and its title once its own Work is read. */
export interface ProcessNamedDraft {
  readonly number: number;
  readonly title?: string | undefined;
}

/**
 * What stops an accepted change short of its merge, as HQ says it (a version that no longer builds
 * on main, a clash with main): its words, whose step it is, and their press. The check stops where
 * it stands and the step is theirs, in place of a check shown running and a merge it cannot reach.
 */
export interface ProcessHold {
  /** HQ's words for it, its turn left out ("no longer builds on main"). */
  readonly word: string;
  /** Something went wrong, rather than something to do. */
  readonly failed: boolean;
  /** Whose step it is. */
  readonly who: ProcessWho;
  /** What they press, where HQ asks it of them. */
  readonly press?: ProcessPress | undefined;
  /** The other way out beside it (Disconnect beside Unarchive on GitHub), drawn after it. */
  readonly also?: ProcessPress | undefined;
  /** What frees a change GitHub holds, whoever's step it is. */
  readonly github?: GithubFreeMove | undefined;
  /** Why it failed: why its check did, where its build says, or why its Merge did (`merge`). */
  readonly reason?: string | undefined;
  /** The repository whose check failed, or whose Merge did not land (`merge`), where there are several. */
  readonly repo?: string | undefined;
  /** Its check passed and its Merge did not land (HQ refused or ended it): the failure is the merge's. */
  readonly merge?: true | undefined;
  /** Its accepted version clashes with main (C8): what its Mate is asked to settle. */
  readonly clash?: true | undefined;
  /** Where it clashes, for a change of several repositories: "api and web". */
  readonly clashIn?: string | undefined;
  /** Its Mate took HQ's notice of the failure: it knows and is on it. */
  readonly told?: true | undefined;
  /** A quiet line after whose step it is: newer work its Mate has not handed over, and the version the press takes. */
  readonly remark?: string | undefined;
}

export type ProcessAct =
  | "accept-draft"
  | "accept-merge"
  | "force-merge"
  | "ask-to-change"
  | "drop"
  | "ask-to-fix"
  | "try-again"
  | "accept-piece"
  | "merge"
  | "ask-merge"
  | "take-back-ask"
  | "stop-check"
  | "what-changed"
  | "release"
  | "release-again"
  | "run-again"
  | "open-log"
  | "open-release"
  | "open-live-release"
  | "github-settings"
  | "open-repository"
  | "reconnect-github"
  | "disconnect-github"
  | "unarchive-github"
  | "check-github"
  | "open-review"
  | "rebuild-copy"
  | "sign-in"
  | "tell-crew"
  | "open-conversation"
  | "update-preview"
  | "update-merge"
  | "end";

/**
 * A press: what it does, its label and what happens on click. `primary` is the step's one filled
 * press, `secondary` beside it, `site` a secondary that opens a site, `quiet` a ghost, `more` a
 * quiet word with a chevron, `danger` one that ends what runs (an operation's End). `target` names
 * the row it acts on, `choice` an answer's choice.
 */
export interface ProcessPress {
  readonly act: ProcessAct;
  readonly label: string;
  readonly tip?: string | undefined;
  readonly look: "primary" | "secondary" | "quiet" | "more" | "danger";
  readonly target?: string | undefined;
  readonly choice?: string | undefined;
  /** The page on GitHub an open press opens in a new tab: the review that asked for changes. */
  readonly url?: string | undefined;
  /** Its act is on its way: the press holds until it answers (*Running again…*). */
  readonly disabled?: boolean | undefined;
}

/** What a press asks for: its act, and what it acts on where the act alone does not say. */
export type PressedAct = Pick<ProcessPress, "act" | "target" | "url"> & {
  /** Whom an ask to merge asks. */
  readonly people?: ReadonlyArray<string> | undefined;
};

export type ProcessStepMark = "done" | "running" | "waiting" | "yours" | "failed" | "stopped";

export type ProcessStepView =
  | {
      readonly kind: "step";
      readonly key: string;
      readonly mark: ProcessStepMark;
      readonly act: string;
      readonly actor?: ProcessActor | undefined;
      readonly meter?: { readonly done: number; readonly total: number } | undefined;
      readonly tag?: string | undefined;
      /** The page on GitHub its tag opens in a new tab: the pull request. */
      readonly tagUrl?: string | undefined;
      /** The press its tag is in Mate: the release a live change went out in opens its sheet. */
      readonly tagPress?: ProcessPress | undefined;
      readonly figure?: string | undefined;
      readonly time?: string | undefined;
      /** What went wrong at a failed step, after who does it. */
      readonly cause?: string | undefined;
      /** A quiet fact of the step, after who does it: the order a merge goes in. */
      readonly remark?: string | undefined;
      /** A quiet line under the step: what a release added to production's vault first. */
      readonly note?: NamingWords | undefined;
      /** The parts it acts on, as tags at its end: the services production is set up with. */
      readonly parts?: ReadonlyArray<string> | undefined;
      /** When a running step began (wall ms): its clock at its end ticks from it. */
      readonly since?: number | undefined;
      /** The address it reached, drawn as the place to open and copy, in the step's words' place. */
      readonly site?: { readonly host: string; readonly url: string } | undefined;
      /**
       * Somebody else's step whose merge the reader may ask for: a sheet stands the card's presses
       * under it (`ProcessLine`'s `yours`), as under the reader's own step.
       */
      readonly asks?: true | undefined;
      readonly presses: ReadonlyArray<ProcessPress>;
    }
  | {
      /**
       * The reader's own step: "You", its presses naming the act; titled by what went wrong where
       * it is a failure or a hold to clear.
       */
      readonly kind: "person";
      readonly key: string;
      readonly title: string;
      /** What the step does, as its row names it before and after it is the reader's: Accept, Merge. */
      readonly act: string;
      readonly person: ProcessPerson;
      readonly tone: "attention" | "failed";
      readonly cause?: string | undefined;
      /** A quiet fact of the step, after its presses: the order a merge goes in. */
      readonly remark?: string | undefined;
      readonly presses: ReadonlyArray<ProcessPress>;
      /** Its quiet presses, in order, at the line's end after `presses`. */
      readonly quiet?: ReadonlyArray<ProcessPress> | undefined;
      readonly opens?: ProcessPress | undefined;
    }
  | {
      readonly kind: "link";
      readonly key: string;
      readonly title: string;
      readonly meter?: { readonly done: number; readonly total: number } | undefined;
      readonly word?: string | undefined;
      readonly press: ProcessPress;
    };

export interface ProcessView {
  readonly steps: ReadonlyArray<ProcessStepView>;
  /** The step under way or waiting: a folded card shows it alone. */
  readonly current: number;
  /**
   * The colleague whose step the work waits at, still theirs to take (`current`): their face marks
   * it, and the card's line leads with it. None while the step is the reader's, runs, or names nobody.
   */
  readonly waitsFor?: ProcessPerson | undefined;
}

/* ------------------------------------------------------------ the derivation */

/** How long a step took: `40s`, `6m 20s`, `2m 05s`; whole minutes alone (`6m`), and from ten minutes on (`38m`). */
function processTook(ms: number): string;
function processTook(ms: number | undefined): string | undefined;
function processTook(ms: number | undefined): string | undefined {
  if (ms === undefined) return undefined;
  return ms >= 10 * 60_000 || (ms >= 60_000 && ms % 60_000 < 1000)
    ? elapsedWords(ms, { style: "compact", precision: "minute" })
    : elapsedWords(ms, { style: "clock", notation: "units" });
}

/** How long a step took, where something recorded it. */
function tookOf(ms: number | undefined): string | undefined {
  return ms === undefined ? undefined : processTook(ms);
}

const you = (reader: ProcessReader): ProcessActor => ({
  kind: "person",
  name: PROCESS_STEP.you,
  person: reader.person,
});
const personActor = (person: ProcessPerson, reader: ProcessReader): ProcessActor =>
  person.id === reader.person.id ? you(reader) : { kind: "person", name: person.name, person };
const mateActor = (
  mate: ProcessMate,
  state: "idle" | "working" | "needs" = "idle",
): ProcessActor => ({ kind: "mate", name: mate.name, mate, state });
/** Whose step it is, as its actor line names them: the work's Mate by its face, a role by its words. */
const whoActor = (
  who: ProcessWho,
  mate: ProcessMate,
  reader: ProcessReader,
): ProcessActor | undefined => {
  switch (who.kind) {
    case "person":
      return personActor(who.person, reader);
    case "mate":
      return mateActor(mate);
    case "role":
      return { kind: "role", name: who.words };
    case "nobody":
      return undefined;
  }
};
/**
 * Who merges, as the Merge step names them: the person HQ names, or its Mate; a role HQ names in
 * place of people ("a merger") names nobody, so the step says none.
 */
const mergerActor = (
  who: ProcessWho,
  mate: ProcessMate,
  reader: ProcessReader,
): ProcessActor | undefined => (who.kind === "role" ? undefined : whoActor(who, mate, reader));
/** The step is the reader's: only a person HQ names can be them. */
export const whoIsReader = (who: ProcessWho, reader: ProcessReader): boolean =>
  who.kind === "person" && who.person.id === reader.person.id;
const place = (name: string): ProcessActor => ({ kind: "place", name });
const GITHUB: ProcessActor = { kind: "github", name: PROCESS_STEP.github };

/** The step a sheet stands the card's presses at: the reader's own, or the merge they may ask for. */
export const holdsCardPresses = (item: ProcessStepView): boolean =>
  item.kind === "person" || (item.kind === "step" && item.asks === true);

type StepOf<Kind extends ProcessStepView["kind"]> = Extract<ProcessStepView, { kind: Kind }>;

function step(
  key: string,
  mark: ProcessStepMark,
  act: string,
  rest: Partial<Omit<StepOf<"step">, "kind" | "key" | "mark" | "act">> = {},
): StepOf<"step"> {
  return { kind: "step", key, mark, act, presses: [], ...rest };
}

const doneCount = (parts: ReadonlyArray<{ readonly state: string }>) =>
  parts.filter(({ state }) => state === "done").length;

/**
 * Description ›, on the step that stands for the work's code at each stop until it is live: Worked
 * on a Draft, Accepted, Merge, In main.
 */
const whatChanged: ProcessPress = {
  act: "what-changed",
  ...PROCESS_PRESS.whatChanged,
  look: "more",
};

/**
 * A work's steps as its sheet stands them: the sheet holds its Description as a section of its own
 * right under its steps, so no step offers it there again.
 */
function sheetSteps(steps: ReadonlyArray<ProcessStepView>): ReadonlyArray<ProcessStepView> {
  return steps.map((item) =>
    item.kind === "step" && item.presses.some(({ act }) => act === whatChanged.act)
      ? { ...item, presses: item.presses.filter(({ act }) => act !== whatChanged.act) }
      : item,
  );
}

function acceptedStep(
  accepted: ProcessAccepted,
  reader: ProcessReader,
  presses: ReadonlyArray<ProcessPress>,
): ProcessStepView {
  return step("accepted", "done", PROCESS_STEP.accepted, {
    ...(accepted.by === undefined ? {} : { actor: personActor(accepted.by, reader) }),
    time: accepted.at === undefined ? undefined : reader.clock(accepted.at),
    presses,
  });
}

function pullRequestSteps(
  pullRequest: ProcessPullRequest | undefined,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  if (pullRequest === undefined) return [];
  return [
    step("pull-request", "done", PROCESS_STEP.pullRequest, {
      actor: GITHUB,
      tag: `#${String(pullRequest.number)}`,
      tagUrl: pullRequest.url,
      time: pullRequest.at === undefined ? undefined : reader.clock(pullRequest.at),
    }),
  ];
}

/**
 * Its Preview check, passed: the tick and its word, and how many parts passed where it checked
 * more than one (a count wholly done draws its figures, never a bar); how long it took.
 */
function checked(parts: number, tookMs: number | undefined): StepOf<"step"> {
  return step("check", "done", PROCESS_STEP.checked, {
    actor: place(PLACE_WORDS.preview),
    meter: parts > 1 ? { done: parts, total: parts } : undefined,
    time: tookOf(tookMs),
  });
}

/**
 * A hold that failed is its Mate's to fix where the hold's step is the Mate's (HQ's next move gives
 * it the repair) or its run is known to be at it (`changing`).
 */
const mateFixes = (hold: ProcessHold, changing: boolean): boolean =>
  hold.failed && (hold.who.kind === "mate" || changing);

function endedCheckStep(ended: EndedCheck, reader: ProcessReader): ProcessStepView {
  if (ended.is === "not-checked") return step("check", "stopped", NOT_CHECKED_WORDS);
  return step(
    "check",
    "stopped",
    STOPPED_WORD,
    ended.by === undefined ? {} : { actor: personActor(ended.by, reader) },
  );
}

/** Its check, under way, with Stop where HQ offers it to the reader. */
function checkRunning(work: Extract<WorkProcess, { readonly at: "checking" }>): ProcessStepView {
  const stop = changePressWords("stop");
  return step("check", "running", PROCESS_STEP.check, {
    actor: place(PLACE_WORDS.preview),
    // The check runs its parts one after another: its meter stands at the part under way.
    meter: {
      done: doneCount(work.check) + (work.check.some(({ state }) => state === "running") ? 1 : 0),
      total: work.check.length,
    },
    presses:
      work.mayStop === true
        ? [{ act: "stop-check", label: stop.label, tip: stop.sentence, look: "quiet" }]
        : [],
  });
}

/** A crew's run in it: its Work is the crew's until the run ends, and its owner tells the crew. */
function crewStep(
  work: Pick<WorkProcess, "owner">,
  crew: ProcessCrew,
  builder: ProcessActor,
  reader: ProcessReader,
): ProcessStepView {
  return step("build", "running", PROCESS_STEP.build, {
    actor: builder,
    presses:
      work.owner.id === reader.person.id
        ? [
            {
              act: "tell-crew",
              ...PROCESS_PRESS.tellCrew(crew.lead?.name),
              look: "secondary",
            },
          ]
        : [],
  });
}

/** Its Mate's repair: at work while its run is known to be, and its conversation for who may open it. */
function fixStep(
  work: Pick<WorkProcess, "mate">,
  reader: ProcessReader,
  runs: boolean,
  hold: Pick<ProcessHold, "remark" | "also"> = {},
): ProcessStepView {
  return step("fix", runs ? "running" : "waiting", PROCESS_STEP.fix, {
    actor: mateActor(work.mate, runs ? "working" : "idle"),
    remark: hold.remark,
    presses: [
      ...(reader.asks === false
        ? []
        : [
            {
              act: "open-conversation" as const,
              ...PROCESS_PRESS.openConversation(work.mate.name),
              look: "quiet" as const,
            },
          ]),
      ...holdPresses(reader, hold.also),
    ],
  });
}

/** A hold's words as a step's title: HQ says them in lower case, within a line. */
function holdTitle(hold: ProcessHold): string {
  return hold.word.charAt(0).toUpperCase() + hold.word.slice(1);
}

/**
 * The person's step: for the reader it waits on, the one block of theirs — their face, "You" (or
 * the `title` that says what is wrong), their presses, the main one naming the act; for anyone
 * else, a row that names the act and who it waits on, with no presses but those HQ offers the
 * reader on it (`offered`: a hold's Check again or Merge), which are the reader's whoever's step it is.
 */
/** A press that opens a page (the review on GitHub) only reads: anyone may press it, whoever the step waits on. */
const opensPage = (press: ProcessPress) => press.url !== undefined;

function personsStep(
  key: string,
  act: string,
  owner: ProcessPerson,
  reader: ProcessReader,
  block: Omit<
    StepOf<"person">,
    "kind" | "key" | "title" | "act" | "person" | "tone" | "presses"
  > & {
    readonly tone?: StepOf<"person">["tone"];
    readonly title?: string | undefined;
    readonly presses?: ReadonlyArray<ProcessPress> | undefined;
    readonly offered?: ReadonlyArray<ProcessPress> | undefined;
  },
): ProcessStepView {
  const {
    title = PROCESS_STEP.you,
    tone = "attention",
    presses = [],
    offered = [],
    ...rest
  } = block;
  if (owner.id !== reader.person.id)
    return step(key, tone === "failed" ? "failed" : "waiting", block.title ?? act, {
      actor: personActor(owner, reader),
      remark: block.remark,
      presses: [...presses.filter(opensPage), ...offered],
    });
  return {
    kind: "person",
    key,
    title,
    act,
    person: reader.person,
    tone,
    ...rest,
    presses: [...presses, ...offered],
  };
}

/** A step HQ names someone for: a person's step as `personsStep` draws it, else a waiting row naming the Mate or the role. */
function whoseStep(
  key: string,
  title: string,
  who: ProcessWho,
  mate: ProcessMate,
  reader: ProcessReader,
  block: Parameters<typeof personsStep>[4],
): ProcessStepView {
  if (who.kind === "person") return personsStep(key, title, who.person, reader, block);
  return step(key, block.tone === "failed" ? "failed" : "waiting", title, {
    actor: whoActor(who, mate, reader),
    remark: block.remark,
    presses: [...(block.presses?.filter(opensPage) ?? []), ...(block.offered ?? [])],
  });
}

/** Drop, in the words every surface gives it, in the look its step gives it. */
function dropPress(look: ProcessPress["look"]): ProcessPress {
  const { label, sentence } = changePressWords("drop");
  return { act: "drop", label, tip: sentence, look };
}

type DraftWork = Extract<WorkProcess, { readonly at: "draft" }>;

/**
 * Who takes a Draft's Accept. Where its host read what HQ offers the reader (`accepts` given),
 * only HQ's offer makes it the reader's, whoever authored the work; without one it is its holder's
 * where another Draft holds it (`held`), else whom HQ names next (`turn`), else nobody's.
 * Where its host read no offers, its owner's, with one plain Accept.
 */
export type DraftAcceptor =
  | { readonly kind: "reader"; readonly accepts: ReadonlyArray<ProcessAccept> }
  | { readonly kind: "person"; readonly person: ProcessPerson }
  | { readonly kind: "role"; readonly words: string }
  | { readonly kind: "held"; readonly by: number }
  | { readonly kind: "nobody" };

export function draftAcceptor(work: DraftWork, reader: ProcessReader): DraftAcceptor {
  const owns = work.owner.id === reader.person.id;
  if (work.accepts === undefined) {
    const plain = changePressWords("accept");
    return owns
      ? {
          kind: "reader",
          accepts: [{ act: "accept-draft", label: plain.label, sentence: plain.sentence }],
        }
      : { kind: "person", person: work.owner };
  }
  if (work.accepts.length > 0) return { kind: "reader", accepts: work.accepts };
  if (work.heldBy !== undefined) return { kind: "held", by: work.heldBy };
  const { turn } = work;
  if (turn?.kind === "role") return turn;
  return turn?.kind === "person" && !whoIsReader(turn, reader) ? turn : { kind: "nobody" };
}

/** A Draft another Draft holds, in the words its relation has everywhere (`baseNote`). */
const heldDraftWords = (by: number): string => baseNoteSummary(baseNote({ heldBy: by }));

/**
 * The Accept step on a Draft, by who takes it (`draftAcceptor`): the reader's block with HQ's
 * Accepts (Accept and merge beside Accept where HQ offers both) and, quiet,
 * asking `changer` to change it, then Drop where HQ offers it; anyone else's a waiting row naming
 * them; a held Draft's a waiting row that says its holder; nobody's a waiting row naming nobody.
 */
function acceptDraft(work: DraftWork, reader: ProcessReader, changer: string): ProcessStepView {
  const acceptor = draftAcceptor(work, reader);
  const plain = changePressWords("accept").label;
  switch (acceptor.kind) {
    case "person":
      return step("accept", "waiting", plain, {
        actor: personActor(acceptor.person, reader),
      });
    case "role":
      return step("accept", "waiting", plain, { actor: { kind: "role", name: acceptor.words } });
    case "held":
      return step("accept", "waiting", heldDraftWords(acceptor.by));
    case "nobody":
      return step("accept", "waiting", plain);
    case "reader":
      break;
  }
  const accepts = acceptor.accepts.slice(0, 2).map((accept, index): ProcessPress => ({
    act: accept.act,
    label: accept.label,
    tip: accept.sentence,
    look: index === 0 ? "primary" : "secondary",
  }));
  return personsStep("accept", accepts[0]?.label ?? plain, reader.person, reader, {
    presses: accepts,
    quiet: [
      ...(work.mayTryAgain === true
        ? [{ act: "try-again" as const, ...changePressWords("try-again"), look: "quiet" as const }]
        : []),
      ...(reader.asks === false || work.maySendBack !== true
        ? []
        : [
            {
              act: "ask-to-change" as const,
              ...PROCESS_PRESS.askToChangeDraft(changer),
              look: "quiet" as const,
            },
          ]),
      ...(work.mayDrop === true ? [dropPress("quiet")] : []),
    ],
  });
}

/**
 * A builder's own piece through to its Draft: Work by the builder, its check on its part, then the
 * Mate opens the Draft, and the Draft waits for the person's Accept. Its other moments are any
 * work's.
 */
function partSteps(
  work: WorkProcess,
  part: ProcessPart,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> | undefined {
  const built = part.check !== "waiting";
  const build = (tookMs: number | undefined, presses: ReadonlyArray<ProcessPress> = []) =>
    step("build", built ? "done" : "running", built ? PROCESS_STEP.built : PROCESS_STEP.build, {
      actor: mateActor(
        part.builder,
        built || part.asks === true || part.rests !== undefined ? "idle" : "working",
      ),
      time: processTook(tookMs),
      presses,
    });
  const check = step(
    "check",
    part.check === "waiting" ? "waiting" : part.check,
    part.check === "done" ? PROCESS_STEP.checked : PROCESS_STEP.check,
    { actor: place(part.place), time: tookOf(part.checkTookMs) },
  );
  switch (work.at) {
    case "building":
      return [
        build(work.tookMs),
        check,
        step("open-draft", "waiting", PROCESS_STEP.openDraft, { actor: mateActor(work.mate) }),
      ];
    case "opening":
      return [
        build(work.tookMs),
        check,
        part.drafted === true
          ? step("open-draft", "done", PROCESS_STEP.draftOpened, { actor: mateActor(work.mate) })
          : step("open-draft", "running", PROCESS_STEP.openDraft, {
              actor: mateActor(work.mate, "working"),
            }),
      ];
    case "draft":
      return [
        build(work.tookMs, [whatChanged]),
        check,
        step("open-draft", "done", PROCESS_STEP.draftOpened, { actor: mateActor(work.mate) }),
        acceptDraft(work, reader, part.builder.name),
      ];
    default:
      return undefined;
  }
}

function workSteps(work: WorkProcess, reader: ProcessReader): ReadonlyArray<ProcessStepView> {
  const partOf = work.part === undefined ? undefined : partSteps(work, work.part, reader);
  if (partOf !== undefined) return partOf;
  // Who works on it now: its crew while the crew's run is in it, its Mate once that run ended.
  const builder: ProcessActor =
    work.crew === undefined || work.crew.built !== undefined
      ? mateActor(work.mate, "working")
      : { kind: "crew", name: work.crew.name, crew: work.crew };
  // A crew's run that ended in it is its history: one step of what the crew built, its faces.
  const crewBuilt =
    work.crew?.built === undefined
      ? []
      : [
          step("crew", "done", PROCESS_STEP.crewBuilt(work.crew.built.pieces), {
            actor: { kind: "crew", name: work.crew.name, crew: work.crew },
          }),
        ];
  const openDraft = (mark: "waiting" | "running" = "waiting") =>
    step("open-draft", mark, PROCESS_STEP.openDraft, {
      actor: mateActor(work.mate, mark === "running" ? "working" : "idle"),
    });
  switch (work.at) {
    case "planning": {
      const lead = work.crew?.lead;
      return [
        step("plan", "running", PROCESS_STEP.plan, {
          actor: lead === undefined ? undefined : mateActor(lead, "working"),
        }),
        step("build", "waiting", PROCESS_STEP.build, { actor: builder }),
        openDraft(),
      ];
    }
    case "building":
      return [
        step("build", "running", PROCESS_STEP.build, {
          actor: builder,
          time: processTook(work.tookMs),
        }),
        openDraft(),
      ];
    case "opening":
      return [
        step("build", "done", PROCESS_STEP.built, { actor: builder, time: tookOf(work.tookMs) }),
        openDraft("running"),
      ];
    case "draft":
      // A crew's run in it: its Work is the crew's, and so is the reader's part until the run
      // ends: no Accept stands waiting, and its owner tells the crew, never sends it back.
      if (work.changing === true && work.crew?.run !== undefined)
        return [crewStep(work, work.crew, builder, reader)];
      // Only HQ says its Mate has yet to finish it: its Work waits, nothing shown running.
      if (work.mateWait?.on === "finish")
        return [
          ...crewBuilt,
          step("build", "waiting", PROCESS_STEP.build, { actor: builder }),
          step("accept", "waiting", changePressWords("accept").label),
        ];
      // Its copy's conversation goes on, or its rework waits out a usage limit: its Work stands as
      // built, and its Accept waits with no press until it stops.
      if (work.mateWait !== undefined)
        return [
          ...crewBuilt,
          step("build", "done", PROCESS_STEP.built, { actor: builder, time: tookOf(work.tookMs) }),
          step("accept", "waiting", changePressWords("accept").label),
        ];
      // Its Mate is at it again: its Work runs, and its Accept waits with no press until it stops.
      if (work.changing === true)
        return [
          ...crewBuilt,
          step("build", "running", PROCESS_STEP.build, { actor: builder }),
          step("accept", "waiting", changePressWords("accept").label),
        ];
      return [
        ...crewBuilt,
        step("build", "done", PROCESS_STEP.built, {
          actor: builder,
          time: tookOf(work.tookMs),
          presses: [whatChanged],
        }),
        ...(work.endedCheck === undefined ? [] : [endedCheckStep(work.endedCheck, reader)]),
        acceptDraft(work, reader, work.mate.name),
      ];
    case "checking":
    case "checked": {
      const head = [
        acceptedStep(work.accepted, reader, [whatChanged]),
        ...pullRequestSteps(work.pullRequest, reader),
      ];
      // A crew's run in it: what it lands is checked and merged after the run; a check that runs
      // keeps its Stop.
      if (work.changing === true && work.crew?.run !== undefined)
        return [
          ...head,
          ...(work.at === "checking" && work.hold === undefined ? [checkRunning(work)] : []),
          crewStep(work, work.crew, builder, reader),
          mergeAhead(work, false),
        ];
      if (work.hold !== undefined) {
        const { hold } = work;
        // The check it holds did not pass: it stands at it, or HQ says it did not pass.
        const notPassed = work.at === "checking" || work.checkNotPassed === true;
        return [
          ...head,
          notPassed
            ? step("check", hold.failed ? "failed" : "stopped", PROCESS_STEP.check, {
                actor: place(PLACE_WORDS.preview),
              })
            : checked(work.checkParts, work.checkTookMs),
          notPassed && mateFixes(hold, work.changing === true)
            ? // A failed check its Mate repairs (HQ's next move is its, it took HQ's notice, or its
              // run is at it): its Fix, its face at work while its run is known to be, nobody
              // asked to ask it, and its conversation for a reader who may open it.
              fixStep(work, reader, work.changing === true, hold)
            : whoseStep("hold", holdTitle(hold), hold.who, work.mate, reader, {
                title: holdTitle(hold),
                tone: hold.failed ? "failed" : "attention",
                remark: hold.remark,
                offered: [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)],
              }),
          mergeAhead(
            work,
            hold.failed === true,
            work.at === "checked"
              ? mergerActor(work.merger, work.mate, reader)
              : personActor(work.owner, reader),
          ),
        ];
      }
      if (work.at === "checking")
        return [
          ...head,
          checkRunning(work),
          mergeAhead(work, false, personActor(work.owner, reader)),
        ];
      // Its Mate repairs it under the Accept HQ keeps: the repair is checked before anybody merges.
      if (work.changing === true)
        return [
          ...head,
          fixStep(work, reader, work.mateWait === undefined),
          step("check", "waiting", PROCESS_STEP.check, { actor: place(PLACE_WORDS.preview) }),
          mergeAhead(work, true, mergerActor(work.merger, work.mate, reader)),
        ];
      // Several repositories merge one after another, called parts first: the step says the order
      // of those left, then each already merged and where (one merged on GitHub never blocks it).
      const remark = work.repoMerges === undefined ? undefined : mergeRemark(work.repoMerges);
      const order = remark === undefined ? {} : { remark };
      if (work.merging === true)
        return [
          ...head,
          ...(work.unchecked === true ? [] : [checked(work.checkParts, work.checkTookMs)]),
          step("merge", "running", PROCESS_STEP.merging, {
            actor: mergerActor(work.merger, work.mate, reader),
            ...order,
          }),
        ];
      // HQ compares it with a main that moved, a moment before its Merge: said on the step it holds.
      if (work.step.cell === "C3-judging")
        return [
          ...head,
          checked(work.checkParts, work.checkTookMs),
          { ...mergeAhead(work, false), remark: workPhaseLine(work.step) },
        ];
      return [
        ...head,
        checked(work.checkParts, work.checkTookMs),
        work.mergesItself === true && work.nothingToMerge !== true
          ? { ...mergeAhead(work, false), ...order }
          : mergerStep(work, reader, order),
      ];
    }
    case "setup":
      return setupSteps(work, reader);
    case "merged":
    case "live": {
      // Where GitHub merged one of its repositories outside Mate, In main says who merged each,
      // in place of one actor for them all.
      const mergedWhere = work.repoMerges === undefined ? undefined : mergedRemark(work.repoMerges);
      // The steps before main stay: who accepted it, its pull request and its passed check.
      // "What changed" stays on In main alone.
      const { way } = work;
      const head = [
        ...(way?.accepted === undefined ? [] : [acceptedStep(way.accepted, reader, [])]),
        ...pullRequestSteps(way?.pullRequest, reader),
        ...(way?.checkParts === undefined ? [] : [checked(way.checkParts, undefined)]),
        step("in-main", "done", PROCESS_STEP.inMain, {
          ...(mergedWhere !== undefined
            ? { remark: mergedWhere }
            : work.onGithub === true
              ? { actor: GITHUB }
              : work.mergedBy === undefined
                ? {}
                : { actor: personActor(work.mergedBy, reader) }),
          time: work.inMainAt === undefined ? undefined : reader.clock(work.inMainAt),
          presses: [whatChanged],
        }),
        ...(work.mainChecks ?? []).flatMap(mainCheckStep),
        ...(work.stage === undefined
          ? []
          : [
              step("stage-build", work.stage, PROCESS_STEP.stageBuild, {
                actor: place(PLACE_WORDS.stage),
                time: work.stage === "done" ? tookOf(work.stageBuildMs) : undefined,
              }),
            ]),
      ];
      // Each time a release took it live and a roll back took it out, at the release that did it.
      const history = (work.history ?? []).map((move) =>
        productionMoveStep(
          `${move.kind}-${move.tag}`,
          move.kind === "live" ? "done" : "stopped",
          move.kind === "live" ? PROCESS_STEP.liveIn : PROCESS_STEP.rolledBackIn,
          move,
          reader,
        ),
      );
      if (work.at === "live")
        return [
          ...head,
          ...history,
          // Production's door is Production's own: a live change's step names the release it went
          // live in, which opens that release's sheet, as its rule in the chat does.
          work.live === undefined
            ? step("live", "done", PROCESS_STEP.live, { actor: place(PLACE_WORDS.production) })
            : productionMoveStep(
                "live",
                "done",
                work.live.again === true ? PROCESS_STEP.liveAgainIn : PROCESS_STEP.liveIn,
                work.live,
                reader,
              ),
        ];
      const { release } = work;
      // No Production yet: no release takes it anywhere, its card says where it runs.
      if (release === undefined || work.noProduction === true) return [...head, ...history];
      return [
        ...head,
        ...history,
        {
          kind: "link",
          key: "goes-out",
          title:
            release.state === "ready" || release.tag === undefined
              ? LINK_WORDS.inRelease(release.tag, work.others)
              : PROCESS_STEP.goesOut(release.tag),
          meter:
            release.state === "running" && release.total !== undefined
              ? { done: release.done ?? 0, total: release.total }
              : undefined,
          word: release.state === "failed" ? PROCESS_STEP.releaseFailed : undefined,
          press: { act: "open-release", ...PROCESS_PRESS.openRelease(release.tag), look: "quiet" },
        },
      ];
    }
  }
}

/**
 * Main's GitHub checks after a merge nobody checked first: running with its count, the first check
 * that failed linked to its page on GitHub, unreadable or no longer watched with HQ's reason, passed
 * a quiet tick; nothing where no check reported and HQ is done watching.
 */
function mainCheckStep(ci: ProcessMainCheck): ReadonlyArray<ProcessStepView> {
  const key = `main-checks${ci.repo === undefined ? "" : `-${ci.repo}`}`;
  const remark = ci.repo;
  const reason = ci.reason ?? undefined;
  const count = ci.total > 0 ? { done: ci.done, total: ci.total } : undefined;
  switch (ci.verdict) {
    case "passed":
      return [step(key, "done", MAIN_CHECK_WORDS.passed, { remark })];
    case "failed": {
      const first = ci.failed[0];
      return [
        step(key, "failed", MAIN_CHECK_WORDS.failed(first?.name, ci.failed.length - 1), {
          remark,
          ...(first?.url == null ? {} : { tag: MAIN_CHECK_WORDS.details, tagUrl: first.url }),
        }),
      ];
    }
    case "unreadable":
      return [step(key, "stopped", MAIN_CHECK_WORDS.unreadable, { remark, cause: reason })];
    case "none":
    case "running":
      if (ci.watch === "watching")
        return [step(key, "running", MAIN_CHECK_WORDS.running, { remark, meter: count })];
      if (ci.watch === "stopped")
        return [
          step(key, "stopped", MAIN_CHECK_WORDS.stopped(ci.verdict === "none"), {
            remark,
            meter: count,
            cause: reason,
          }),
        ];
      return [];
  }
}

/**
 * A step a release made of a change in Production: the act, then the release's version, which
 * opens that release's sheet, and when it landed there where that is known.
 */
function productionMoveStep(
  key: string,
  mark: ProcessStepMark,
  act: string,
  release: ChangeLiveRelease | ChangeReleaseMove,
  reader: ProcessReader,
): ProcessStepView {
  return step(key, mark, act, {
    actor: place(PLACE_WORDS.production),
    time: release.at === undefined ? undefined : reader.clock(release.at),
    tag: release.tag,
    tagPress: { act: "open-live-release", label: release.tag, look: "quiet", target: release.tag },
  });
}

/**
 * The merger's Merge, the step a change ready to merge waits at: a role merges with nobody named;
 * a person's step offers Merge only where HQ offers it to the reader on the version read.
 */
/** An open change's Merge remark: its repositories left, in order, then each merged and where. */
function mergeRemark(repos: ReadonlyArray<ProcessRepoMerge>): string | undefined {
  const left = repos.flatMap(({ repo, merged }) => (merged === undefined ? [repo] : []));
  const parts = [
    ...(left.length === 0 ? [] : [PROCESS_STEP.mergeOrder(left)]),
    ...repos.flatMap(({ repo, merged }) =>
      merged === undefined ? [] : [PROCESS_STEP.repoMerged(repo, merged)],
    ),
  ];
  return parts.length === 0 ? undefined : parts.join(" · ");
}

/** A merged change's In main remark, only where GitHub merged one of its repositories: who merged each. */
function mergedRemark(repos: ReadonlyArray<ProcessRepoMerge>): string | undefined {
  if (!repos.some(({ merged }) => merged === "on GitHub")) return undefined;
  return repos
    .flatMap(({ repo, merged }) =>
      merged === undefined ? [] : [PROCESS_STEP.repoMerged(repo, merged)],
    )
    .join(" · ");
}

/** What a work says of its Merge, for the step that offers it or waits for whose it is. */
interface MergerWork {
  readonly merger: ProcessWho;
  readonly mate: ProcessMate;
  readonly mayMerge?: true | undefined;
  readonly mergeSays?: string | undefined;
  readonly nothingToMerge?: true | undefined;
  readonly mayDrop?: true | undefined;
  readonly mergeAsking?: ProcessMergeAsk | undefined;
}

/** That somebody is asked for its Merge, naming them where the step's own actor is not all of them. */
function askedSays({ merger, mergeAsking }: MergerWork): string | undefined {
  const asked = mergeAsking?.asked ?? [];
  if (asked.length === 0) return undefined;
  const named = merger.kind === "person" && asked.length === 1 && asked[0]?.id === merger.person.id;
  return MERGE_ASK_WORDS.asked(
    named ? [] : asked.map(({ name }) => name),
    mergeAsking?.mine === true,
  );
}

function mergerStep(
  work: MergerWork,
  reader: ProcessReader,
  order: { readonly remark?: string } = {},
): ProcessStepView {
  const merge = changePressWords("merge");
  if (work.nothingToMerge === true)
    return step("merge", "waiting", merge.label, {
      remark: PROCESS_STEP.nothingToMerge,
      ...(work.mayDrop === true ? { presses: [dropPress("quiet")] } : {}),
    });
  const asks = work.mergeAsking === undefined ? {} : { asks: true as const };
  const says = [askedSays(work), order.remark].filter((part) => part !== undefined);
  const remark = says.length === 0 ? {} : { remark: says.join(" · ") };
  if (work.merger.kind === "role")
    return step("merge", "waiting", merge.label, { ...remark, ...asks });
  const whose = whoseStep("merge", merge.label, work.merger, work.mate, reader, {
    ...(whoIsReader(work.merger, reader) ? order : remark),
    presses: mergePresses(work),
  });
  return whose.kind === "step" ? { ...whose, ...asks } : whose;
}

/**
 * Merge as a step offers it: only where HQ offers it to the reader, in what HQ's delivery says it
 * does here.
 */
function mergePresses(work: {
  readonly mayMerge?: true | undefined;
  readonly mergeSays?: string | undefined;
}): ReadonlyArray<ProcessPress> {
  const merge = changePressWords("merge");
  const press: ProcessPress = {
    act: "merge",
    label: merge.label,
    tip: work.mergeSays ?? merge.sentence,
    look: "primary",
  };
  return work.mayMerge === true ? [press] : [];
}

/** Nobody is asked to merge it: HQ merges it by itself, or its Mate repairs what stopped its merge. */
export const mergeAsksNobody = (work: Pick<WorkProcess, "mateFixes" | "mergesItself">): boolean =>
  work.mergesItself === true || work.mateFixes === true;

/** Merge by hand while `mergeAsksNobody`, only where HQ offers it to the reader: quiet, never the way on. */
const mergeNowPresses = (work: Parameters<typeof mergePresses>[0]): ReadonlyArray<ProcessPress> =>
  mergePresses(work).map((press) => ({
    ...press,
    label: PROCESS_STEP.mergeNow,
    look: "quiet" as const,
  }));

/**
 * What stands in Merge's place while nobody is to press it: HQ merges it once its Mate fixed what is
 * wrong (`troubled`), or by itself; else Merge, held.
 */
export function mergeWord(
  work: Pick<WorkProcess, "fixMerges" | "mergesItself">,
  troubled: boolean,
): string {
  if (work.fixMerges === true && (troubled || work.mergesItself !== true))
    return PROCESS_STEP.mergesOnceFixed;
  return work.mergesItself === true
    ? PROCESS_STEP.mergesAutomatically
    : changePressWords("merge").label;
}

/** Merge still ahead: a merge HQ makes by itself names nobody. */
function mergeAhead(
  work: Extract<WorkProcess, { readonly at: "checking" | "checked" }>,
  troubled: boolean,
  actor?: ProcessActor,
): StepOf<"step"> {
  const alone = work.mergesItself === true || work.fixMerges === true;
  return step("merge", "waiting", mergeWord(work, troubled), {
    ...(alone || actor === undefined ? {} : { actor }),
    ...(work.at === "checked" && mergeAsksNobody(work) ? { presses: mergeNowPresses(work) } : {}),
  });
}

/**
 * An open setup change's steps: its Mate's work, then its way into main. HQ merging it by itself
 * runs Merge; waiting for the setup it builds on, HQ's Merge waits, naming the change bringing it;
 * its Mate repairing it runs Fix before Merge; a merger's Merge is theirs to press, as on any
 * change; a hold (a merge HQ refused) stands before Merge. No Accept, no Preview check.
 */
function setupSteps(
  work: Extract<WorkProcess, { readonly at: "setup" }>,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const merge = changePressWords("merge");
  const worked = step("build", "done", PROCESS_STEP.built, {
    actor: mateActor(work.mate),
    time: tookOf(work.tookMs),
    presses: [whatChanged],
  });
  const merger =
    work.by === "merger" || work.by === "review"
      ? mergerActor(work.merger, work.mate, reader)
      : undefined;
  // HQ merges it by itself: nobody's step, so it names no one.
  const merges =
    work.by === "hq" || work.by === "setup" || work.by === "mate"
      ? PROCESS_STEP.mergesAutomatically
      : merge.label;
  if (work.merging === true)
    return [worked, step("merge", "running", PROCESS_STEP.merging, { actor: merger })];
  if (work.hold !== undefined) {
    const { hold } = work;
    return [
      worked,
      whoseStep("hold", holdTitle(hold), hold.who, work.mate, reader, {
        title: holdTitle(hold),
        tone: hold.failed ? "failed" : "attention",
        remark: hold.remark,
        offered: [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)],
      }),
      step("merge", "waiting", merges, { actor: merger }),
    ];
  }
  switch (work.by) {
    case "hq":
      return [worked, step("merge", "running", PROCESS_STEP.mergingAutomatically)];
    case "setup":
      // HQ's own merge waits; Merge is the reader's only where HQ offers it to them.
      return [
        worked,
        step("merge", "waiting", merges, {
          remark: PROCESS_STEP.setupFirst(work.setupWith),
          presses: mergeNowPresses(work),
        }),
      ];
    case "mate":
      return [
        worked,
        step("fix", "running", PROCESS_STEP.fix, { actor: mateActor(work.mate, "working") }),
        step("merge", "waiting", merges),
      ];
    case "merger":
      return [worked, mergerStep(work, reader)];
    case "review": {
      // The review HQ asks, of the reader or of others: Merge and Drop, each only as HQ offers it to the reader.
      const reviewed = mergerStep(work, reader);
      return [
        worked,
        work.mayDrop === true && "presses" in reviewed
          ? { ...reviewed, presses: [...reviewed.presses, dropPress("quiet")] }
          : reviewed,
      ];
    }
    case "no-merger":
      // HQ lets nobody merge it: it says so, with Drop where HQ offers it to the reader.
      return [
        worked,
        step("merge", "waiting", merge.label, {
          remark: PROCESS_STEP.noMerger,
          ...(work.mayDrop === true ? { presses: [dropPress("quiet")] } : {}),
        }),
      ];
    case "nobody":
      return [worked, step("merge", "waiting", merge.label)];
  }
}

/**
 * A release's steps (HQ's `ReleaseRollout.steps`) as its sheet draws them, whose head names Production:
 * its steps in production name no place of their own.
 */
function releaseStepViews(
  release: ReleaseProcess,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const figure = release.from === undefined ? undefined : `${release.from} → ${release.tag}`;
  const words = changePressWords("release", { tag: release.tag });
  const named = release.rollback === true ? PROCESS_STEP.rollback : PROCESS_STEP.release;
  const first: ProcessStepView =
    release.released === undefined
      ? release.mayRelease
        ? personsStep("release", named, reader.person, reader, {
            presses: [{ act: "release", label: words.label, tip: words.sentence, look: "primary" }],
          })
        : step(
            "release",
            "waiting",
            named,
            release.releaser === undefined
              ? {}
              : { actor: { kind: "role", name: release.releaser } },
          )
      : step(
          "release",
          "done",
          release.rollback === true ? PROCESS_STEP.rolledBack : PROCESS_STEP.released,
          {
            actor: personActor(release.released.by, reader),
            time: reader.clock(release.released.at),
            ...(release.added === undefined || release.added.length === 0
              ? {}
              : { note: PROCESS_STEP.valuesAdded(release.added) }),
          },
        );
  const rest = release.steps.map((fact): ProcessStepView => {
    const time = fact.at === null ? undefined : reader.clock(fact.at);
    if (fact.state === "failed" && release.unknown === true)
      return step(fact.name, "waiting", RELEASE_STATUS_UNKNOWN, {
        cause: release.cause,
        time,
        ...(release.failedYours === true ? { asks: true } : {}),
        presses: release.failedReads ?? [],
      });
    const act =
      fact.name !== "live"
        ? rolloutStepAct(fact.name, fact.state, release.finding)
        : fact.state === "failed"
          ? PROCESS_STEP.notLive
          : release.frontDoor === undefined || release.frontDoor.open
            ? PROCESS_STEP.liveAt(release.frontDoor?.host)
            : PROCESS_STEP.opensAt(release.frontDoor.host, release.frontDoor.part);
    if (fact.state === "failed") {
      // The reader's own step where the surface offers them a way out: its presses stand on it.
      if (release.failedYours === true)
        return {
          kind: "person",
          key: fact.name,
          title: act,
          act,
          person: reader.person,
          tone: "failed",
          cause: release.cause,
          presses: [],
        };
      // Its act names what failed, so no state word beside it: why, in HQ's words.
      return step(fact.name, "failed", act, {
        cause: release.cause,
        time,
        presses: release.failedReads ?? [],
      });
    }
    // Its Live step only says where: the sheet's head opens production, the way in.
    if (fact.name === "live")
      return fact.state === "done"
        ? step(fact.name, "done", act, { time })
        : step(fact.name, "waiting", act);
    return step(
      fact.name,
      fact.state === "done" ? "done" : fact.state === "now" ? "running" : "waiting",
      act,
      // Only a deploy moves one version to the next.
      { figure: fact.name === "deploy" && fact.state !== "now" ? figure : undefined, time },
    );
  });
  if (rest.length > 0) return [first, ...rest];
  // HQ gives no steps of an older release: how it did not go live stands alone.
  if (release.unknown === true)
    return [first, step("ended", "waiting", RELEASE_STATUS_UNKNOWN, { cause: release.cause })];
  return release.at === "failed"
    ? [first, step("ended", "failed", PROCESS_STEP.notLive, { cause: release.cause })]
    : [first];
}

/** The words of a Put live's own steps: production set up, then live at its address. */
const PUT_LIVE_STEP = {
  press: "Put live",
  started: "Started",
  setup: {
    next: "Set up Production",
    now: "Setting up Production",
    done: "Production set up",
    failed: "Set-up failed",
  },
  liveAhead: "Live at its own address",
  opening: "Getting its address",
  live: "Live",
} as const;

/**
 * A release's build, deploy or check step as every surface heads it: by its name and state, but a
 * build HQ's cause says Zerops never started (`deploy_not_built`) reads Didn't build, never a
 * build of the person's that failed.
 */
function rolloutStepAct(
  name: "build" | "deploy" | "check",
  state: RolloutStep["state"],
  finding: string | undefined,
): string {
  return state === "failed" && name === "build" && finding === DEPLOY_NOT_BUILT
    ? PROCESS_STEP.notBuilt
    : PROCESS_STEP.rolloutStep(name, state);
}

/**
 * A first Put live's steps as its sheet draws them: the reader's press (theirs while it is not
 * pressed, or once it stopped) or who started it, or where it went live once it did; production
 * set up; then its first release's steps in production (`releaseStepViews`' words), its deploy
 * naming the version once it is pressed. A step that stopped says why on its line.
 */
function putLiveSteps(run: PutLiveProcess, reader: ProcessReader): ReadonlyArray<ProcessStepView> {
  const failed = run.setup.state === "failed" || run.steps.some((fact) => fact.state === "failed");
  const first: ReadonlyArray<ProcessStepView> =
    (run.started === undefined || failed) && run.mayPress
      ? [personsStep("put-live", PUT_LIVE_STEP.press, reader.person, reader, { presses: [] })]
      : run.site !== undefined
        ? [step("site", "done", run.site.host, { site: run.site })]
        : run.started === undefined || failed
          ? []
          : [
              step("put-live", "done", PUT_LIVE_STEP.started, {
                actor: personActor(run.started.by, reader),
                time: reader.clock(run.started.at),
              }),
            ];
  const { setup } = run;
  const parts = run.parts.length === 0 ? undefined : run.parts;
  const setupStep =
    setup.state === "failed"
      ? step("setup", "failed", PUT_LIVE_STEP.setup.failed, { cause: setup.cause, parts })
      : step(
          "setup",
          setup.state === "done" ? "done" : setup.state === "now" ? "running" : "waiting",
          PUT_LIVE_STEP.setup[setup.state],
          { parts, since: setup.state === "now" ? setup.since : undefined },
        );
  const rest = run.steps.map((fact): ProcessStepView => {
    const time = fact.at === null ? undefined : reader.clock(fact.at);
    if (fact.name === "live")
      return fact.state === "failed"
        ? step(fact.name, "failed", PROCESS_STEP.notLive, { cause: run.cause })
        : fact.state === "done"
          ? run.opening === true
            ? step(fact.name, "running", PUT_LIVE_STEP.opening)
            : step(fact.name, "done", PUT_LIVE_STEP.live, { time })
          : step(
              fact.name,
              "waiting",
              run.unreached === false ? PUT_LIVE_STEP.liveAhead : PUT_LIVE_STEP.live,
            );
    const act = rolloutStepAct(fact.name, fact.state, run.finding);
    if (fact.state === "failed")
      return run.failedYours === true
        ? {
            kind: "person",
            key: fact.name,
            title: act,
            act,
            person: reader.person,
            tone: "failed",
            cause: run.cause,
            presses: [],
          }
        : step(fact.name, "failed", act, { cause: run.cause });
    return step(
      fact.name,
      fact.state === "done" ? "done" : fact.state === "now" ? "running" : "waiting",
      act,
      // The version is the press's to say until it is pressed, as a release's steps hold it back.
      {
        figure:
          fact.name === "deploy" && fact.state !== "now" && run.started !== undefined
            ? run.tag
            : undefined,
        since: fact.name === "build" && fact.state === "now" ? run.releasedAt : undefined,
        time,
      },
    );
  });
  const steps = [...first, setupStep, ...rest];
  if (run.waitsOnReader !== true || !run.mayPress) return steps;
  // Where the run stopped for the reader, their step holds the press that moves it on: before the
  // first step still ahead, so a step never waits on them without the means to act.
  const at = steps.findIndex((view) => view.kind === "step" && view.mark === "waiting");
  const yours = personsStep("yours", PROCESS_STEP.you, reader.person, reader, { presses: [] });
  return at < 0 ? [...steps, yours] : [...steps.slice(0, at), yours, ...steps.slice(at)];
}

/** The words of an Add a Stage's steps. */
const ADD_STAGE_STEP = {
  press: "Add a Stage",
  started: "Started",
  setup: {
    next: "Set up Stage",
    now: "Setting up Stage",
    done: "Stage set up",
    failed: "Set-up failed",
  },
} as const;

/**
 * An Add a Stage's steps: the reader's press (theirs while it is not pressed, or once it stopped)
 * or who started it, then the Stage set up with the parts it makes. A stop says why on its line;
 * one that waits for the reader holds their step, with its Continue, before the set-up.
 */
function addStageSteps(
  run: AddStageProcess,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const failed = run.setup.state === "failed";
  const first: ReadonlyArray<ProcessStepView> =
    run.mayPress && (run.started === undefined || failed)
      ? [personsStep("add-stage", ADD_STAGE_STEP.press, reader.person, reader, { presses: [] })]
      : run.started === undefined
        ? []
        : [
            step("add-stage", "done", ADD_STAGE_STEP.started, {
              actor: personActor(run.started.by, reader),
              time: reader.clock(run.started.at),
            }),
          ];
  const { setup } = run;
  const parts = run.parts.length === 0 ? undefined : run.parts;
  const yours =
    run.waitsOnReader === true && run.mayPress && run.started !== undefined && !failed
      ? [personsStep("yours", PROCESS_STEP.you, reader.person, reader, { presses: [] })]
      : [];
  return [
    ...first,
    ...yours,
    setup.state === "failed"
      ? step("setup", "failed", ADD_STAGE_STEP.setup.failed, { cause: setup.cause, parts })
      : step(
          "setup",
          setup.state === "done" ? "done" : setup.state === "now" ? "running" : "waiting",
          ADD_STAGE_STEP.setup[setup.state],
          { parts, since: setup.state === "now" ? setup.since : undefined },
        ),
  ];
}

function crewSetupSteps(
  setup: CrewSetupProcess,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const failures = setup.builders.filter(({ state }) => state === "failed");
  const failed = failures.length > 0;
  const done = doneCount(setup.builders);
  const ready = done === setup.builders.length;
  const by = setup.created.by;
  const mine = by !== undefined && by.id === reader.person.id;
  // A copy that could not be made is the Mate's to fix; one made and gone since, the crew's to make
  // again. Each is offered once, for the first copy it is for, to whoever created the crew.
  const gone = failures.find((builder) => builder.gone === true);
  const unmade = failures.find((builder) => builder.gone !== true);
  const fixes: ReadonlyArray<ProcessPress> = !mine
    ? []
    : [
        ...(unmade === undefined
          ? []
          : [
              {
                act: "ask-to-fix" as const,
                ...PROCESS_PRESS.askToFix(setup.mate.name),
                look: "primary" as const,
                target: unmade.mate.id,
              },
            ]),
        ...(gone === undefined
          ? []
          : [
              {
                act: "rebuild-copy" as const,
                label: CREW_ROW_VERBS.rebuildCopy,
                tip: crewRowVerbLine("rebuildCopy", setup.mate.name),
                look: unmade === undefined ? ("primary" as const) : ("secondary" as const),
                target: gone.mate.id,
              },
            ]),
      ];
  // The Mate makes the copies one after another, so the set-up took their times together.
  const took = setup.builders.every(({ tookMs }) => tookMs !== undefined)
    ? setup.builders.reduce((sum, { tookMs }) => sum + (tookMs ?? 0), 0)
    : undefined;
  // A task is given from the crew's own card once its copies stand (`crewTabLine`): here it
  // is only the step to come.
  const next: ProcessStepView =
    setup.next === "plan" && setup.crew.lead !== undefined
      ? step("plan", "waiting", PROCESS_STEP.plan, { actor: mateActor(setup.crew.lead) })
      : step("give-task", "waiting", CREW_PROCESS_WORDS.giveTask, {
          actor: by === undefined ? undefined : personActor(by, reader),
        });
  return [
    step("created", "done", CREW_PROCESS_WORDS.created, {
      actor: by === undefined ? undefined : personActor(by, reader),
      time: setup.created.at === undefined ? undefined : reader.clock(setup.created.at),
    }),
    step("set-up", failed ? "failed" : ready ? "done" : "running", CREW_PROCESS_WORDS.setUp, {
      actor: mateActor(setup.mate, ready || failed ? "idle" : "working"),
      // How many copies stand while they are made; once every one stands, how long it took. A time
      // not recorded, or copies that already stood, say none: no word reads as when it happened.
      meter: failed || ready ? undefined : { done, total: setup.builders.length },
      cause: failed
        ? failures
            .map((builder) => CREW_PROCESS_WORDS.copyFailed(builder.mate.name, builder.reason))
            .join(" ")
        : undefined,
      presses: fixes,
      time: ready && took !== undefined && took >= 1000 ? processTook(took) : undefined,
    }),
    next,
  ];
}

/**
 * A piece's own steps: Work by its builder, with the owner's Review ahead of it, then the owner's
 * Review with Accept once built; Stopped alone where its run stopped before it was built.
 */
function pieceSteps(piece: PieceProcess, reader: ProcessReader): ReadonlyArray<ProcessStepView> {
  // Its run stopped before it was built: its builder works on it no more, and nothing waits.
  if (piece.at === "stopped")
    return [
      step("build", "stopped", STOPPED_WORD, {
        actor: mateActor(piece.builder),
        time: tookOf(piece.tookMs),
      }),
    ];
  // Not started: its builder is not on it yet, and nothing of it has run.
  if (piece.at === "queued")
    return [
      step("build", "waiting", PROCESS_STEP.build, { actor: mateActor(piece.builder) }),
      step("review", "waiting", PROCESS_STEP.review, {
        actor: personActor(piece.owner, reader),
      }),
    ];
  if (
    piece.at === "building" ||
    piece.at === "waits" ||
    piece.at === "held" ||
    piece.at === "next-turn"
  )
    return [
      step("build", "running", PROCESS_STEP.build, {
        // Waiting for an answer, an update or its next turn, its builder is not at work: no ring
        // on its face.
        actor: mateActor(piece.builder, piece.at === "building" ? "working" : undefined),
        time: tookOf(piece.tookMs),
      }),
      step("review", "waiting", PROCESS_STEP.review, {
        actor: personActor(piece.owner, reader),
      }),
    ];
  const built = step("build", "done", PROCESS_STEP.built, {
    actor: mateActor(piece.builder),
    time: tookOf(piece.tookMs),
  });
  const { reviewer, into } = piece;
  const checked =
    piece.at === "checks"
      ? [step("check", "running", PROCESS_STEP.check, { since: piece.checkedSince })]
      : piece.checked === true
        ? [step("check", "done", PROCESS_STEP.checked)]
        : [];
  const goesIn = (mark: ProcessStepMark, act: (mate: string) => string) =>
    into === undefined ? [] : [step("into", mark, act(into))];
  if (piece.at === "done")
    return [built, ...checked, ...goesIn("done", CREW_PROCESS_WORDS.pieceWentIn)];
  // Its crew judges it, or the person once it is checked.
  const judged = (mark: ProcessStepMark) =>
    step("review", mark, mark === "done" ? PROCESS_STEP.reviewed : PROCESS_STEP.review, {
      actor:
        reviewer === undefined
          ? personActor(piece.owner, reader)
          : mateActor(reviewer, mark === "running" && reviewer.now ? "working" : undefined),
    });
  if (piece.at === "goes-in")
    return [
      built,
      ...checked,
      ...(reviewer === undefined ? [] : [judged("done")]),
      ...goesIn("running", CREW_PROCESS_WORDS.pieceGoesIn),
    ];
  if (piece.at === "checks" || reviewer !== undefined)
    return [
      built,
      ...checked,
      judged(piece.at === "checks" ? "waiting" : "running"),
      // Its person's Accept follows its crew's review, where the crew does not add it by itself.
      ...(into === undefined && reviewer !== undefined
        ? [
            step("accept", "waiting", PROCESS_STEP.review, {
              actor: personActor(piece.owner, reader),
            }),
          ]
        : goesIn("waiting", CREW_PROCESS_WORDS.pieceGoesIn)),
    ];
  return [
    built,
    ...checked,
    // The reader's Review holds the sheet's own presses (`ProcessLine`'s `yours`).
    personsStep("review", PROCESS_STEP.review, piece.owner, reader, { presses: [] }),
  ];
}

/** The step under way or waiting: the first running or failed one, or the reader's; else the first ahead; else the last. */
function currentOf(steps: ReadonlyArray<ProcessStepView>): number {
  const live = steps.findIndex(
    (item) =>
      item.kind === "person" ||
      (item.kind === "step" &&
        (item.mark === "running" || item.mark === "yours" || item.mark === "failed")),
  );
  if (live >= 0) return live;
  const ahead = steps.findIndex((item) => item.kind === "step" && item.mark === "waiting");
  return ahead >= 0 ? ahead : steps.length - 1;
}

export function processSteps(
  process: ProcessInput,
  reader: ProcessReader,
  options: {
    /** The steps stand in the work's sheet, which holds its Description as a section of its own. */
    readonly sheet?: boolean | undefined;
  } = {},
): ProcessView {
  const steps =
    process.process === "work"
      ? workSteps(process, reader)
      : process.process === "release"
        ? releaseStepViews(process, reader)
        : process.process === "put-live"
          ? putLiveSteps(process, reader)
          : process.process === "add-stage"
            ? addStageSteps(process, reader)
            : process.process === "piece"
              ? pieceSteps(process, reader)
              : crewSetupSteps(process, reader);
  const shown = options.sheet === true ? sheetSteps(steps) : steps;
  const current = currentOf(shown);
  const waitsFor = waitingOn(shown[current], reader);
  return { steps: shown, current, ...(waitsFor === undefined ? {} : { waitsFor }) };
}

/** Whom a step waits on: a colleague named for a step still to take, never the reader. */
function waitingOn(
  item: ProcessStepView | undefined,
  reader: ProcessReader,
): ProcessPerson | undefined {
  if (item?.kind !== "step" || item.mark !== "waiting" || item.actor?.kind !== "person")
    return undefined;
  return item.actor.person.id === reader.person.id ? undefined : item.actor.person;
}
