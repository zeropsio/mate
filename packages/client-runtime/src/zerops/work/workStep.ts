import {
  CLASHES_WITH_MAIN,
  type HqAcceptedVersionFacts,
  type HqChange,
  type HqMergeRoute,
} from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import { listWords } from "@t3tools/shared/listWords";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { HqWorkAsk, HqWorkRow, HqWorkVerdict } from "@t3tools/shared/hqWork";

import { changePressWords } from "../applicationLadder.ts";
import { buildReasonWords } from "../buildWords.ts";
import { knownRefusalWords } from "../hq/refusals.ts";
import { changePastActor, type StandingReader } from "../standingReader.ts";
import { changeReviewLook } from "../draftLook.ts";
import {
  NEED_WORDS,
  ROLE_ACTORS,
  workCellText,
  workTurnWord,
  WORK_PRESS_WORDS,
  type WorkCellId,
  type GithubTurn,
  VALUES_UNREAD,
} from "../phaseWords.ts";
import {
  acceptanceMode,
  acceptGoesOn,
  DISCONNECT_GITHUB,
  GITHUB_DISCONNECTED,
  githubFreeMove,
  type GithubFreeMove,
  notMergedReasonWords,
  RECONNECT_GITHUB,
  UNARCHIVE_ON_GITHUB,
} from "../standingTable.ts";
import { mergedInWords } from "../mergeRefusal.ts";
import { isDesignChange, isRecipeChange } from "../projectFlow.ts";
import { reposRead, reposToldApart, sideRepos } from "./changeRepos.ts";
import { FIX_WORDS } from "../repoConnection.ts";
import { requestedChangesOf, requiredChecksOf } from "../githubWait.ts";
import { changeReviewWriteOffers, workRevisionInProgress } from "./changeReviewOffers.ts";
import { gitStageForMerge, stageLine, type StageStanding } from "./stageLine.ts";
import { workAftermath, type ChangeWrite } from "./workDrop.ts";

/**
 * The one press that answers each Work ask, and the need word every row that lists the ask ends
 * in: that press's own act, said short ("a need word is the press you would make"). The step's
 * presses (`workStep`), the card's hold (`workHold`) and every list's row (`workNeedWord`) read
 * their words here. `phrase` says the act on the work it waits for, where a list leads with it;
 * `cause`, where one press frees every work the ask holds, names what holds them all.
 */
/** A release that gave way on its own: nobody read a plan, so the next release is Production's to start. */
const PUT_LIVE_MOVED: Readonly<Record<string, string>> = {
  production_moved: "Production changed meanwhile. Release it from Production.",
  release_plan_changed: "Production changed meanwhile. Release it from Production.",
  group_moved: "What goes out changed meanwhile. Release it from Production.",
  candidate_moved: "What goes out changed meanwhile. Release it from Production.",
};

/** A Draft its Mate pushed since Accept that stands ready, or whose Accept runs: the way on. */
const NEWER_DRAFT_STANDS: ReadonlySet<string> = new Set(["ready", "accepting"]);

/**
 * Whether its Accept's or a Rebuild's Preview check is under way: HQ stands its Draft at accepting
 * (from the Accept's own answer on, before any build exists), or its build is queued or building.
 * The one answer the card's path and its Open read.
 */
export function previewCheckRuns(change: {
  readonly standing?:
    | { readonly draft?: { readonly kind: string } | null | undefined }
    | null
    | undefined;
  readonly previewBuild?: Pick<NonNullable<HqChange["previewBuild"]>, "state"> | undefined;
}): boolean {
  const state = change.previewBuild?.state;
  return change.standing?.draft?.kind === "accepting" || state === "queued" || state === "building";
}

/**
 * Whether its Preview build failed and HQ keeps its Accept (_A failed build keeps the Accept_): HQ
 * stands its Draft `failed` at the build's head, or, for a failed Rebuild, names no newer Draft.
 * Anything else ended the kept Accept: a send-back (Ask) stands the same head `working` beside the
 * same failed build, a repair push moves the head, and a hand-back stands it `ready`.
 */
export function previewFailureKept(change: {
  readonly standing?:
    | { readonly draft?: { readonly kind: string } | null | undefined }
    | null
    | undefined;
  readonly previewBuild?: Pick<NonNullable<HqChange["previewBuild"]>, "state"> | undefined;
}): boolean {
  const draft = change.standing?.draft;
  return change.previewBuild?.state === "failed" && (draft === null || draft?.kind === "failed");
}

/** The repositories in which its Draft clashes with main, by HQ's note; empty where HQ names none, none without a clash. */
export function draftClashes(change: {
  readonly standing?: HqChange["standing"] | undefined;
}): ReadonlyArray<string> | undefined {
  const draft = change.standing?.draft;
  return draft != null && "note" in draft && draft.note === CLASHES_WITH_MAIN
    ? sideRepos(draft)
    : undefined;
}

/**
 * How an accepted change's Preview and Draft stand, as the address menu, the Browser and its card's
 * links say them: its Draft is newer than the accepted version where HQ stands it again, its Accept
 * is being taken while HQ stands it accepting, its Preview is behind main in the repositories whose
 * main moved since it was built, and it is settled once merged or closed.
 */
export function copyStanding(change: {
  readonly standing?: HqChange["standing"] | undefined;
  readonly state?: HqChange["state"] | undefined;
}): {
  readonly ahead: boolean;
  readonly accepting: boolean;
  readonly settled: boolean;
  readonly behind?: ReadonlyArray<string> | undefined;
  /**
   * The repositories whose main Git judges its head to clash with: its accepted version's, else its
   * Draft's (HQ's note). Empty where HQ names none.
   */
  readonly clashes?: ReadonlyArray<string> | undefined;
} {
  const moved = change.standing?.change;
  const clashes = moved?.kind === "conflict" ? sideRepos(moved) : draftClashes(change);
  return {
    ...(clashes === undefined ? {} : { clashes }),
    ahead: change.standing?.draft != null,
    accepting: change.standing?.draft?.kind === "accepting",
    settled: change.state !== undefined && change.state !== "open",
    ...(moved?.kind === "main-moved" ? { behind: sideRepos(moved) } : {}),
  };
}

/**
 * Whose turn a change's clash with main is, by HQ's next move (HQ's protocol, _A current
 * conflict_): its Mate's while that move is its `merge-main`, `mate-asks` while that Mate waits for a
 * person's answer about it, `mate-away` while HQ's notice of it
 * (on the accepted version's conflict, else on the Draft's clash) still waits for the Mate to take
 * it; the people HQ names for the move; else nobody's. The one reading every surface that says a
 * clash takes.
 */
export type ClashTurn = "mate" | "mate-asks" | "mate-away" | "people" | "nobody";

type NextTurn = Pick<NonNullable<HqChange["next"]>, "who" | "move" | "waitsAnswer">;

type ClashSide = { readonly kind: string; readonly notice?: string; readonly note?: string };

export function clashTurn(change: {
  readonly next?: NextTurn | null | undefined;
  readonly standing?:
    | {
        readonly change?: ClashSide | null | undefined;
        readonly draft?: ClashSide | null | undefined;
      }
    | null
    | undefined;
}): ClashTurn {
  const who = change.next?.who;
  if (who === "mate" && change.next?.move === "merge-main") {
    if (change.next.waitsAnswer === true) return "mate-asks";
    const { change: moved, draft } = change.standing ?? {};
    const notice =
      draft?.note === CLASHES_WITH_MAIN
        ? draft.notice
        : moved?.kind === "conflict"
          ? moved.notice
          : undefined;
    return notice === "waiting" ? "mate-away" : "mate";
  }
  return (Array.isArray(who) && who.length > 0) || who === "mergers" || who === "structure-writers"
    ? "people"
    : "nobody";
}

/** Whose turn an accepted change is whose GitHub branch has commits its Mate lacks, by HQ's next move. */
export function githubTurn(next: NextTurn | null | undefined): GithubTurn | undefined {
  if (next?.move === "wait-mate") return "update";
  if (next?.who === "mate") return next.waitsAnswer === true ? "mate-asks" : "mate";
  return next?.move === "review" ? "people" : undefined;
}

export const capitalized = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/**
 * Who reviews a clash HQ hands to people: the reader where HQ names or asks them, else the others
 * by name or role, as a sentence starts with them.
 */
export function clashReviewer(
  next: Pick<NonNullable<HqChange["next"]>, "who"> | null | undefined,
  reader: Pick<StandingReader, "userId" | "person">,
  asked = false,
): { readonly watcher: boolean; readonly owner?: string } {
  const who = next?.who;
  const named = Array.isArray(who) ? who : [];
  if (asked || (reader.userId !== undefined && named.includes(reader.userId)))
    return { watcher: false };
  if (who === "mergers" || who === "structure-writers")
    return { watcher: true, owner: capitalized(ROLE_ACTORS[who]) };
  const names = named.map((id) => reader.person(id) ?? "a teammate");
  return names.length === 0
    ? { watcher: true }
    : { watcher: true, owner: capitalized(listWords(names, "or")) };
}

export const WORK_ASK_PRESSES = {
  fix: {
    word: NEED_WORDS.fix,
    label: WORK_PRESS_WORDS.fix,
    phrase: (what: string) => `Fix ${what}`,
  },
  retry: {
    word: "Try again",
    label: WORK_PRESS_WORDS.retry,
    phrase: (what: string) => `Try ${what} again`,
  },
  answer: {
    word: NEED_WORDS.answer,
    label: () => NEED_WORDS.answer,
    phrase: (what: string) => `Answer ${what}`,
  },
  "broken-need": {
    word: "Drop the need",
    label: () => "Drop the need",
    phrase: (what: string) => `Drop the need of ${what}`,
  },
  // A task the reader took whose Mate replied without a change: they mark it done.
  "mark-done": {
    word: "Mark done",
    label: () => "Mark done",
    phrase: (what: string) => `Mark ${what} done`,
  },
  // A task put for the reader's own Mate, still on the Board: they take it into that Mate.
  take: {
    word: "Take",
    label: () => "Take",
    phrase: (what: string) => `Take ${what}`,
  },
  // Somebody asked the reader to put merged work live: they read the release and press Release there.
  release: {
    word: WORK_PRESS_WORDS.review,
    label: () => WORK_PRESS_WORDS.review,
    phrase: (what: string) => `Release ${what}`,
  },
  // A task from outside the team: an Owner or Admin accepts it onto the queue, or dismisses it.
  approve: {
    word: NEED_WORDS.accept,
    label: () => NEED_WORDS.accept,
    phrase: (what: string) => `Accept ${what}`,
  },
  accept: {
    word: NEED_WORDS.accept,
    label: () => changePressWords("accept").label,
    phrase: (what: string) => `Accept ${what}`,
  },
  "accept-merge": {
    word: changePressWords("accept-merge").label,
    label: () => changePressWords("accept-merge").label,
    phrase: (what: string) => `Accept and merge ${what}`,
  },
  // HQ asks for a review where it offers no Accept: a clash its Mate won't repair, a merge that
  // did not land, a Draft that did not pass.
  review: {
    word: NEED_WORDS.review,
    label: () => NEED_WORDS.review,
    phrase: (what: string) => `Review ${what}`,
  },
  merge: {
    word: NEED_WORDS.merge,
    label: () => changePressWords("merge").label,
    phrase: (what: string) => `Merge ${what}`,
  },
  // The rule stopped its automatic Accept: the person accepts it themselves, or lets it try again.
  "try-again": {
    word: NEED_WORDS.accept,
    label: () => changePressWords("accept").label,
    phrase: (what: string) => `Accept ${what}`,
  },
  rebuild: {
    word: changePressWords("rebuild").label,
    label: () => changePressWords("rebuild").label,
    phrase: (what: string) => `Check ${what} again`,
  },
  install: repairPress("install", "Install the GitHub app"),
  "accept-installation": repairPress("accept-installation", "Accept the GitHub installation"),
  "resume-installation": repairPress("resume-installation", "Resume the GitHub app"),
  check: repairPress("check", "Check the GitHub connection"),
  reconnect: {
    word: RECONNECT_GITHUB,
    label: () => `${RECONNECT_GITHUB}…`,
    phrase: (what: string) => `${RECONNECT_GITHUB} for ${what}`,
    cause: GITHUB_DISCONNECTED,
  },
  // GitHub deleted the repository or put it out of the app's reach: an Owner or Admin disconnects
  // it, and the work goes on in Mate.
  disconnect: {
    word: DISCONNECT_GITHUB,
    label: () => `${DISCONNECT_GITHUB}…`,
    phrase: (what: string) => `${DISCONNECT_GITHUB} for ${what}`,
    cause: GITHUB_DISCONNECTED,
  },
  // GitHub archived the repository: an Owner or Admin unarchives it there, or disconnects it.
  unarchive: {
    word: UNARCHIVE_ON_GITHUB,
    label: () => UNARCHIVE_ON_GITHUB,
    phrase: (what: string) => `Unarchive the GitHub repository of ${what}`,
    cause: GITHUB_DISCONNECTED,
  },
} as const satisfies Record<
  HqWorkAsk["kind"],
  {
    readonly word: string;
    readonly label: (mate: string) => string;
    readonly phrase: (what: string) => string;
    readonly cause?: string;
  }
>;

function repairPress(move: GithubFreeMove, phrase: string) {
  return {
    word: FIX_WORDS[move],
    label: () => FIX_WORDS[move],
    phrase: (what: string) => `${phrase} for ${what}`,
    cause: GITHUB_DISCONNECTED,
  };
}

/** Why a Preview build failed: its failed part's reason, else the build's own. */
export function previewFailureReason(
  build: HqChange["previewBuild"],
  mate?: string,
): string | undefined {
  const reason = build?.parts?.find(({ outcome }) => outcome === "failed")?.reason ?? build?.reason;
  return reason === undefined ? undefined : buildReasonWords(reason, mate);
}

/**
 * The repository whose part's check failed, where the Preview builds parts of several: a change
 * across repositories names which one did not pass, as HQ's notice to its Mate does. None where
 * the Preview builds one repository's parts, which is the Preview itself.
 */
export function previewFailedRepo(build: HqChange["previewBuild"]): string | undefined {
  const parts = build?.parts ?? [];
  const several = new Set(parts.map(({ repo }) => repo)).size > 1;
  return several ? parts.find(({ outcome }) => outcome === "failed")?.repo : undefined;
}

/** The act a Work ask needs of the person, as every row that lists it ends (`WORK_ASK_PRESSES`). */
export function workNeedWord(kind: HqWorkAsk["kind"]): string {
  return WORK_ASK_PRESSES[kind].word;
}

/** The act a Work ask needs, said on the work it waits for (`WORK_ASK_PRESSES`). */
export function workNeedPhrase(kind: HqWorkAsk["kind"], what: string): string {
  return WORK_ASK_PRESSES[kind].phrase(what);
}

/** The change press that answers a Work ask at once, by the ask: Try again is the Accept again. */
const ASK_CHANGE_PRESSES = {
  accept: "accept",
  "try-again": "accept",
  "accept-merge": "accept-merge",
  merge: "merge",
  rebuild: "rebuild",
} as const;
type AskChangePress = (typeof ASK_CHANGE_PRESSES)[keyof typeof ASK_CHANGE_PRESSES];

/**
 * The press a list's row makes at once on its change for a Work ask (Needs you's row, the tasks
 * panel's row), and the word it wears (`workNeedWord`); none where the ask is answered where the
 * row opens.
 */
export function workAskPress(
  kind: HqWorkAsk["kind"],
): { readonly press: AskChangePress; readonly word: string } | undefined {
  return kind in ASK_CHANGE_PRESSES
    ? {
        press: ASK_CHANGE_PRESSES[kind as keyof typeof ASK_CHANGE_PRESSES],
        word: workNeedWord(kind),
      }
    : undefined;
}

/**
 * What holds a work where its ask's one press frees every work the same ask holds in its
 * repository (the ask's `cause`, GitHub's lost connection): the ask, the cause in its few words,
 * the press, and the repository it frees. Works whose holds are the same (`sameHold`) wait for one
 * press; a Board's lane and Needs you each say such a hold once.
 */
export interface SharedHold {
  readonly need: HqWorkAsk["kind"];
  readonly cause: string;
  readonly press: string;
  readonly repo: string;
}

/** HQ keeps each repair ask on Work when one organization wait replaces the application waits. */
export function repairAsk(ask: HqWorkAsk | null | undefined) {
  return ask && githubFreeMove(ask.kind) !== undefined ? ask : undefined;
}

/** A work's `SharedHold`; none where its ask's press frees that work alone. */
export function sharedHold(need: HqWorkAsk["kind"], repo: string): SharedHold | undefined {
  const ask = WORK_ASK_PRESSES[need];
  return "cause" in ask ? { need, cause: ask.cause, press: ask.label(), repo } : undefined;
}

/**
 * The repository a press that frees a change on GitHub acts on: the one HQ says holds it, GitHub's
 * connection lost, never the one a push was refused in; else the one GitHub refused; else the one that
 * merges there, else the only one it touches. None where several might be meant and HQ names none. Several held are freed in turn.
 */
export function changeHoldRepo(change: {
  readonly standing?:
    | {
        readonly change?:
          | {
              readonly kind: string;
              readonly repos?: ReadonlyArray<string> | undefined;
              readonly repo?: string | undefined;
            }
          | null
          | undefined;
      }
    | null
    | undefined;
  readonly repos: ReadonlyArray<{
    readonly repo: string;
    readonly mergeRoute?:
      | {
          readonly via: string;
          readonly publicationRefusal?: string | undefined;
          readonly githubSaid?: string | undefined;
        }
      | undefined;
  }>;
}): string | undefined {
  const { repos } = change;
  const side = change.standing?.change;
  return (
    (side?.kind === "blocked" ? sideRepos(side).at(0) : publicationRefusalOf(repos)?.repo) ??
    repos.find(({ mergeRoute }) => mergeRoute?.via === "github")?.repo ??
    (repos.length === 1 ? repos.at(0)?.repo : undefined)
  );
}

/** Whether HQ stands a change at its Draft, which its reader tries before Accept. */
export function standsAtDraft(change: {
  readonly standing?: { readonly draft?: unknown } | null | undefined;
}): boolean {
  return change.standing?.draft != null;
}

/**
 * The first repository whose accepted head GitHub does not hold, by HQ's merge route: GitHub
 * refused its push (`github_refused`, with GitHub's words), else it shares no history with the
 * repository it follows (`unrelated_history`). Other refusals HQ may name later are not read.
 */
export function publicationRefusalOf(
  repos: ReadonlyArray<{
    readonly repo: string;
    readonly mergeRoute?:
      | {
          readonly publicationRefusal?: string | undefined;
          readonly githubSaid?: string | undefined;
        }
      | undefined;
  }>,
):
  | {
      readonly repo: string;
      readonly refusal: "github_refused" | "unrelated_history";
      readonly said?: string | undefined;
    }
  | undefined {
  for (const refusal of ["github_refused", "unrelated_history"] as const) {
    const entry = repos.find(({ mergeRoute }) => mergeRoute?.publicationRefusal === refusal);
    if (entry !== undefined)
      return { repo: entry.repo, refusal, said: entry.mergeRoute?.githubSaid?.trim() || undefined };
  }
  return undefined;
}

/** One press frees both holds' works: the same ask, in the same repository. */
export function sameHold(left: SharedHold, right: SharedHold): boolean {
  return left.need === right.need && left.repo === right.repo;
}

export type WorkRecovery = {
  readonly kind: "recover";
  readonly failure: "preview" | "stage" | "task" | "release" | "merge";
};

export type TaskWorkVerb =
  | "take"
  | "add-mate"
  | "answer"
  | "open-need"
  | "drop-need"
  | "edit"
  | "remove"
  | "stop"
  | "put-back"
  | "done"
  | "review";

export type WorkStepAction =
  | ChangeWrite
  | WorkRecovery
  | { readonly kind: "task"; readonly verb: TaskWorkVerb }
  | { readonly kind: GithubFreeMove }
  /** HQ asks GitHub again for the repository's refused push (`POST …/remote/check`). */
  | { readonly kind: "check-github"; readonly repo: string }
  | { readonly kind: "places" }
  | { readonly kind: "open"; readonly url: string }
  | { readonly kind: "open-base"; readonly number: number }
  | { readonly kind: "prompt"; readonly prompt: string };

export interface WorkStepPress<Action extends WorkStepAction = WorkStepAction> {
  readonly id: string;
  readonly label: string;
  readonly action: Action;
  readonly sentence?: string | undefined;
  readonly destructive?: boolean;
}

interface WorkStepDecision extends ReturnType<typeof workCellText> {
  readonly cell: WorkCellId;
  readonly readyDraft?: true;
  readonly composer?: WorkStep["composer"];
  readonly primary?: WorkStepPress | undefined;
  readonly secondary?: WorkStepPress;
  readonly menu?: ReadonlyArray<WorkStepPress>;
  readonly github?: GithubFreeMove;
}

export interface WorkStep extends Omit<ReturnType<typeof workCellText>, "tone"> {
  readonly cell: WorkCellId;
  readonly readyDraft?: true;
  readonly state: WorkStepRow["state"];
  readonly tone: NonNullable<WorkStepDecision["tone"]> | "quiet";
  readonly primary?: WorkStepPress | undefined;
  readonly secondary?: WorkStepPress;
  readonly menu: ReadonlyArray<WorkStepPress>;
  readonly composer: "row" | `fold:${string}` | "receipt" | "none";
  readonly waits: boolean;
  readonly stage?: NonNullable<ReturnType<typeof stageLine>>;
  /** What frees a change GitHub holds (C13), by what GitHub last told of the repository. */
  readonly github?: GithubFreeMove;
}

type TaskStanding = {
  readonly offers: ReadonlyArray<TaskWorkVerb>;
  readonly position?: number | undefined;
  readonly takeInto?: string | null | undefined;
  readonly reason?: string | undefined;
  readonly need?: { readonly title: string; readonly ended: boolean } | undefined;
  readonly slot?:
    | { readonly repo: string; readonly open: ReadonlyArray<WorkStepPress> }
    | undefined;
  /** `approval`: it came from outside the team and waits for an Owner's or Admin's Accept. */
  readonly run?: "approval" | "starting" | "stopping" | "done" | "closed" | "stopped" | undefined;
};

export type WorkChangeEvidence = {
  readonly title?: string | undefined;
  readonly mergeAsks?: HqChange["mergeAsks"] | undefined;
  readonly authorUserId?: HqChange["authorUserId"] | undefined;
} & {
  readonly [
    Field in
      | "standing"
      | "next"
      | "base"
      | "may"
      | "merge"
      | "previewBuild"
      | "mergeRefusal"
      | "acceptWish"
  ]?: HqNavigationChange[Field] | undefined;
} & {
  readonly acceptedVersion?: HqAcceptedVersionFacts | undefined;
  /** Each repository the change touches, in its merge order, from its detail or its menu row. */
  readonly repos?:
    | ReadonlyArray<{
        readonly repo: string;
        readonly pullRequest?: HqPullRequest | undefined;
        readonly mergeRoute?: HqMergeRoute | undefined;
        readonly mergedSha?: string | null | undefined;
      }>
    | undefined;
};

export type WorkStepRow = {
  readonly [Field in Exclude<keyof HqWorkRow, "state" | "stands">]?: HqWorkRow[Field] | undefined;
} & {
  readonly state?: HqWorkVerdict["state"] | undefined;
  /** A named change's own record also says the landed release that first carried it (`since`). */
  readonly stands?:
    | (NonNullable<HqWorkRow["stands"]> & { readonly since?: string | null | undefined })
    | null
    | undefined;
  readonly detail?: HqChange | undefined;
  readonly changeEvidence?: WorkChangeEvidence | undefined;
  readonly holderName?: string | undefined;
  readonly holderOwner?: string | undefined;
  readonly holderIsMine?: boolean | undefined;
  readonly acceptedByName?: string | undefined;
  readonly askedOfName?: string | undefined;
  readonly liveTag?: string | undefined;
  readonly acceptedMoment?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly baseTitle?: string | undefined;
  readonly taskStanding?: TaskStanding | undefined;
  readonly stage?: StageStanding | undefined;
  readonly reason?: string | undefined;
  readonly closedWhen?: string | undefined;
};

/** The cells of a change ready to merge, whoever its merge waits on. */
export const MERGEABLE_CELLS: ReadonlySet<WorkCellId> = new Set(["C3", "C4", "C4b", "C5"]);

export interface WorkStepReader extends Pick<StandingReader, "mateName" | "userId" | "person"> {
  readonly canRecover?: boolean | undefined;
  readonly mayAskMate?: boolean | undefined;
  readonly watching?: boolean | undefined;
}

type NamedChangeWork = Pick<HqChange, "number"> &
  WorkChangeEvidence & {
    readonly state?: HqChange["state"] | undefined;
    readonly liveTag?: string | undefined;
    readonly work?: (HqWorkVerdict & WorkStepRow) | undefined;
  };

/**
 * How a change's life ended by HQ's record: merged, or ended (dropped or closed); none while it is
 * open. HQ's merged standing outranks a closed pull request: work merged as part of another change
 * closes its own pull request unmerged.
 */
export function changeEnding(
  change: Pick<NamedChangeWork, "state" | "standing">,
): "merged" | "ended" | undefined {
  if (change.standing?.change?.kind === "dropped") return "ended";
  if (change.state === "merged" || change.standing?.change?.kind === "merged") return "merged";
  return change.state === "closed" ? "ended" : undefined;
}

/** Project a named change, using its Work verdict whenever that read is present. */
export function changeWorkStep(change: NamedChangeWork, reader: WorkStepReader) {
  const { work, number } = change;
  return workStep(
    {
      ...work,
      change: number,
      liveTag: change.liveTag ?? work?.liveTag,
      state: work?.state ?? changeEnding(change),
      standing: work?.standing === undefined ? change.standing : work.standing,
      changeEvidence: change,
    },
    reader,
  );
}

function offered<Action extends WorkStepAction>(
  id: string,
  label: string,
  action: Action,
): WorkStepPress<Action> {
  return { id, label, action };
}

export function workRecoveryPress(
  ask: WorkStepRow["ask"],
  failure: string | undefined,
  mate: string,
) {
  if (failure === "task" ? ask?.kind !== "retry" : ask?.kind !== "fix") return undefined;
  if (
    failure !== "preview" &&
    failure !== "stage" &&
    failure !== "task" &&
    failure !== "release" &&
    failure !== "merge"
  )
    return undefined;
  return offered<WorkRecovery>(
    "recover",
    WORK_ASK_PRESSES[failure === "task" ? "retry" : "fix"].label(mate),
    { kind: "recover", failure },
  );
}

function writingPress(action: ReturnType<typeof changeReviewWriteOffers>["writes"][number]) {
  const { press, write, label, sentence } = action;
  return {
    ...offered(press, press === "drop" ? `${label}…` : label, { press, write } as ChangeWrite),
    sentence,
    ...(press === "drop" ? { destructive: true } : {}),
  };
}

/**
 * Who moved a Draft its Mate did not push, from HQ's `draftReason`: a person's push names them
 * ("someone" where the reader cannot name them); a reason this client does not know names nobody,
 * never the Mate. HQ's `notes_*` reasons follow the Mate's own push, so they are no outside work.
 */
function outsideDraft(
  detail: Pick<HqChange, "draftReason" | "draftBy"> | undefined,
  reader: Pick<WorkStepReader, "userId" | "person">,
): { readonly actor?: string } | undefined {
  const reason = detail?.draftReason;
  if (reason === undefined || reason === "notes_timed_out" || reason === "notes_unread") return;
  if (reason !== "pushed_by_person") return {};
  return { actor: changePastActor(detail?.draftBy, reader) ?? "someone" };
}

type DecisionOffers = Omit<WorkStepDecision, "cell" | keyof ReturnType<typeof workCellText>>;
type TextEvidence = Omit<Parameters<typeof workCellText>[1], "mate">;

/** Work arranges the offers from the owning reads, against the standing those reads prove. */
/**
 * Whether HQ's Work row says a work's build failed at one place (the Preview, Stage, its release, its
 * task): which build, never whether the work failed; its step and its card's mark answer that.
 */
export function workBuildFailed(
  work: { readonly failed?: ReadonlyArray<string> | undefined } | null | undefined,
  build: HqWorkRow["failed"][number],
): boolean {
  return work?.failed?.includes(build) === true;
}

/**
 * A change's Work with the builds its `app-work` row records: HQ says which Preview, Stage or
 * release build runs or failed only there, never on the change's own verdict.
 */
export function withWorkBuilds<Work extends object>(
  work: Work | undefined,
  row: Pick<HqWorkRow, "busy" | "failed"> | undefined,
) {
  return work === undefined || row === undefined
    ? work
    : { ...work, busy: row.busy, failed: row.failed };
}

export function workStep(row: WorkStepRow, reader: WorkStepReader): WorkStep {
  const detail = row.detail;
  const evidence = detail ?? row.changeEvidence;
  const look =
    detail === undefined ? undefined : changeReviewLook(detail, row.selectedVersion, false);
  // Every word here names the Mate (its press, its fix, its work); a work a person holds names
  // that person, never its Mate.
  const mate = (row.holder?.kind === "person" ? undefined : row.holderName) ?? reader.mateName;
  const watcher = reader.watching === true;
  const ask = row.ask?.kind;
  const own = !watcher && row.mine === true;
  const keeps = !watcher && row.mate !== null && (own || ask !== undefined);
  const standing = row.standing ?? undefined;
  const draft = standing?.draft;
  const change = standing?.change;
  const { stands } = row;
  const repos = evidence?.repos ?? [];
  const design = isDesignChange({ repos, title: evidence?.title });
  // A release tags the repository a design is in, and nothing runs it: it stays merged.
  const state = design && row.state === "live" ? "merged" : row.state;
  const dropped = change?.kind === "dropped" || (state === "ended" && row.change != null);
  const aftermath =
    detail !== undefined
      ? workAftermath(
          detail,
          dropped,
          row.title,
          { ...reader, mateName: mate },
          !watcher && reader.mayAskMate === true,
          row.closedWhen,
        )
      : undefined;
  const prompt =
    aftermath?.kind === "landed" || aftermath?.kind === "dropped" ? aftermath.ask : undefined;
  const askMate =
    prompt === undefined
      ? []
      : [offered("ask-mate-work", prompt.label, { kind: "prompt", prompt: prompt.prompt })];
  const revising = workRevisionInProgress(standing);
  // HQ's offers are the reader's whoever operates its Mate: a watcher is kept only from the
  // conversation's acts (identity-and-access, the opener rule), never from a change's presses.
  const writes =
    detail === undefined || look === undefined
      ? []
      : changeReviewWriteOffers(detail, look, {
          mateName: mate,
        }).writes.map(writingPress);
  const writesWith = (primary?: WorkStepPress, secondary?: WorkStepPress): DecisionOffers => ({
    ...(primary === undefined ? {} : { primary }),
    ...(secondary === undefined ? {} : { secondary }),
    menu: writes.filter((press) => press.id !== primary?.id && press.id !== secondary?.id),
  });
  const primary = (press: WorkStepPress | undefined): DecisionOffers =>
    press === undefined ? {} : { primary: press };
  const write = (id: string) => writes.find((press) => press.id === id);
  const busy = row.busy ?? [];
  const failed = row.failed ?? [];
  const build = evidence?.previewBuild;
  const reason = row.reason ?? previewFailureReason(build, mate);
  // Whoever owes an answer to an ask to merge it, by name where the reader knows them.
  const standingAsks =
    evidence?.mergeAsks?.filter(({ declinedAt }) => declinedAt === undefined) ?? [];
  const askedNames =
    standingAsks.length === 0
      ? undefined
      : listWords(standingAsks.map(({ userId }) => reader.person(userId) ?? "someone"));
  const merge = evidence?.merge;
  // Each repository's landing: the detail's own, else the merged attempt's.
  const landings = repos.flatMap(({ repo, mergedSha }) => {
    const sha =
      detail === undefined && merge?.state === "merged"
        ? merge.repos.find((entry) => entry.repo === repo)?.mergedSha
        : mergedSha;
    return sha == null ? [] : [{ repo, sha }];
  });
  // Several repositories name the one they speak of; one repository's change needs no name.
  const several = repos.length > 1;
  // A setup change is never a Draft: HQ merges it by itself, or its Mate or a person does.
  const setup = isRecipeChange({ repos });
  const mergeOnStage =
    state === "merged" && !failed.includes("stage")
      ? row.stage?.kind === "git"
        ? gitStageForMerge(row.stage, row.stage.pushes, landings)
        : busy.includes("stage") || stands?.stage === true
          ? row.stage
          : undefined
      : undefined;
  const stage = stageLine(mergeOnStage, { kind: "work" });
  const recovery = (failure: WorkRecovery["failure"]) =>
    !watcher && reader.canRecover === true ? workRecoveryPress(row.ask, failure, mate) : undefined;

  const freeing = githubFreeMove(ask);
  const decision = classify();
  const here = keeps || (decision.cell === "T1" && !watcher);
  const waits =
    (!watcher || freeing !== undefined) &&
    ask !== undefined &&
    decision.cell !== "unknown" &&
    decision.tone !== "busy" &&
    decision.cell !== "C12";
  return {
    ...decision,
    state,
    word: workTurnWord(decision.word, waits),
    tone: decision.tone ?? "quiet",
    composer: here ? (decision.composer ?? "row") : "none",
    waits,
    menu: decision.menu ?? [],
    ...(stage === undefined ? {} : { stage }),
  };

  function cell(
    id: WorkCellId,
    facts: TextEvidence = {},
    offers: DecisionOffers = {},
  ): WorkStepDecision {
    return { cell: id, ...workCellText(id, { mate, ...facts }), ...offers };
  }

  function classify(): WorkStepDecision {
    if (state === "unknown") return cell("unknown", {}, { composer: "none" });
    if (dropped) {
      return cell(
        "C12",
        {
          stage:
            aftermath?.kind === "dropped"
              ? { word: aftermath.meta, text: aftermath.line }
              : undefined,
        },
        { composer: "receipt", menu: askMate },
      );
    }
    if (state === "live") return live();
    if (state === "merged" || change?.kind === "merged") return merged();
    if (
      ask === "answer" ||
      ask === "broken-need" ||
      ask === "approve" ||
      ask === "retry" ||
      (state === "making" && failed.includes("task")) ||
      state === "notStarted" ||
      state === "ended" ||
      (row.change == null && (state === "making" || row.taskStanding !== undefined))
    ) {
      const step = task();
      if (
        state !== "notStarted" &&
        !own &&
        ask === undefined &&
        step.cell !== "unknown" &&
        (row.holderIsMine === false || watcher)
      ) {
        const { word, explain, tone } = step;
        return cell(
          "T8",
          {
            observed: {
              word,
              ...(explain === undefined ? {} : { explain }),
              ...(tone === undefined ? {} : { tone }),
            },
          },
          { composer: "none" },
        );
      }
      return step;
    }
    if (
      freeing !== undefined ||
      (change?.kind === "blocked" && change.reason === GITHUB_DISCONNECTED)
    ) {
      // What frees it, by what GitHub last told of the repository: HQ's ask, else its next move.
      const move = freeing ?? githubFreeMove(evidence?.next?.move);
      const canReconnect = freeing !== undefined;
      const press = canReconnect
        ? offered(freeing, WORK_ASK_PRESSES[freeing].label(), { kind: freeing })
        : undefined;
      // Unarchiving happens on GitHub; Disconnect stands beside it, the way on in Mate.
      const secondary =
        canReconnect && move === "unarchive"
          ? offered("disconnect", WORK_ASK_PRESSES.disconnect.label(), { kind: "disconnect" })
          : undefined;
      return cell(
        "C13",
        { canReconnect, move, repo: changeHoldRepo({ repos, standing: evidence?.standing }) },
        {
          ...primary(press),
          ...(secondary === undefined ? {} : { secondary }),
          menu: [],
          ...(move === undefined ? {} : { github: move }),
        },
      );
    }
    if (setup) return setupStep();
    if (row.selectedVersion !== undefined && look?.draft !== true && draft != null)
      return checked();

    // Behind main: a merger updates and merges in one press, plain Update is for looking. A Draft
    // its Mate pushed since and that stands ready is the way on instead, as after a failed update.
    if (change?.kind === "main-moved" && !NEWER_DRAFT_STANDS.has(draft?.kind ?? "none")) {
      const both = write("rebuild-merge");
      return cell(
        "C10-main-moved",
        { moved: reposRead(sideRepos(change)) },
        writesWith(both ?? write("rebuild"), both === undefined ? undefined : write("rebuild")),
      );
    }
    // A failed recheck holds the accepted version; a Draft its Mate pushed since and described
    // stands ready on its own, and HQ offers its Accept: the new version is the way out, and its
    // Accept under way is the check that stands now.
    if (
      (change?.kind === "rebuild-failed" || ask === "rebuild") &&
      draft?.kind !== "ready" &&
      draft?.kind !== "accepting"
    ) {
      const again = write("rebuild");
      const unavailable = build?.origin === "rebuild" && build.state === "unavailable";
      // HQ supplies the latest build of the latest Accepted version: one brought over before the
      // Preview existed never ran there, so nothing failed.
      if (
        change?.kind === "rebuild-failed" &&
        build?.state === "unavailable" &&
        build.reason === "not on the Preview before go-live"
      )
        return cell("C10-not-yet", {}, writesWith(again));
      const fix = recovery("preview");
      if (unavailable) {
        const retry = again === undefined ? undefined : { ...again, label: "Try again" };
        return cell("C10-unavailable", {}, writesWith(retry));
      }
      return cell("C10", {}, writesWith(fix ?? (ask === "rebuild" ? again : undefined)));
    }
    if (busy.includes("preview") || draft?.kind === "accepting" || change?.kind === "rebuilding") {
      const goesOn = acceptGoesOn(
        draft?.kind === "accepting" ? draft : change,
        evidence?.acceptWish,
      );
      return cell(
        goesOn === undefined ? "C1" : "C2",
        {
          rebuilding: change?.kind === "rebuilding",
          moved: change?.kind === "rebuilding" ? reposRead(sideRepos(change)) : undefined,
          goesLive: goesOn === "live",
        },
        writesWith(undefined, write("stop")),
      );
    }
    if (change?.kind === "merging")
      return cell("C11", { repo: reposToldApart(sideRepos(change), repos) });
    if (draft?.kind === "rule-stopped" || ask === "try-again") {
      return cell(
        "D7",
        { reason },
        writesWith(
          write("accept") ?? write("accept-merge") ?? write("try-again"),
          write("accept") === undefined ? undefined : write("try-again"),
        ),
      );
    }
    // A Draft's standing owns whether it failed: HQ's list of failed builds keeps the Preview's
    // failure after a fixed version stands ready. The list speaks only where no Draft stands.
    // While its Mate still has the repair HQ asks nobody to fix it, so no press asks the Mate again.
    if (draft?.kind === "failed" || (draft == null && failed.includes("preview")))
      return cell("D6", { reason }, writesWith(recovery("preview")));
    const outside = revising ? outsideDraft(detail, reader) : undefined;
    if (outside !== undefined) return cell("D11", outside, writesWith());
    if (change?.kind === "newer-work" && revising) return cell("D10", {}, writesWith());
    if (revising) {
      return watcher || (row.holderIsMine === false && !own && ask === undefined)
        ? cell("D9", { owner: row.holderOwner }, { composer: "none" })
        : cell("D1", {}, writesWith());
    }
    if (
      draft?.kind === "ready" ||
      ask === "accept" ||
      ask === "accept-merge" ||
      (state === "making" && ask === "review" && draft == null)
    ) {
      // HQ withholds its Accept until its Mate is updated (`needs a Mate update`, no Accept
      // offered): it says so to everyone, asks nobody to accept, and offers no Accept.
      if (
        draft?.kind === "ready" &&
        draft.note === "needs a Mate update" &&
        write("accept") === undefined &&
        write("accept-merge") === undefined
      )
        return cell("D12", {}, { ...writesWith(), readyDraft: true });
      if (!own && ask === undefined && writes.length === 0) {
        return cell(
          "D9",
          { owner: row.holderOwner, reason: "ready" },
          { composer: "none", readyDraft: true },
        );
      }
      // One that clashes cannot be merged: its Accept stays in the menu, asked of nobody.
      if (draftClashes(evidence ?? {}) !== undefined && evidence?.next?.move !== "accept")
        return cell("D3", {}, { ...writesWith(), readyDraft: true });
      const accept = write("accept");
      const both = write("accept-merge");
      const first = writes.find(({ id }) => id === "accept" || id === "accept-merge");
      return cell(
        first !== undefined && first === both ? "D4" : "D3",
        {},
        { ...writesWith(first, first === both ? accept : both), readyDraft: true },
      );
    }
    if (draft?.kind === "blocked") return cell("D8", { reason: draft.reason }, writesWith());
    if (state === "making" && change == null) {
      return watcher || (row.holderIsMine === false && ask === undefined)
        ? cell("D9", { owner: row.holderOwner }, { composer: "none" })
        : cell("D1", {}, writesWith());
    }
    if (change != null || state === "checked" || ask === "merge") return checked();
    return cell("unknown", {}, { composer: "none" });
  }

  function task(): WorkStepDecision {
    const task = row.taskStanding;
    const verbs = watcher ? [] : (task?.offers ?? []);
    const press = (verb: TaskWorkVerb, label: string) =>
      verbs.includes(verb) ? offered(verb, label, { kind: "task", verb }) : undefined;
    const menu = [
      press("edit", "Edit"),
      press("remove", "Remove"),
      press("stop", WORK_PRESS_WORDS.stop),
      press("drop-need", WORK_ASK_PRESSES["broken-need"].label()),
      press("put-back", "Put back"),
      press("done", WORK_ASK_PRESSES["mark-done"].label()),
    ].filter((value) => value !== undefined);
    if (task?.run === "stopping") return cell("T14");
    if (task?.run === "approval" || ask === "approve") return cell("T3", {}, { composer: "none" });
    if (state === "notStarted") {
      if (row.mate != null || task?.position !== undefined)
        return cell("T1", { count: task?.position }, { menu });
      const take = press("take", task?.takeInto ? `Take into ${task.takeInto}` : "Take it");
      const add = press("add-mate", "Add a Mate…");
      return cell(
        add !== undefined || task?.takeInto === null ? "T2b" : "T2",
        {},
        { ...primary(take ?? add), composer: "none", menu },
      );
    }
    if (ask === "retry" || failed.includes("task"))
      return cell(
        "T7",
        { reason: row.reason ?? task?.reason },
        { ...primary(recovery("task")), menu },
      );
    if (state === "ended") {
      switch (task?.run) {
        case "done":
          return cell("T10");
        case "closed":
          return cell("T11");
        case "stopped":
          return cell("T12");
        default:
          return cell("unknown", {}, { composer: "none" });
      }
    }
    if (ask === "answer")
      return cell("T5", {}, { ...primary(press("answer", WORK_ASK_PRESSES.answer.label())), menu });
    if (ask === "broken-need" || task?.need !== undefined)
      return cell(
        "T6",
        { title: task?.need?.title, reason: task?.need?.ended ? "ended" : "failed" },
        { ...primary(press("open-need", "Open the needed task")), menu },
      );
    if (task?.slot !== undefined)
      return cell(
        "T9",
        { repo: task.slot.repo, count: task.slot.open.length },
        { menu: [...task.slot.open, ...menu] },
      );
    if (task?.run === "starting") return cell("T13", {}, { menu });
    return cell("T4", {}, { menu });
  }

  /**
   * It clashes with main (C8), which HQ handles as a failed build: its Mate is told at once and
   * brings main in, nobody pressing for it. Only where HQ hands its next move to a person (its Mate
   * gone, or its notice ended without a repair) does it wait, on that person's review.
   */
  function clash(): WorkStepDecision {
    const clashWith = change?.kind === "conflict" ? (change.with ?? undefined) : undefined;
    const clashIn = reposToldApart(copyStanding(evidence ?? {}).clashes ?? [], repos);
    return cell(
      "C8",
      {
        clashTurn: clashTurn(evidence ?? {}),
        ...clashReviewer(evidence?.next, reader, ask !== undefined),
        ...(clashWith === undefined ? {} : { clashWith }),
        ...(clashIn === undefined ? {} : { clashIn }),
      },
      writesWith(),
    );
  }

  function checked(): WorkStepDecision {
    if (change?.kind === "conflict") return clash();
    // GitHub does not hold the accepted head: it refused the push (its own words, Check again once
    // the person fixed it there), or the head shares no history with the repository it follows.
    const unpublished = publicationRefusalOf(repos);
    if (unpublished !== undefined)
      return cell(
        "C7",
        {
          reason: unpublished.refusal,
          repo: unpublished.repo,
          ...(unpublished.said === undefined ? {} : { githubSaid: unpublished.said }),
        },
        writesWith(
          unpublished.refusal === "github_refused" && !watcher
            ? offered("check-github", "Check again", {
                kind: "check-github",
                repo: unpublished.repo,
              })
            : undefined,
        ),
      );
    const waiting =
      change?.kind === "merge-waits" || change?.kind === "github-wait"
        ? change.reason
        : change?.kind === "base-first" || change?.kind === "base-dropped"
          ? "base"
          : undefined;
    // The pull request of the change's first repository that has one, as HQ's task fields say.
    const pullRequest = repos.find((entry) => entry.pullRequest !== undefined)?.pullRequest;
    const url = pullRequest?.url;
    if (waiting === "review") {
      // A review that asked for changes opens on its own page, where GitHub names who asked.
      const requested = requestedChangesOf(change);
      return cell(
        "C6b",
        { requested },
        primary(
          requested?.url !== undefined
            ? offered("open-review", "Open the review", { kind: "open", url: requested.url })
            : url === undefined
              ? undefined
              : offered("open-pr", "Open the pull request", { kind: "open", url }),
        ),
      );
    }
    if (waiting === "base") {
      // The number names the base in its application, whichever repositories the two hold.
      const base = evidence?.base;
      return cell(
        "C6c",
        {
          title: base === undefined ? undefined : row.baseTitle,
          baseDropped: change?.kind === "base-dropped",
        },
        primary(
          base === undefined
            ? undefined
            : offered("open-base", "Open the work it builds on", {
                kind: "open-base",
                number: base.number,
              }),
        ),
      );
    }
    if (waiting === "checks") {
      const checks = new Set(repos.map((entry) => entry.pullRequest?.checks));
      // HQ names the required checks not passed: only a failed one of them is a failure, never an
      // optional check's, so the pull requests' aggregate (optional checks too) decides none.
      const required = requiredChecksOf(change);
      return cell(
        "C6",
        {
          taken: checks.has("pending"),
          checksFailed: required !== undefined && required.failed.length > 0,
          ...(required === undefined ? {} : { required }),
        },
        writesWith(),
      );
    }
    if (change?.kind === "sending") {
      // Its Mate repairs a clash whatever GitHub's branch holds.
      const turn = clashTurn(evidence ?? {});
      if (turn === "mate" || turn === "mate-asks") return clash();
      return cell(
        "C7",
        {
          reason: change.reason,
          githubTurn: githubTurn(evidence?.next),
          ...clashReviewer(evidence?.next, reader, ask !== undefined),
        },
        writesWith(),
      );
    }
    if (change?.kind === "not-merged") {
      return cell(
        "C9",
        {
          reason: notMergedReasonWords(change.reason, evidence?.mergeRefusal, () => undefined),
          ...(several ? mergedInWords(evidence?.mergeRefusal?.repo, repos, evidence?.merge) : {}),
        },
        writesWith(change.reason === "check failed" ? recovery("preview") : write("merge")),
      );
    }
    // A Force's merge comes by itself, and Git has yet to judge a version against main: nobody's turn.
    if (change == null && evidence?.next?.move === "wait-merge") return cell("C11");
    if (change == null && evidence?.next?.move === "wait-core")
      return cell("C3-judging", {}, writesWith());
    const merge = write("merge");
    const canMerge = evidence?.may?.includes("merge") === true;
    const acceptedBy =
      row.acceptedByName ??
      changePastActor(row.acceptedBy ?? evidence?.acceptedVersion?.acceptedBy, reader);
    const acceptance =
      evidence?.acceptedVersion?.byRule === true
        ? acceptanceMode(evidence.authorUserId)
        : undefined;
    const assigned = evidence?.next?.who;
    const namedMerger =
      evidence?.next?.move === "merge" &&
      Array.isArray(assigned) &&
      assigned.length === 1 &&
      assigned[0] !== reader.userId
        ? assigned[0]
        : undefined;
    const mine = standingAsks.find(({ userId }) => userId === reader.userId);
    if (mine !== undefined && ask === "merge")
      return cell("C5", { actor: reader.person(mine.by) }, writesWith(merge));
    const askedOf = askedNames === undefined ? (row.askedOf ?? namedMerger) : undefined;
    if (merge !== undefined || ask === "merge" || canMerge) {
      return cell(
        "C3",
        { actor: acceptedBy, acceptance, at: row.acceptedMoment },
        writesWith(merge),
      );
    }
    if (askedNames !== undefined || askedOf !== undefined || row.askedOfName !== undefined) {
      return cell(
        "C4",
        {
          actor:
            askedNames ??
            row.askedOfName ??
            (askedOf === undefined ? undefined : reader.person(askedOf)),
        },
        { ...writesWith(), composer: "receipt" },
      );
    }
    if (evidence?.may?.includes("ask") === true) return cell("C4b", {}, writesWith());
    return cell("C3", { actor: acceptedBy, at: row.acceptedMoment, canMerge: false }, writesWith());
  }

  /**
   * An open setup change, by HQ's next move: HQ merging it by itself (`wait-core`), its Mate
   * repairing what HQ can't merge (`merge-main`, `describe`), its merge waiting for the setup it
   * builds on (`merge-waits` for `setup`), the person HQ asks to review what it can't land and its Mate
   * won't repair, gone or never told (`review`, by nobody where HQ lets nobody merge it), or a
   * person's Merge. HQ tells its
   * Mate by itself, so a clash its Mate is named for is being brought in. Never a Draft: no Accept,
   * no Preview check, whatever its standing.
   */
  function setupStep(): WorkStepDecision {
    const next = evidence?.next;
    const mateRepairs = next?.who === "mate";
    if (change?.kind === "merging") return cell("C11");
    // HQ can't land it and its Mate won't repair it: HQ asks its owner, or its mergers, to review it.
    if (next?.move === "review" && next.who === null) {
      const drop = write("drop");
      return cell("S8", { canDrop: drop !== undefined }, writesWith(drop));
    }
    if (next?.move === "review") {
      const merge = write("merge");
      const drop = write("drop");
      // HQ names each person it asks: its Mate's owner, or every eligible merger.
      const people = Array.isArray(next.who) ? next.who : [];
      const named = people.length === 1 ? people[0] : undefined;
      if (ask === "review" || (reader.userId !== undefined && people.includes(reader.userId)))
        return cell(
          "S6",
          { canMerge: merge !== undefined, canDrop: drop !== undefined },
          writesWith(merge ?? drop, merge === undefined ? undefined : drop),
        );
      const actor =
        askedNames ?? row.askedOfName ?? (named === undefined ? undefined : reader.person(named));
      return cell("S7", { actor }, writesWith());
    }
    if (change?.kind === "conflict" || next?.move === "merge-main") return clash();
    if (mateRepairs) return cell("S2", {}, writesWith());
    if (next?.move === "wait-core") return cell("S1", { design }, writesWith());
    if (change?.kind === "merge-waits" && change.reason === "setup") {
      // HQ's own merge waits for the setup; a reader HQ lets merge may merge it before.
      const setupWith = change.with ?? undefined;
      return cell(
        "C6d",
        {
          canMerge: evidence?.may?.includes("merge") === true,
          ...(setupWith === undefined ? {} : { setupWith }),
        },
        writesWith(write("merge")),
      );
    }
    if (change?.kind === "not-merged") return checked();
    const merge = write("merge");
    // HQ offers the reader Merge, or asks it of them.
    if (ask === "merge" || merge !== undefined || evidence?.may?.includes("merge") === true)
      return cell("S3", {}, writesWith(merge));
    if (next?.move === "merge") {
      const named = Array.isArray(next.who) && next.who.length === 1 ? next.who[0] : undefined;
      const actor =
        askedNames ?? row.askedOfName ?? (named === undefined ? undefined : reader.person(named));
      return cell("S4", { actor }, writesWith());
    }
    return cell("S0", { design }, writesWith());
  }

  function merged(): WorkStepDecision {
    const why = stands?.reason;
    const opts = { menu: askMate };
    if (failed.includes("stage"))
      return cell("M2", { reason }, { ...primary(recovery("stage")), menu: askMate });
    if (failed.includes("release")) return cell("M14b", {}, { ...opts, composer: "none" });
    if (mergeOnStage?.kind === "git" && stage?.tone !== undefined && stage.tone !== "attention") {
      const check = stage.check;
      return {
        ...cell(
          "M1g",
          { stage },
          {
            ...opts,
            ...primary(
              check === undefined
                ? undefined
                : offered("stage-check", check.label, { kind: "open", url: check.url }),
            ),
          },
        ),
        tone: stage.tone,
      };
    }
    if (busy.includes("stage")) return cell("M1", { stage }, opts);
    if (why === "outside-production") {
      return cell(
        "M10",
        {},
        {
          composer: "receipt",
          menu: [offered("places", "Places", { kind: "places" }), ...askMate],
        },
      );
    }
    // Its person asked to put it live, so why that stopped comes before where the merge stands.
    const goal = row.goal;
    if (goal?.step === "stopped" && !design && why !== "history-unknown")
      return cell(
        "M20",
        {
          end: goal.end,
          reason:
            goal.refusal === "vault_unknown"
              ? VALUES_UNREAD
              : goal.end !== "refused" || goal.refusal === undefined
                ? undefined
                : (PUT_LIVE_MOVED[goal.refusal] ??
                  knownRefusalWords({ code: goal.refusal, reason: goal.refusal })),
        },
        { ...opts, composer: "receipt" },
      );
    // A setup change's merge says in its own words where it goes.
    if (setup) return cell("S5", { design }, { ...opts, composer: "receipt" });
    if (why === "history-unknown") return cell("M16", {}, { ...opts, composer: "receipt" });
    if (why === "outside-candidate" || why === "not-production")
      return cell("M7", {}, { ...opts, composer: "receipt" });
    if (stands?.release === "pending") return cell("M6", {}, { ...opts, composer: "none" });
    if (why === "no-candidate") return cell("M19", {}, { ...opts, composer: "none" });
    return cell("M15", {}, { ...opts, composer: "receipt" });
  }

  function live(): WorkStepDecision {
    const actual = stands?.liveIn ?? undefined;
    // The release that brought it live: its Work row's, else its own record's `since`.
    const landed = row.liveTag ?? stands?.since ?? undefined;
    const tag = landed ?? actual;
    if (failed.includes("task"))
      return cell(
        "L4",
        { tag, reason },
        { ...primary(recovery("task")), menu: askMate, composer: "row" },
      );
    if (tag === undefined && stands?.reason === "outside-production")
      return cell(
        "L3",
        {},
        {
          composer: "none",
          menu: askMate,
          primary: offered("places", "Places", { kind: "places" }),
        },
      );
    const earlier = landed !== undefined && actual !== undefined && landed !== actual;
    return cell(
      earlier ? "L2" : "L1",
      { tag },
      { composer: earlier ? "none" : "receipt", menu: askMate },
    );
  }
}
