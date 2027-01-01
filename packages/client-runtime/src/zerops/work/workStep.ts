import type { HqAcceptedVersionFacts, HqChange, HqMergeRoute } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { HqWorkAsk, HqWorkRow, HqWorkVerdict } from "@t3tools/shared/hqWork";

import { changePressWords } from "../applicationLadder.ts";
import { listChangeWords, changeListTone } from "../changeWords.ts";
import { knownRefusalWords } from "../hq/refusals.ts";
import type { StandingReader } from "../standingReader.ts";
import { changeReviewLook } from "../draftLook.ts";
import {
  NEED_WORDS,
  workCellText,
  workTurnWord,
  WORK_PRESS_WORDS,
  type WorkCellId,
  VALUES_UNREAD,
} from "../phaseWords.ts";
import {
  DISCONNECT_GITHUB,
  GITHUB_DISCONNECTED,
  githubFreeMove,
  type GithubFreeMove,
  RECONNECT_GITHUB,
  UNARCHIVE_ON_GITHUB,
} from "../standingTable.ts";
import { isDesignChange, isRecipeChange } from "../projectFlow.ts";
import { sideRepos } from "./changeRepos.ts";
import { changeButtons } from "./changeReviewOffers.ts";
import { FIX_WORDS } from "../repoConnection.ts";
import { gitStageForMerge, stageLine, type StageStanding } from "./stageLine.ts";
import { workAftermath, type ChangeWrite } from "./workDrop.ts";

/** A release that gave way on its own: nobody read a plan, so the next release is Production's to start. */
const PUT_LIVE_MOVED: Readonly<Record<string, string>> = {
  production_moved: "Production changed meanwhile. Release it from Production.",
  release_plan_changed: "Production changed meanwhile. Release it from Production.",
};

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
} {
  const moved = change.standing?.change;
  return {
    ahead: change.standing?.draft != null,
    accepting: change.standing?.draft?.kind === "accepting",
    settled: change.state !== undefined && change.state !== "open",
    ...(moved?.kind === "main-moved" ? { behind: sideRepos(moved) } : {}),
  };
}

export const capitalized = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);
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

export function heldRepositoryOf(change: Pick<WorkChangeEvidence, "said" | "repos">) {
  const { said, repos = [] } = change;
  if (!said || (said.now.word !== "github-off" && said.now.word !== "github-refused")) return;
  const name = said.facts.repos?.[0];
  return name
    ? repos.find((entry) => entry.repo === name)?.repo
    : repos.length === 1
      ? repos[0]?.repo
      : undefined;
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
  readonly cell: WorkCellId | "change" | "setup-merged";
  readonly readyDraft?: true;
  readonly composer?: WorkStep["composer"];
  readonly primary?: WorkStepPress | undefined;
  readonly secondary?: WorkStepPress;
  readonly menu?: ReadonlyArray<WorkStepPress>;
  readonly github?: GithubFreeMove;
}

export interface WorkStep extends Omit<ReturnType<typeof workCellText>, "tone"> {
  readonly cell: WorkCellId | "change" | "setup-merged";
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
  readonly said?: HqChange["said"];
  readonly mateWork?: HqChange["mateWork"];
  readonly asks?: boolean | undefined;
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
export function changeOutcome(change: {
  readonly [K in "state" | "standing" | "said"]?: HqChange[K] | undefined;
}): "merged" | "ended" | undefined {
  if (change.said) {
    const word = change.said.now.word;
    if (word === "merged" || word === "merged-outside" || word === "merged-with") return "merged";
    if (word === "dropped" || word.startsWith("dropped-")) return "ended";
    return change.state === "closed" ? "ended" : change.state === "merged" ? "merged" : undefined;
  }
  if (change.standing?.change?.kind === "dropped") return "ended";
  if (change.state === "merged" || change.standing?.change?.kind === "merged") return "merged";
  return change.state === "closed" ? "ended" : undefined;
}

/** How the change's work reaches a repository's main by HQ's record, where its detail says it. */
export function repoMergeRoute(
  change: Pick<WorkChangeEvidence, "repos">,
  repo: string | undefined,
): HqMergeRoute | undefined {
  return change.repos?.find((entry) => entry.repo === repo)?.mergeRoute;
}

/** Project a named change, using its Work verdict whenever that read is present. */
export function namedWorkRow(change: NamedChangeWork): WorkStepRow {
  const { work, number } = change;
  return {
    ...work,
    change: number,
    liveTag: change.liveTag ?? work?.liveTag,
    state: work?.state ?? changeOutcome(change),
    standing: work?.standing === undefined ? change.standing : work.standing,
    changeEvidence: change,
  };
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

function writingPress(action: ReturnType<typeof changeButtons>["writes"][number]) {
  const { press, write, label, sentence } = action;
  return {
    ...offered(press, press === "drop" ? `${label}…` : label, { press, write }),
    sentence,
    ...(press === "drop" ? { destructive: true } : {}),
  };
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

export function standingLabel(standing: WorkStepRow["standing"]) {
  const side = standing?.draft ?? standing?.change;
  return side?.kind.replaceAll("-", " ") ?? "";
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
  const standing = row.standing ?? evidence?.standing;
  const { stands } = row;
  const repos = evidence?.repos ?? [];
  const design = isDesignChange({ repos, title: evidence?.title });
  // A release tags the repository a design is in, and nothing runs it: it stays merged.
  const state = design && row.state === "live" ? "merged" : row.state;
  const dropped = state === "ended" && row.change != null;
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
  const writes =
    detail === undefined || look === undefined
      ? []
      : changeButtons(detail, look, {
          mate,
          reader: reader.userId ?? "",
          person: reader.person,
          now: 0,
        }).writes.map(writingPress);
  const busy = row.busy ?? [];
  const primary = (press: WorkStepPress | undefined): DecisionOffers =>
    press === undefined ? {} : { primary: press };
  const failed = row.failed ?? [];
  const reason = row.reason;
  const merge = evidence?.merge;
  // Each repository's landing: the detail's own, else the merged attempt's.
  const landings = repos.flatMap(({ repo, mergedSha }) => {
    const sha =
      detail === undefined && merge?.state === "merged"
        ? merge.repos.find((entry) => entry.repo === repo)?.mergedSha
        : mergedSha;
    return sha == null ? [] : [{ repo, sha }];
  });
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
    decision.cell !== "dropped";
  return {
    ...decision,
    state,
    word: decision.cell === "change" ? decision.word : workTurnWord(decision.word, waits),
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
        "dropped",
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
    if (state === "merged") return merged();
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
    const reading = listChangeWords(evidence?.said ? evidence : row, reader);
    const seat = reading?.seat;
    const repo = evidence && heldRepositoryOf(evidence);
    const move =
      reading?.now.word === "github-off" ? githubFreeMove(ask ?? evidence?.next?.move) : undefined;
    const free =
      move && (ask === move || (evidence?.asks && evidence.next?.who === "structure-writers"));
    const refused = reading?.now.word === "github-refused" && repo && !watcher;
    const url =
      reading?.now.word === "github-review"
        ? repos.find((entry) => entry.pullRequest)?.pullRequest?.url
        : undefined;
    const press = free
      ? offered(move, WORK_ASK_PRESSES[move].label(), { kind: move })
      : refused
        ? offered("check-github", "Check again", { kind: "check-github", repo })
        : url
          ? offered("open-pr", "Open the review", { kind: "open", url })
          : writes.find((item) => item.id === seat);
    const tone = reading && changeListTone(reading.now);
    const label = reading?.now.label ?? standingLabel(standing);
    return {
      cell: "change",
      word: label,
      explain: reading?.now.line ?? label,
      ...(tone && tone !== "quiet" && { tone }),
      primary: press,
      ...(move && { github: move }),
      ...(free &&
        move === "unarchive" && {
          secondary: offered("disconnect", WORK_ASK_PRESSES.disconnect.label(), {
            kind: "disconnect",
          }),
        }),
      menu: writes.filter((item) => item !== press),
    };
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
    if (isRecipeChange({ repos }))
      return {
        cell: "setup-merged",
        word: "merged",
        explain: design
          ? "Merged. The design is in the merged code."
          : "Merged. Its setup files are in the merged code.",
        ...opts,
        composer: "receipt",
      };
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
