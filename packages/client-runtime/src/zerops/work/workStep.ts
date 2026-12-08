import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  changeWorkKey,
  type HqWork,
  type HqWorkAsk,
  type HqWorkRow,
  type HqWorkVerdict,
} from "@t3tools/shared/hqWork";

import { changePressWords, type ApplicationLadder } from "../applicationLadder.ts";
import { changePastActor, type StandingReader } from "../standingReader.ts";
import { changeReviewLook } from "../draftLook.ts";
import {
  NEED_WORDS,
  workCellText,
  workStepWords,
  workTurnWord,
  WORK_PRESS_WORDS,
  type WorkCellId,
} from "../phaseWords.ts";
import {
  acceptanceMode,
  GITHUB_DISCONNECTED,
  notMergedReasonWords,
  RECONNECT_GITHUB,
} from "../standingTable.ts";
import { changeReviewWriteOffers, workRevisionInProgress } from "./changeReviewOffers.ts";
import { domainOffer } from "./domainOffer.ts";
import { gitStageForMerge, stageLine, type StageStanding } from "./stageLine.ts";
import { workAftermath, type ChangeWrite } from "./workDrop.ts";

/**
 * The one press that answers each Work ask, and the need word every row that lists the ask ends
 * in: that press's own act, said short ("a need word is the press you would make"). The step's
 * presses (`workStep`), the card's hold (`workHold`) and every list's row (`workNeedWord`) read
 * their words here. `phrase` says the act on the work it waits for, where a list leads with it;
 * `cause`, where one press frees every work the ask holds, names what holds them all.
 */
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
  review: {
    word: NEED_WORDS.accept,
    label: () => changePressWords("accept").label,
    phrase: (what: string) => `Accept ${what}`,
  },
  merge: {
    word: NEED_WORDS.merge,
    label: () => changePressWords("merge").label,
    phrase: (what: string) => `Merge ${what}`,
  },
  "ask-mate": {
    word: "Merge main in",
    label: (mate: string) => changePressWords("ask-mate", { mateName: mate }).label,
    phrase: (what: string) => `Merge main into ${what}`,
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
    phrase: (what: string) => `Try ${what} on today's main`,
  },
  reconnect: {
    word: RECONNECT_GITHUB,
    label: () => `${RECONNECT_GITHUB}…`,
    phrase: (what: string) => `${RECONNECT_GITHUB} for ${what}`,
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

/** The act a Work ask needs of the person, as every row that lists it ends (`WORK_ASK_PRESSES`). */
export function workNeedWord(kind: HqWorkAsk["kind"]): string {
  return WORK_ASK_PRESSES[kind].word;
}

/** The act a Work ask needs, said on the work it waits for (`WORK_ASK_PRESSES`). */
export function workNeedPhrase(kind: HqWorkAsk["kind"], what: string): string {
  return WORK_ASK_PRESSES[kind].phrase(what);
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

/** A work's `SharedHold`; none where its ask's press frees that work alone. */
export function sharedHold(need: HqWorkAsk["kind"], repo: string): SharedHold | undefined {
  const ask = WORK_ASK_PRESSES[need];
  return "cause" in ask ? { need, cause: ask.cause, press: ask.label(), repo } : undefined;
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
  | { readonly kind: "reconnect" }
  | { readonly kind: "release" | "put-live" | "places" | "board" | "domain" | "keep-address" }
  | { readonly kind: "open"; readonly url: string }
  | { readonly kind: "open-base"; readonly repo: string; readonly number: number }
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
  readonly hint?: boolean;
  readonly releaseProgress?: WorkReleaseProgress;
}

interface WorkReleaseProgress {
  readonly tag: string;
  readonly step: number;
  readonly total: number;
  readonly at?: string;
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
  readonly hint?: boolean;
  readonly stage?: NonNullable<ReturnType<typeof stageLine>>;
  readonly releaseProgress?: WorkReleaseProgress;
  readonly domain?: ReturnType<typeof domainOffer>;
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
  readonly run?: "starting" | "stopping" | "done" | "closed" | "stopped" | undefined;
};

export type WorkChangeEvidence = {
  readonly asked?: HqChange["asked"] | undefined;
  readonly authorUserId?: HqChange["authorUserId"] | undefined;
} & {
  readonly [
    Field in
      | "standing"
      | "next"
      | "may"
      | "merge"
      | "acceptedVersion"
      | "previewBuild"
      | "pullRequest"
      | "repo"
      | "mergeRefusal"
  ]?: HqNavigationChange[Field] | undefined;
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
  readonly acceptedBySetting?: boolean | undefined;
  readonly selectedVersion?: number | undefined;
  readonly baseTitle?: string | undefined;
  readonly taskStanding?: TaskStanding | undefined;
  readonly stage?: StageStanding | undefined;
  readonly reason?: string | undefined;
  readonly stageAddress?: { readonly url: string } | undefined;
  readonly liveAddress?: { readonly host: string; readonly url: string } | undefined;
  readonly liveMoment?: string | undefined;
  readonly closedWhen?: string | undefined;
};

/** The cells of a change ready to merge, whoever its merge waits on. */
export const MERGEABLE_CELLS: ReadonlySet<WorkCellId> = new Set(["C3", "C4", "C4b", "C5"]);

export interface WorkStepApp {
  readonly name?: string | undefined;
  readonly ladder?: ApplicationLadder | undefined;
  readonly answer?: Pick<HqWork, "release" | "live"> | undefined;
  readonly releaseAction?: "release" | "put-live" | undefined;
  readonly mayRelease?: boolean | undefined;
  readonly releaseRun?:
    | {
        readonly tag: string;
        readonly mine: boolean;
        readonly actor?: string | undefined;
        readonly step?: number | undefined;
        readonly stepAt?: string | undefined;
        readonly failure?: string | undefined;
        readonly first?: boolean | undefined;
      }
    | undefined;
  readonly gitProductionBranch?: string | undefined;
  readonly automaticMergeWithheld?: boolean | undefined;
  readonly draftModeHint?: boolean | undefined;
  readonly disconnectedCount?: number | undefined;
  readonly domain?: Parameters<typeof domainOffer>[0] | undefined;
}

export interface WorkStepReader extends Pick<StandingReader, "mateName" | "userId" | "person"> {
  readonly canRecover?: boolean | undefined;
  readonly mayAskMate?: boolean | undefined;
  readonly watching?: boolean | undefined;
}

type NamedChangeWork = Pick<HqChange, "repo" | "number"> &
  WorkChangeEvidence & {
    readonly state?: HqChange["state"] | undefined;
    readonly liveTag?: string | undefined;
    readonly work?: (HqWorkVerdict & WorkStepRow) | undefined;
  };

/**
 * A Draft another Draft holds (HQ's `heldBy`: its work was combined into that one) is told by its
 * holder: it stands as no row, wait or count of its own, wherever the Mate's work is counted or
 * listed (the pill, the Board), whether or not it has an accepted version of its own. HQ asks nobody
 * for it, so it waits on nobody.
 */
export function toldByItsHolder(change: {
  readonly [Field in "heldBy" | "standing"]?: HqChange[Field] | undefined;
}): boolean {
  return change.heldBy !== undefined && change.standing?.draft != null;
}

/** A change as far as its holder tells it (`toldByItsHolder`). */
export type WorkHolderChange = Pick<HqChange, "repo" | "number" | "heldBy" | "standing">;

/** HQ's Work rows less those of the Drafts their holder tells (`toldByItsHolder`). */
export function workUntoldByHolders<Row extends Pick<HqWorkRow, "change">>(
  rows: ReadonlyArray<Row>,
  changes: ReadonlyArray<WorkHolderChange>,
): ReadonlyArray<Row> {
  const held = new Set(
    changes.filter(toldByItsHolder).map((change) => changeWorkKey(change.repo, change.number)),
  );
  if (held.size === 0) return rows;
  return rows.filter(
    (row) => row.change === null || !held.has(changeWorkKey(row.change.repo, row.change.number)),
  );
}

/** Project a named change, using its Work verdict whenever that read is present. */
export function changeWorkStep(change: NamedChangeWork, app: WorkStepApp, reader: WorkStepReader) {
  const { work, repo, number } = change;
  return workStep(
    {
      ...work,
      change: { repo, number },
      liveTag: change.liveTag ?? work?.liveTag,
      state:
        work?.state ??
        // HQ's merged standing outranks a closed pull request: work merged as part of another
        // change closes its own pull request unmerged.
        (change.standing?.change?.kind === "dropped"
          ? "ended"
          : change.state === "merged" || change.standing?.change?.kind === "merged"
            ? "merged"
            : change.state === "closed"
              ? "ended"
              : undefined),
      standing: work?.standing === undefined ? change.standing : work.standing,
      changeEvidence: change,
    },
    app,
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
    ...offered(
      press === "ask" && write.kind === "ask-version-merge" ? `ask:${write.userId}` : press,
      press === "drop" ? `${label}…` : label,
      { press, write } as ChangeWrite,
    ),
    sentence,
    ...(press === "drop" ? { destructive: true } : {}),
  };
}

type DecisionOffers = Omit<WorkStepDecision, "cell" | keyof ReturnType<typeof workCellText>>;
type TextEvidence = Omit<Parameters<typeof workCellText>[1], "mate">;

/** Work arranges the offers from the owning reads, against the standing those reads prove. */
export function workStep(row: WorkStepRow, app: WorkStepApp, reader: WorkStepReader): WorkStep {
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
  const { state, stands } = row;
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
  const revising = workRevisionInProgress(standing, { ...row, mine: own });
  const writes =
    detail === undefined || look === undefined || watcher
      ? []
      : changeReviewWriteOffers(detail, look, {
          ladder: app.ladder,
          mateName: mate,
          nameOf: reader.person,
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
  const reason =
    row.reason ??
    build?.parts?.find(({ outcome }) => outcome === "failed")?.reason ??
    build?.reason;
  const merge = evidence?.merge;
  const mergedSha =
    detail === undefined && merge?.state === "merged" ? merge.mergedSha : detail?.mergedSha;
  const mergeOnStage =
    state === "merged" && !failed.includes("stage")
      ? row.stage?.kind === "git"
        ? gitStageForMerge(
            row.stage,
            row.stage.pushes,
            row.change?.repo ?? evidence?.repo,
            mergedSha,
          )
        : busy.includes("stage") || stands?.stage === true
          ? row.stage
          : undefined
      : undefined;
  const stage = stageLine(mergeOnStage, { kind: "work" });
  const domain = app.domain === undefined ? undefined : domainOffer(app.domain);
  const release = app.answer?.release;
  const tag = release?.tag ?? undefined;
  const oldTag = app.answer?.live?.tag;
  const recovery = (failure: WorkRecovery["failure"]) =>
    !watcher && reader.canRecover === true ? workRecoveryPress(row.ask, failure, mate) : undefined;

  const decision = classify();
  const here = keeps || (decision.cell === "T1" && !watcher);
  const waits =
    !watcher &&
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
    ...(domain === undefined ? {} : { domain }),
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
      ask === "reconnect" ||
      (change?.kind === "blocked" && change.reason === GITHUB_DISCONNECTED)
    ) {
      const canReconnect = !watcher && ask === "reconnect";
      const press = canReconnect
        ? offered("reconnect", WORK_ASK_PRESSES.reconnect.label(), { kind: "reconnect" })
        : undefined;
      return cell(
        "C13",
        { canReconnect, repo: evidence?.repo ?? row.change?.repo, count: app.disconnectedCount },
        { ...primary(press), menu: [] },
      );
    }
    if (row.selectedVersion !== undefined && look?.draft !== true && draft != null)
      return checked();

    if (change?.kind === "rebuild-failed" || ask === "rebuild") {
      const again = write("rebuild");
      const unavailable = build?.origin === "rebuild" && build.state === "unavailable";
      // HQ supplies the latest build of the latest Accepted version: one brought over before the
      // Preview existed never ran there, so nothing failed.
      if (
        change?.kind === "rebuild-failed" &&
        build?.state === "unavailable" &&
        build.reason === "not on the Preview before go-live"
      )
        return cell("C10-not-yet", {}, writesWith(write("accept") ?? write("accept-merge")));
      const fix = recovery("preview");
      if (unavailable) {
        const retry = again === undefined ? undefined : { ...again, label: "Try again" };
        return cell("C10-unavailable", {}, writesWith(retry));
      }
      return cell("C10", {}, writesWith(fix ?? (ask === "rebuild" ? again : undefined)));
    }
    if (busy.includes("preview") || draft?.kind === "accepting" || change?.kind === "rebuilding") {
      const index = build?.steps?.findIndex(({ state }) => state === "started") ?? -1;
      const progress =
        index < 0 || build?.steps === undefined
          ? undefined
          : workStepWords(index + 1, build.steps.length, true);
      const automatic = draft?.kind === "accepting" && draft.note === "then merges";
      return cell(
        automatic ? "C2" : "C1",
        { progress, rebuilding: change?.kind === "rebuilding" },
        writesWith(undefined, write("stop")),
      );
    }
    if (change?.kind === "merging") return cell("C11");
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
    if (draft?.kind === "failed" || failed.includes("preview")) {
      return cell(
        build?.origin === "work" ? "D8" : "D6",
        { reason },
        writesWith(recovery("preview")),
      );
    }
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
      if (watcher || (!own && ask === undefined && writes.length === 0)) {
        return cell(
          "D9",
          { owner: row.holderOwner, reason: "ready" },
          { composer: "none", readyDraft: true },
        );
      }
      const accept = write("accept");
      const both = write("accept-merge");
      const first = writes.find(({ id }) => id === "accept" || id === "accept-merge");
      const id =
        first !== undefined && first === both
          ? "D4"
          : app.automaticMergeWithheld === true
            ? "D5"
            : app.draftModeHint === true
              ? "D2"
              : "D3";
      return cell(
        id,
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
    if (change != null || state === "checked" || ask === "merge" || ask === "ask-mate")
      return checked();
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
      press("done", "Mark done"),
    ].filter((value) => value !== undefined);
    if (task?.run === "stopping") return cell("T14");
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

  function checked(): WorkStepDecision {
    const notMergedBecauseOfConflict =
      change?.kind === "not-merged" && change.reason === "conflict";
    if (ask === "ask-mate" || change?.kind === "conflict" || notMergedBecauseOfConflict) {
      const taken =
        (change?.kind === "conflict" || change?.kind === "not-merged") && change.notice === "taken";
      return cell(
        "C8",
        { taken, watcher: watcher || (!own && ask === undefined), owner: row.holderOwner },
        writesWith(taken ? undefined : write("ask-mate")),
      );
    }
    const waiting =
      change?.kind === "merge-waits" || change?.kind === "github-wait"
        ? change.reason
        : change?.kind === "base-first" || change?.kind === "base-dropped"
          ? "base"
          : undefined;
    const url = evidence?.pullRequest?.url;
    if (waiting === "review")
      return cell(
        "C6b",
        {},
        primary(
          url === undefined
            ? undefined
            : offered("open-pr", "Open the pull request", { kind: "open", url }),
        ),
      );
    if (waiting === "base") {
      const base = evidence?.next?.on;
      return cell(
        "C6c",
        {
          title: base === undefined ? undefined : row.baseTitle,
          baseDropped: change?.kind === "base-dropped",
        },
        primary(
          base === undefined
            ? undefined
            : offered("open-base", "Open the work it builds on", { kind: "open-base", ...base }),
        ),
      );
    }
    if (waiting === "checks") {
      const checks = evidence?.pullRequest?.checks;
      return cell(
        "C6",
        { taken: checks === "pending", checksFailed: checks === "failing" },
        writesWith(),
      );
    }
    if (change?.kind === "sending")
      return cell("C7", { reason: change.reason }, writesWith(write("ask-mate")));
    if (change?.kind === "not-merged") {
      return cell(
        "C9",
        {
          reason: notMergedReasonWords(change.reason, evidence?.mergeRefusal, () => undefined),
        },
        writesWith(change.reason === "check failed" ? recovery("preview") : write("merge")),
      );
    }
    const merge = write("merge");
    const canMerge = evidence?.may?.includes("merge") === true;
    const acceptedBy =
      row.acceptedByName ??
      changePastActor(row.acceptedBy ?? evidence?.acceptedVersion?.acceptedBy, reader);
    const acceptance =
      row.acceptedBySetting === true
        ? "accepted-by-your-setting"
        : evidence?.acceptedVersion?.byRule === true
          ? acceptanceMode(evidence.authorUserId, reader.userId)
          : undefined;
    const acceptor = acceptance === "accepted-by-your-setting" ? "your setting" : acceptedBy;
    const assigned = evidence?.next?.who;
    const namedMerger =
      evidence?.next?.move === "merge" &&
      Array.isArray(assigned) &&
      assigned.length === 1 &&
      assigned[0] !== reader.userId
        ? assigned[0]
        : undefined;
    const askedOf = row.askedOf ?? evidence?.asked?.userId ?? namedMerger;
    if (
      askedOf !== undefined &&
      askedOf === reader.userId &&
      ask === "merge" &&
      acceptedBy !== "you"
    ) {
      return cell("C5", { actor: acceptedBy }, writesWith(merge));
    }
    if (merge !== undefined || ask === "merge" || canMerge) {
      return cell(
        "C3",
        { actor: acceptor, acceptance, at: row.acceptedMoment },
        {
          ...writesWith(merge),
          ...(app.draftModeHint === true &&
          own &&
          (detail === undefined
            ? ask === "merge" && change?.kind === "mergeable"
            : merge !== undefined)
            ? { hint: true }
            : {}),
        },
      );
    }
    if (
      askedOf !== undefined ||
      row.askedOfName !== undefined ||
      write("take-back") !== undefined
    ) {
      return cell(
        "C4",
        {
          actor: row.askedOfName ?? (askedOf === undefined ? undefined : reader.person(askedOf)),
          app: app.name,
        },
        { ...writesWith(undefined, write("take-back")), composer: "receipt" },
      );
    }
    const request = writes.find(({ id }) => id.startsWith("ask:"));
    if (request !== undefined) return cell("C4b", { app: app.name }, writesWith(request));
    return cell("C3", { actor: acceptor, at: row.acceptedMoment, canMerge: false }, writesWith());
  }

  function merged(): WorkStepDecision {
    const fold = release?.candidate == null ? "row" : (`fold:${release.candidate}` as const);
    const carried = stands?.release === "carried";
    const why = stands?.reason;
    const run = app.releaseRun;
    const settingUp = release?.inFlight == null && run?.first === true && run.step !== undefined;
    const inFlight = release?.inFlight ?? (settingUp ? run.tag : undefined);
    const releasePress =
      carried && !watcher && app.releaseAction === "release" && tag !== undefined
        ? offered("release", WORK_PRESS_WORDS.release(tag), { kind: "release" })
        : undefined;
    const first =
      carried && !watcher && app.releaseAction === "put-live"
        ? offered("put-live", WORK_PRESS_WORDS.first, { kind: "put-live" })
        : undefined;
    const opts = { menu: askMate };
    if (carried && inFlight != null) {
      const active = run?.tag === inFlight ? run : undefined;
      const releaseProgress =
        active?.step === undefined
          ? undefined
          : {
              tag: inFlight,
              step: active.step,
              total: 2,
              ...(active.stepAt === undefined ? {} : { at: active.stepAt }),
            };
      return cell(
        active?.mine === true || settingUp ? "M12" : "M13",
        {
          tag: inFlight,
          actor: active?.actor,
          progress:
            releaseProgress === undefined
              ? undefined
              : workStepWords(releaseProgress.step, releaseProgress.total),
          oldTag,
          app: app.name,
          first: active?.first,
        },
        {
          ...opts,
          composer: active?.mine === true ? fold : "receipt",
          ...(releaseProgress === undefined ? {} : { releaseProgress }),
        },
      );
    }
    if (failed.includes("release") && run?.failure !== undefined && run.mine) {
      const retry =
        releasePress === undefined ? [] : [{ ...releasePress, label: `Release ${tag} again…` }];
      return cell(
        failed.includes("stage") ? "M2+M14" : "M14",
        {
          tag: run.tag,
          reason: run.failure,
          oldTag,
          first: run.first,
        },
        { ...primary(recovery("release")), menu: [...retry, ...askMate] },
      );
    }
    if (failed.includes("stage"))
      return cell(
        "M2",
        { reason, oldTag },
        {
          ...primary(recovery("stage")),
          menu: releasePress === undefined ? askMate : [releasePress, ...askMate],
        },
      );
    if (failed.includes("release")) return cell("M14b", {}, { ...opts, composer: "none" });
    if (mergeOnStage?.kind === "git" && stage?.tone !== undefined) {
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
    if (busy.includes("stage")) return cell("M1", { stage, oldTag }, opts);
    if (why === "outside-production" || release?.reason === "outside-production") {
      return cell(
        "M10",
        {},
        {
          composer: "receipt",
          menu: [offered("places", "Places", { kind: "places" }), ...askMate],
        },
      );
    }
    if (why === "history-unknown") return cell("M16", {}, { ...opts, composer: "receipt" });
    if (why === "outside-candidate" || why === "not-production") {
      if (release?.reason === "first-setup")
        return cell(
          "M17",
          { reason: why === "not-production" ? row.change?.repo : undefined },
          { ...opts, composer: "none" },
        );
      if (release?.reason === "nothing-new") return cell("M18", {}, { ...opts, composer: "none" });
      return cell("M7", {}, { ...opts, composer: "receipt" });
    }
    if (stands?.release === "pending") return cell("M6", {}, { ...opts, composer: "none" });
    if (release?.reason === "first-setup" && carried) {
      if (first !== undefined)
        return cell("M8", { tag, stage }, { ...opts, primary: first, composer: fold });
      if (app.mayRelease === false) return cell("M9", {}, { ...opts, composer: "receipt" });
    }
    if (carried && app.mayRelease === false && tag !== undefined)
      return cell(
        "M5",
        { tag, app: app.name },
        { composer: "receipt", menu: [offered("board", "Board", { kind: "board" }), ...askMate] },
      );
    if (releasePress !== undefined) {
      const id =
        app.gitProductionBranch !== undefined ? "M11" : stands?.stage === true ? "M3" : "M4";
      const tryStage =
        id === "M3" && row.stageAddress !== undefined
          ? offered("try-stage", "Try on Stage ↗", { kind: "open", url: row.stageAddress.url })
          : undefined;
      return cell(
        id,
        { tag, stage, branch: app.gitProductionBranch },
        {
          ...opts,
          primary: tryStage ?? releasePress,
          ...(tryStage === undefined ? {} : { menu: [releasePress, ...askMate] }),
          composer: fold,
        },
      );
    }
    if (why === "no-candidate") return cell("M19", {}, { ...opts, composer: "none" });
    return cell("M15", { releaseReason: release?.reason }, { ...opts, composer: "receipt" });
  }

  function live(): WorkStepDecision {
    const actual = stands?.liveIn ?? undefined;
    // The release that brought it live: its Work row's, else its own record's `since`.
    const landed = row.liveTag ?? stands?.since ?? undefined;
    const tag = landed ?? actual;
    const address = row.liveAddress;
    const open =
      address === undefined
        ? undefined
        : offered("open-live", "Open", { kind: "open", url: address.url });
    if (failed.includes("task"))
      return cell(
        "L4",
        { tag, reason },
        { ...primary(recovery("task")), menu: askMate, composer: "row" },
      );
    if (
      tag === undefined &&
      (release?.reason === "outside-production" || stands?.reason === "outside-production")
    )
      return cell(
        "L3",
        {},
        {
          composer: "none",
          menu: askMate,
          primary: offered("places", "Places", { kind: "places" }),
        },
      );
    if (domain === "ending" && !watcher)
      return cell(
        "L5",
        { tag, address: address?.host, at: row.liveMoment },
        {
          composer: "receipt",
          primary: offered("domain", "Put it on your domain…", { kind: "domain" }),
          secondary: offered("keep-address", "Later, keep this address", { kind: "keep-address" }),
          menu: askMate,
        },
      );
    const earlier = landed !== undefined && actual !== undefined && landed !== actual;
    return cell(
      earlier ? "L2" : "L1",
      { tag, address: address?.host, at: row.liveMoment },
      { ...primary(open), composer: earlier ? "none" : "receipt", menu: askMate },
    );
  }
}
