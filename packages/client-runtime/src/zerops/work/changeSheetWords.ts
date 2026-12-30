import { listWords } from "@t3tools/shared/listWords";
/**
 * What a change's sheet says of its standing, in its own sentences: the title and body under Now,
 * HQ's notes, the check's progress, GitHub's aggregate and the Mate's repair of a change GitHub holds
 * back. The work door's `changeSheet` answer composes them with the change's steps.
 *
 * @module zerops/work/changeSheetWords
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { acceptedTime as acceptTime } from "../acceptedTime.ts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { agoWords } from "@t3tools/shared/timeWords";

import { PREVIEW_BUILD_MAY_FINISH } from "../applicationLadder.ts";
import { blockingHolds, changeReference } from "../baseNote.ts";
import { previewPartPhases } from "../buildProgress.ts";
import { BUILD_PHASE_WORDS, buildStepWords, buildWords, CLASH_WORDS } from "../buildWords.ts";
import { baseRepairWords, repairRelated } from "../changeAct.ts";
import { deployFollowText } from "../hq/deployAnswer.ts";
import type { ChangeStageState } from "../stageMarks.ts";
import { stageDidNotTakeWords } from "../changeHistory.ts";
import {
  changeMerger,
  changeStageDeployment,
  changeStatusWord,
  changeWorkStatus,
  previewReplacementNote,
  type ChangePlacement,
} from "../changeStatus.ts";
import type { ChangeReviewLook } from "../draftLook.ts";
import {
  changeNextWords,
  changeNoticeWords,
  changeStandingWords,
  newerWorkTitle,
  previewNotYetWords,
  standingTitle,
} from "../mateNextStep.ts";
import { repoListWords } from "../mergeRefusal.ts";
import type { StandingReader } from "../standingReader.ts";
import {
  missedMergeOf,
  requestedChangesOf,
  requestedChangesPrompt,
  requiredChecksOf,
} from "../githubWait.ts";
import type { PreviewBuildPart } from "../partLook.ts";
import { clashMateWords, type WorkCellId } from "../phaseWords.ts";
import {
  ACCEPTANCE_MODE_WORDS,
  changeGithubFree,
  notMergedReasonWords,
  WAIT_FOR_GITHUB,
} from "../standingTable.ts";
import { changeReviewWriteOffers, workRevisionInProgress } from "./changeReviewOffers.ts";
import { reposToldApart } from "./changeRepos.ts";
import {
  capitalized,
  changeHoldRepo,
  clashReviewer,
  clashTurn,
  copyStanding,
  draftClashes,
  previewFailureReason,
  publicationRefusalOf,
} from "./workStep.ts";

/** Reconciliation brings both histories into one change on Mate. */
export function reconcileMirrorAsk(repo: string): string {
  return `Bring the two main branches of ${repo} back in step. Open one change in Mate that includes the work from both mains so I can review it. Keep both histories and leave merging to me.`;
}

/** One step of a check's progress, as a step list draws it. */
interface PreviewStep {
  readonly id: string;
  readonly label: string;
  readonly state: "queued" | "running" | "done" | "failed";
  readonly stateLabel: string;
}

/**
 * The checks of a change's pull requests as one, as its GitHub aggregate reads them: failing where
 * any fails, pending where any runs, passing where every reported one passes.
 */
function githubChecksOf(change: {
  readonly repos: ReadonlyArray<{
    readonly pullRequest?: { readonly checks?: "pending" | "passing" | "failing" } | undefined;
  }>;
}) {
  const checks = new Set(change.repos.map(({ pullRequest }) => pullRequest?.checks));
  checks.delete(undefined);
  if (checks.size === 0) return undefined;
  if (checks.has("failing")) return "failing";
  return checks.has("pending") ? "pending" : "passing";
}

/** GitHub's aggregate belongs to the published version served by the metadata read. */
export function reviewGithubCheck(change: HqChange, look: ChangeReviewLook) {
  if (look.draft) return undefined;
  if (change.mergedAt !== null) return mergedGithubCheck(change);
  const side = change.standing?.change;
  const required =
    (side?.kind === "github-wait" || side?.kind === "merge-waits") && side.reason === "checks";
  // HQ names the required checks not passed: an optional check's failure fails nothing here.
  const named = requiredChecksOf(side);
  if (named !== undefined)
    return named.failed.length > 0
      ? ({ required, words: `Failed: ${repoListWords(named.failed)}`, tone: "failed" } as const)
      : ({
          required,
          words: `Waiting for ${repoListWords(named.waiting)}`,
          tone: "busy",
        } as const);
  switch (githubChecksOf(change)) {
    case "pending":
      return { required, words: "Running", tone: "busy" } as const;
    case "passing":
      return { required, words: "Passed", tone: "quiet" } as const;
    case "failing":
      return { required, words: "Failed", tone: "failed" } as const;
    case undefined:
      return required
        ? ({ required, words: "Waiting for GitHub", tone: "busy" } as const)
        : undefined;
  }
}

/**
 * A merged change's checks at their last read: nothing waits on them any more, so one still running
 * when it merged (a forced merge does not wait) ended unfinished, never pending.
 */
function mergedGithubCheck(change: HqChange) {
  const ended = { required: false, ended: true } as const;
  switch (githubChecksOf(change)) {
    case "failing":
      return { ...ended, words: "Failed", tone: "failed" } as const;
    case "passing":
      return { ...ended, words: "Passed", tone: "quiet" } as const;
    case "pending":
      return { ...ended, words: "Not finished when it merged", tone: "ended" } as const;
    case undefined:
      return undefined;
  }
}

/**
 * The Mate's repair of a change GitHub holds back: the GitHub work brought into it where its branch
 * diverged there (in the repositories whose mirror says so, else all of them), or the paused
 * repository's two mains brought in step.
 */
export function reviewGithubRecovery(
  change: Pick<HqChange, "repos" | "number" | "branch" | "standing">,
  pausedRepo: string | undefined,
) {
  const side = change.standing?.change;
  const requested = requestedChangesPrompt(change, side);
  if (requested !== undefined) return { ...requested, branch: change.branch };
  if (side?.kind !== "sending") return undefined;
  switch (side.reason) {
    case "diverged": {
      const diverged = change.repos.filter((entry) => entry.mirrorDivergedSince !== undefined);
      const where = repoListWords(
        (diverged.length === 0 ? change.repos : diverged).map(({ repo }) => repo),
      );
      return {
        branch: change.branch,
        label: "bring in the GitHub work",
        prompt: `Bring the work pushed to its GitHub branch into change #${change.number} in ${where}. Keep the work from both sides in this change, then publish the updated branch for review. Leave merging to me.`,
      };
    }
    case "behind":
    case "pending":
      return pausedRepo === undefined
        ? undefined
        : {
            branch: "main",
            label: "bring the mains in step",
            prompt: reconcileMirrorAsk(pausedRepo),
          };
    default:
      return undefined;
  }
}

/**
 * Where people edited an open pull request's title or Mate's section on GitHub, HQ no longer writes
 * that text: said once, naming the repositories when the change has several.
 */
export function pullRequestTextNotes(change: Pick<HqChange, "repos">) {
  const edited = change.repos.filter(
    ({ pullRequest }) => pullRequest?.state === "open" && pullRequest.textEditedSince !== undefined,
  );
  if (edited.length === 0) return [];
  const where = oneOrMany(
    change.repos.length,
    "",
    ` in ${repoListWords(edited.map(({ repo }) => repo))}`,
  );
  const pulls = oneOrMany(edited.length, "pull request's", "pull requests'");
  return [`The ${pulls} text on GitHub${where} is now people's own, so Mate no longer writes it.`];
}

export interface RelatedChange {
  readonly title: string;
  readonly authorUserId?: string | null | undefined;
  /** Its Mate: HQ combines only a Mate's own open changes (combine_not_own). */
  readonly mateProjectId?: string | undefined;
}

/** Where the change is delivered: the Stages a merge feeds, and their deploys. */
export type ChangeReviewDelivery = Pick<ChangePlacement, "ladder" | "environments">;

interface ReviewSheetWords {
  readonly title: string;
  readonly body: string;
  /** A quiet body that remains necessary even while the title already says the busy state. */
  readonly whySaid?: true;
  /** A fact that belongs on the same line as the GitHub link. */
  readonly statusDetail?: string;
  /** HQ's notes on the standing, one line each in HQ's order: facts, said beside any body. */
  readonly notes?: ReadonlyArray<string>;
  readonly previewProgress?: ReturnType<typeof reviewPreviewProgress>;
  readonly stage?: {
    readonly kind: ChangeStageState["kind"];
    readonly line: string;
  };
  readonly tone?: "asks" | "attention" | "failed" | "busy" | "done" | "quiet";
}

/** Each part that failed, by its name where the build has several, its phase and reason. */
function failedParts(parts: ReadonlyArray<PreviewBuildPart>): string {
  return parts
    .flatMap(({ name, result }) => {
      if (result?.outcome !== "failed" && result?.outcome !== "unavailable") return [];
      const phase =
        result.phase === undefined ? "" : `${BUILD_PHASE_WORDS[result.phase].toLowerCase()} `;
      const state = result.outcome === "failed" ? "failed" : "did not answer";
      const reason = result.reason === undefined ? "" : `: ${result.reason.replace(/\.$/u, "")}`;
      // A part that clashes with main never built: the clash is the whole of what happened.
      const said = result.reason?.startsWith(CLASH_WORDS)
        ? `it ${result.reason}.`
        : `${phase}${state}${reason}.`;
      return [
        parts.length > 1 ? `${name} · ${said}` : said.charAt(0).toUpperCase() + said.slice(1),
      ];
    })
    .join(" ");
}

function reviewPreviewProgress(
  parts: ReadonlyArray<PreviewBuildPart>,
  running: boolean,
  since: string | undefined,
) {
  // One part's steps are the build's own; several are each said with their part's name.
  const several = parts.length > 1;
  const timelines = parts.flatMap(({ name, steps, result }) => {
    const remaining = previewPartPhases(steps);
    if (remaining.length === 0) return [];
    const timeline = remaining.map((phase): PreviewStep => {
      const phaseWord = BUILD_PHASE_WORDS[phase];
      const step = {
        id: `${name}:${phase}`,
        label: several ? `${name} · ${phaseWord}` : phaseWord,
      };
      const reported = steps.find((report) => report.phase === phase)?.state;
      if (reported === "started" && running) {
        return { ...step, state: "running", stateLabel: buildStepWords({ state: "building" }) };
      }
      if (reported === "passed") {
        return { ...step, state: "done", stateLabel: buildStepWords({ state: "live" }) };
      }
      if (reported === "failed") {
        return {
          ...step,
          state: "failed",
          stateLabel: buildStepWords({ state: "failed", reason: result?.reason ?? null }),
        };
      }
      return { ...step, state: "queued", stateLabel: buildStepWords({ state: "queued" }) };
    });
    return [{ name, steps: timeline }];
  });
  const counts = timelines.flatMap(({ name, steps }) => {
    const current = steps.findIndex(({ state }) => state === "running");
    if (current === -1) return [];
    const count = `Step ${current + 1} of ${steps.length}`;
    return [timelines.length > 1 ? `${name} · ${count}` : count];
  });
  return { steps: timelines.flatMap(({ steps }) => steps), count: counts.join(" · "), since };
}

/** Shape the sheet from HQ's standing and visible related changes. */
export function changeSheetVerdict(
  change: HqChange,
  look: ChangeReviewLook,
  {
    canViewBase,
    conflictCount,
    delivery,
    mate,
    mateName,
    mirrorPaused,
    nameOf,
    now,
    clock,
    parts,
    relatedChange,
    viewerId,
    watching,
    writeRefused,
  }: {
    readonly canViewBase: boolean;
    readonly conflictCount: number;
    readonly delivery?: ChangeReviewDelivery | undefined;
    /** Its Mate, where it is stopped (`StandingReader.mate`). */
    readonly mate?: StandingReader["mate"];
    readonly mateName: string;
    readonly mirrorPaused?: boolean | undefined;
    readonly nameOf: (userId: string) => string | undefined;
    readonly now: number;
    /** The reader's clock, as the sheet's steps say a time (`useSheetClock`). */
    readonly clock: (iso: string) => string;
    readonly parts: ReadonlyArray<PreviewBuildPart>;
    readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
    readonly viewerId?: string | undefined;
    readonly watching?: boolean | undefined;
    readonly writeRefused?: boolean | undefined;
  },
) {
  const changeSide = change.standing?.change;
  const draftSide = change.standing?.draft;
  const mergeableNotes = changeSide?.kind === "mergeable" ? (changeSide.notes ?? []) : [];
  // The repository whose GitHub connection a reconnect is about: the one that merges there.
  const repo = changeHoldRepo(change) ?? "";
  const freeing = changeGithubFree(change);
  const ladder = delivery?.ladder;
  const revising = workRevisionInProgress(change.standing);
  const { firstAccept, writes } = changeReviewWriteOffers(change, look, {
    ladder,
    mateName,
  });
  const reader = {
    mateName,
    mate,
    userId: viewerId,
    person: nameOf,
    clock,
    relatedChange: (number: number) => relatedChange?.(number),
  };
  const placement = { ladder, environments: delivery?.environments };
  const status = changeWorkStatus(change, reader, placement);
  const { step } = status;
  const { cell } = step;
  const work =
    cell === "C10-not-yet" && firstAccept !== undefined
      ? "draft"
      : (look.row?.workKind ?? (look.draft ? "draft" : "change"));
  const readerWords = changeStandingWords(change, look.row, reader);
  const { accept, acceptor, acceptedVersion, newerWork } = readerWords;
  // The body says the rest in the sheet's own sentences.
  const title = standingTitle(step, readerWords.draftLabel);
  const titleOf = (number: number) => relatedChange?.(number)?.title;
  const baseNumber = change.base?.number;
  const baseTitle = baseNumber === undefined ? undefined : titleOf(baseNumber);
  const base = baseNumber === undefined ? "its base" : changeReference(baseNumber, () => baseTitle);
  const basePresses = (look.row?.basePresses ?? [])
    .filter((press) => (watching ? press.kind === "view-base" : writes.length > 0 || writeRefused))
    .map((press) => {
      const related =
        press.kind === "view-base"
          ? changeReference(press.number, titleOf)
          : repairRelated(press, titleOf);
      return {
        press,
        label:
          press.kind === "view-base"
            ? `View ${related}`
            : baseRepairWords(press.kind, mateName, `"${look.title}"`, related).label,
      };
    });
  // A pressed Merge HQ refused, on a change that waits for its recheck or can merge again: said, with HQ's reason.
  const missed = missedMergeOf(change, changeSide, reader);
  const missedNotes =
    missed === undefined ? [] : [[missed.pressed, missed.why].filter(Boolean).join(" ")];
  // Several repositories: in which it clashes. At any other moment than its accepted version's clash, its Draft's alone.
  const clashes = cell === "C8" ? copyStanding(change).clashes : draftClashes(change);
  const clashIn = reposToldApart(clashes ?? [], change.repos);
  const clashWords = `It clashes with the merged code${clashIn === undefined ? "" : ` in ${clashIn}`}.`;
  // Whose turn the clash is, as HQ's next move says it: its Mate's, or the people asked to review.
  const turn = clashTurn(change);
  const reviewer = clashReviewer(change.next, { userId: viewerId, person: nameOf });
  // The sentence of a clash its Mate settles says that its notice waits or was taken.
  const settles = turn === "mate" || turn === "mate-asks" || turn === "mate-away";
  const notice = settles ? undefined : changeNoticeWords(look.row?.notice, mateName);
  const clashTurnLine =
    turn === "mate" || turn === "mate-asks" || turn === "mate-away"
      ? clashMateWords(turn, mateName)
      : turn === "people" && change.next?.move === "review"
        ? reviewer.owner === undefined
          ? // Asking its Mate again is the step's own press.
            change.work?.ask?.kind === "fix"
            ? ""
            : "Review it."
          : `${reviewer.owner} reviews it.`
        : "";
  // A Draft that clashes: the moment says it is ready, never why it cannot land.
  const draftClash =
    clashes === undefined || cell === "C8"
      ? []
      : [[clashWords, clashTurnLine].filter(Boolean).join(" ")];
  const notChecked =
    draftSide?.kind === "ready" && draftSide.note === "could not build"
      ? previewFailureReason(change.previewBuild, mateName)
      : undefined;
  const sheet = (
    words: Omit<ReviewSheetWords, "title"> & { readonly title?: string },
    offeredBases = basePresses,
  ) => ({
    ...words,
    title: words.title ?? title,
    cell,
    speaks: standingSpeaks(
      cell,
      status.build?.kind === "waiting" && status.build.reason.kind !== "queued",
    ),
    ...(notice === undefined
      ? {}
      : {
          body: [words.body, `${notice}.`].filter(Boolean).join(" "),
          whySaid: true as const,
        }),
    notes: [
      ...missedNotes,
      ...draftClash,
      ...(notChecked === undefined ? [] : [`${capitalized(notChecked).replace(/\.$/u, "")}.`]),
      ...(words.notes ?? []),
      ...pullRequestTextNotes(change),
    ],
    kindLabel: work === "draft" ? ("Draft" as const) : ("Change" as const),
    basePresses: offeredBases,
    writes,
    reconnect: freeing?.move === "reconnect" && freeing.mine ? repo : undefined,
    firstAccept,
  });
  const acceptedAt =
    change.acceptedVersion === undefined
      ? undefined
      : acceptTime({ acceptedVersion: change.acceptedVersion, previewBuild: change.previewBuild });
  const acceptedTime = acceptedAt === undefined ? undefined : clock(acceptedAt);
  const build = change.previewBuild;
  const note = look.row?.noteKey;
  const rule = note === "accepted-by-rule" ? ACCEPTANCE_MODE_WORDS["accepted-by-rule"] : undefined;
  const previewing = (body: string, running: boolean) =>
    sheet({
      body,
      tone: "busy",
      whySaid: true,
      previewProgress: reviewPreviewProgress(parts, running, build?.at),
    });
  const failure = failedParts(parts);
  const failureLine = failure !== "" ? `${failure} ` : "";
  const next = changeNextWords(change, reader);
  const { undescribed, describer } = readerWords;
  // After what holds it at GitHub, where HQ merges it by itself.
  const mergesOnce = (github: "has" | "allows") =>
    change.automaticMerge === true ? ` It merges by itself once GitHub ${github} it.` : "";
  const builtOnDropped = `Built on ${base}, which was dropped. This ${work} still contains the base's work.`;
  const rebuildProgress = () => {
    const state = status.build;
    if (
      (changeSide?.kind === "rebuilding" || build?.origin === "rebuild") &&
      (state?.kind === "building" || state?.kind === "waiting")
    ) {
      const { detail } = buildWords({
        place: "preview",
        origin: "rebuild",
        title: look.title,
        state,
      });
      return previewing(state.kind === "waiting" ? detail : "", state.kind === "building");
    }
    return undefined;
  };
  if (cell === "C13") {
    return sheet({
      body: freeing !== undefined && !freeing.mine ? WAIT_FOR_GITHUB[freeing.move] : "",
      whySaid: true,
    });
  }
  if (revising && look.draft) return sheet({ body: step.explain ?? "", whySaid: true });
  if (
    (draftSide?.kind === "ready" || draftSide?.kind === "working") &&
    changeSide?.kind === "newer-work"
  ) {
    return sheet({
      body: `${newerWork}. The change still has ${acceptedVersion}${acceptedTime === undefined ? "" : ` from ${acceptedTime}`}. ${draftSide.kind === "ready" ? `${accept} offers this version instead.` : undescribed}`,
      ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
    });
  }
  if (step.state === "merged" || step.state === "live") {
    // Its moment says when it merged; the sheet says why putting it live stopped.
    if (cell === "M20") return sheet({ body: step.explain ?? "" });
    if (changeSide?.kind !== "merged") return sheet({ body: "", tone: "done" });
    if (changeSide.reason === "as part of") {
      const carrier =
        change.landedWith === undefined
          ? "another change"
          : changeReference(change.landedWith, titleOf);
      return sheet({ body: `Merged as part of ${carrier}.`, tone: "done" });
    }
    const at = agoWords(change.mergedAt, now, { style: "sentence" });
    const stage = changeStageDeployment(change, placement);
    const merger = changeMerger(change, reader);
    const by = merger === undefined ? "" : ` by ${merger}`;
    const merged =
      note === "merged-by-rule"
        ? "Merged automatically."
        : changeSide.reason === "on GitHub"
          ? `Merged on GitHub${by}.`
          : at === undefined
            ? `Merged${by}.`
            : `Merged${by} ${at}.`;
    return sheet({
      body: merged,
      ...(stage === undefined
        ? {}
        : {
            stage: {
              kind: stage.kind,
              line:
                stage.kind === "failed"
                  ? stageDidNotTakeWords(stage.reason)
                  : stage.kind === "not-known"
                    ? deployFollowText(stage.job)!
                    : buildWords({ place: "stage", title: look.title, state: stage }).line,
            },
          }),
      tone: "done",
    });
  }
  switch (cell) {
    case "D1":
      return sheet({ body: undescribed, ...(describer === undefined ? {} : { whySaid: true }) });
    case "D3":
    case "D4":
    case "D9":
    case "D12": {
      const ready = draftSide?.kind === "ready" ? draftSide.note : undefined;
      if (draftSide?.kind !== "ready") return sheet({ body: step.explain ?? "" });
      // The moment says it is ready to accept again; what a stop leaves running is a note beside it.
      if (ready === "stopped") return sheet({ body: "", notes: [PREVIEW_BUILD_MAY_FINISH] });
      if (ready === "first version") return sheet({ body: "Its first version." });
      if (ready === "needs a Mate update")
        return sheet({
          body: `${mateName} needs an update before it can put this on the Preview: update ${mateName}, then accept it.`,
          whySaid: true,
        });
      return sheet({
        body: "",
        ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
      });
    }
    case "D10":
      return sheet({
        body: `${newerWorkTitle(change.next, reader)}. You see the version accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}.${next === undefined ? "" : ` ${next}.`}`,
        ...(next === undefined ? {} : { whySaid: true }),
      });
    case "C1":
    case "C2": {
      if (draftSide?.kind !== "accepting") return rebuildProgress() ?? sheet({ body: "" });
      const state = status.build;
      const words =
        state === undefined || state.kind === "live"
          ? undefined
          : buildWords({ place: "preview", origin: "accept", title: look.title, state });
      return previewing(
        [words?.title ?? `Putting "${look.title}" on the Preview`, words?.detail]
          .filter(Boolean)
          .join(" · "),
        state?.kind === "building",
      );
    }
    case "D6": {
      // HQ keeps the Accept of a version whose check failed for its fix (its Work stands it In
      // review, checked): the steps show it accepted, so the body never says it was not.
      const kept = step.state === "checked";
      return sheet({
        body: `${failureLine}${kept ? "The Accept holds for its fix: no new Accept needed." : "This version wasn’t accepted."}${acceptedAt === undefined ? "" : ` The change still has ${acceptedVersion}.`}`,
        tone: "failed",
      });
    }
    case "D7": {
      const explanation = "It did not pass on the Preview again.";
      const offersAccept = look.row?.presses.includes("accept")
        ? " You can still accept it yourself."
        : "";
      return sheet({ body: `${explanation}${offersAccept}`, tone: "failed" });
    }
    case "D8":
      switch (draftSide?.kind === "blocked" ? draftSide.reason : undefined) {
        case "base not accepted":
          return sheet(
            { body: `Built on ${base}, which is not accepted yet. Accept ${base} first.` },
            canViewBase && baseNumber !== undefined && baseTitle !== undefined
              ? [{ press: { kind: "view-base", number: baseNumber }, label: `Review ${base}` }]
              : [],
          );
        case "base dropped":
          return sheet({ body: builtOnDropped });
        case "holds other work": {
          const numbers = blockingHolds(change.holds);
          const held = numbers.map((number) => {
            const title = titleOf(number);
            return title === undefined ? `#${number}` : `#${number} "${title}"`;
          });
          // HQ combines only this Mate's own open changes: another's held work can only come out.
          const others = numbers.filter((number) => {
            const related = relatedChange?.(number);
            return (
              related?.mateProjectId === undefined || related.mateProjectId !== change.mateProjectId
            );
          });
          const owners = others.flatMap((number) => {
            const author = relatedChange?.(number)?.authorUserId;
            const owner = author == null ? undefined : nameOf(author);
            return owner === undefined ? [] : [owner];
          });
          const notOwn =
            owners.length > 0
              ? `It can't be combined with ${listWords(owners)}'s Draft. `
              : "It can't be combined with another Mate's Draft. ";
          return sheet(
            {
              title: `Contains ${held.length > 0 ? listWords(held) : "other work"}, not started from it`,
              body:
                others.length === 0
                  ? `${mateName} can keep it as one Draft or rebuild it without that work.`
                  : `${notOwn}${mateName} can rebuild it without that work.`,
            },
            others.length === 0
              ? basePresses
              : basePresses.filter(({ press }) => press.kind !== "keep-held-work"),
          );
        }
        default:
          return sheet({
            body: `${failureLine}This version wasn’t accepted.`,
            tone: "failed",
          });
      }
    case "C6c":
      if (changeSide?.kind === "base-dropped") return sheet({ body: builtOnDropped });
      if (changeSide?.kind === "merge-waits")
        return sheet({ body: `It merges when ready, after ${base} merges.` });
      return sheet({
        body: `"${look.title}" is built on ${base}. It can merge once ${base} is merged.`,
      });
    case "C6d":
      return sheet({ body: step.explain ?? "" });
    case "C7": {
      const reason = changeSide?.kind === "sending" ? changeSide.reason : undefined;
      // GitHub does not hold the accepted head: the step's own words (GitHub's, quoted).
      if (publicationRefusalOf(change.repos) !== undefined)
        return sheet({ body: `${step.explain ?? ""}${mergesOnce("has")}` });
      return sheet({
        body: `${
          reason === "diverged"
            ? (step.explain ?? "")
            : mirrorPaused
              ? "The GitHub connection is paused: the two main branches each have commits the other doesn't. Pushing resumes after a change that holds both histories merges in Mate."
              : reason === "behind"
                ? change.repos.some(({ pullRequest }) => pullRequest !== undefined)
                  ? "The PR on GitHub still has the earlier version."
                  : "GitHub has an earlier version."
                : "Mate is putting it on GitHub."
        }${mergesOnce("has")}`,
      });
    }
    case "C3":
    case "C4":
    case "C4b":
    case "C5": {
      const replaced = previewReplacementNote(change, look.version?.number);
      const previewNote = status.place === "preview" ? undefined : status.previewNote;
      // The title is the cell's word, so where the version stands against the Preview is a note;
      // a replacement's note already says it is no longer there.
      const previewNotes =
        replaced !== undefined
          ? [replaced]
          : previewNote === undefined
            ? []
            : [`This version is ${previewNote}.`];
      const at = agoWords(acceptedAt, now, { style: "sentence" });
      const accepted =
        acceptor === undefined
          ? ""
          : `${acceptor} accepted this version${at === undefined ? "" : ` ${at}`}.`;
      if (!look.row?.presses.includes("merge")) {
        const asked = askedWords(change, { viewerId, nameOf, now });
        // Its press asks somebody, or it says who was asked: either says that it waits.
        const who =
          change.next?.move === "merge" &&
          next !== undefined &&
          asked.length === 0 &&
          look.row?.presses.includes("ask") !== true
            ? `${next}.`
            : "";
        return sheet({
          body: [accepted, who, ...asked].filter(Boolean).join(" "),
          notes: previewNotes,
          ...(accepted === "" && who === "" ? {} : { whySaid: true }),
          ...(rule === undefined ? {} : { statusDetail: rule }),
        });
      }
      const tested =
        change.previewBuild?.state === "passed" &&
        parts.some(({ result }) => result?.outcome === "ok")
          ? `It passed on ${mateName}'s Preview.`
          : "";
      const body = [accepted, tested].filter(Boolean).join(" ");
      const pullChecks = githubChecksOf(change);
      // HQ notes the checks state on a mergeable change only for checks GitHub does not require: a
      // merge it waits for stands as merge-waits instead (HQ b71), so the note says the check alone.
      const checks =
        pullChecks === "pending"
          ? ["An optional GitHub check is still running."]
          : pullChecks === "failing"
            ? ["An optional GitHub check failed."]
            : [];
      return sheet({
        body,
        ...(rule === undefined ? {} : { statusDetail: rule }),
        ...(body.length === 0 ? {} : { whySaid: true }),
        notes: [
          ...previewNotes,
          ...mergeableNotes.flatMap((noted) => {
            switch (noted) {
              case "checks state":
                return checks;
              // The version's acceptance is already accounted for.
              default:
                return [];
            }
          }),
        ],
      });
    }
    case "C6":
    case "C6b":
      // A review that asked for changes, or a named required check, says what GitHub waits on.
      if (
        requestedChangesOf(changeSide) !== undefined ||
        requiredChecksOf(changeSide) !== undefined
      )
        return sheet({
          body: `${step.explain ?? ""}${mergesOnce("allows")}`,
          ...(step.tone === "failed" ? { tone: "failed" as const } : {}),
          ...(changeSide?.kind === "merge-waits" ? { statusDetail: changeStatusWord(status) } : {}),
        });
      return changeSide?.kind === "merge-waits"
        ? sheet({
            body: "It merges by itself once GitHub allows it.",
            statusDetail: changeStatusWord(status),
          })
        : sheet({ body: "It can merge once GitHub allows it." });
    case "C9":
      return sheet({
        body:
          changeSide?.kind === "not-merged"
            ? (notMergedReasonWords(changeSide.reason, change.mergeRefusal, titleOf) ?? "")
            : "",
        tone: "failed",
      });
    case "C8": {
      // Several repositories: where it clashes, since the count is of the one the review reads.
      const files =
        clashIn !== undefined
          ? clashWords
          : conflictCount === 0
            ? ""
            : oneOrMany(
                conflictCount,
                "1 file conflicts with the merged code.",
                `${conflictCount} files conflict with the merged code.`,
              );
      return sheet({
        body: [files, clashTurnLine].filter(Boolean).join(" "),
        tone: "attention",
      });
    }
    case "C10-not-yet": {
      const { detail } = previewNotYetWords(mateName, accept, work);
      return sheet({ body: detail, tone: look.row?.tone === "asks" ? "asks" : "quiet" });
    }
    case "C10":
      return sheet({
        body: `${failureLine}It did not pass on today’s merged code and cannot merge until a version passes.`,
        tone: "failed",
      });
    case "C10-unavailable":
      return sheet({ body: step.explain ?? "", tone: "failed" });
    case "C10-main-moved":
      return sheet({
        body: step.explain ?? "",
        tone: look.row?.tone === "asks" ? "asks" : "quiet",
      });
    case "C11":
      return sheet({ body: "", tone: "busy" });
    case "C12":
      return sheet({
        body: `${changeSide?.kind === "dropped" && changeSide.reason === "on GitHub" ? "Closed on GitHub. " : ""}${change.closedByMate ? `${mateName} dropped it and keeps its code.` : `${mateName} keeps its code.`}`,
        tone: "done",
      });
    default:
      return rebuildProgress() ?? sheet({ body: "" });
  }
}

/** Who asked whom to merge it and when, each asker's asks one sentence. */
function askedWords(
  change: Pick<HqChange, "mergeAsks">,
  {
    viewerId,
    nameOf,
    now,
  }: {
    readonly viewerId: string | undefined;
    readonly nameOf: (userId: string) => string | undefined;
    readonly now: Parameters<typeof agoWords>[1];
  },
): ReadonlyArray<string> {
  const asks = (change.mergeAsks ?? []).filter(({ declinedAt }) => declinedAt === undefined);
  return [...new Set(asks.map(({ by }) => by))].map((by) => {
    const theirs = asks.filter((ask) => ask.by === by);
    const at = agoWords(theirs[0]?.at, now, { style: "sentence" });
    const asker = by === viewerId ? "You" : (nameOf(by) ?? "Someone");
    const asked = listWords(
      theirs.map(({ userId }) => (userId === viewerId ? "you" : (nameOf(userId) ?? "someone"))),
    );
    return `${asker} asked ${asked}${at === undefined ? "" : ` ${at}`}.`;
  });
}

/**
 * The cells the work's moment says whole: a Draft being made or ready, its check running, ready to
 * merge, merging (Merge running in place), GitHub's lost connection (its hold says it), and every
 * merged and live cell, a setup change's merge among them.
 */
const MOMENT_SAYS: ReadonlySet<WorkCellId> = new Set<WorkCellId>([
  "D1",
  "D3",
  "D4",
  "D9",
  "D12",
  "C1",
  "C2",
  "C3",
  "C4",
  "C4b",
  "C5",
  "C11",
  "C13",
  "S5",
  "M1",
  "M1g",
  "M2",
  "M6",
  "M7",
  "M10",
  "M14b",
  "M15",
  "M16",
  "M19",
  "L1",
  "L2",
  "L3",
  "L4",
]);

/**
 * Whether a change's sheet says its standing in its own words under the work's moment: every cell
 * the moment does not say whole (a conflict, a refusal, a wait, a stop), and a check that waits on
 * something (an offline Mate, a retry: the moment says it checks, not why it waits), so Now never
 * hides why the work stands still. A check merely queued for its build has no why: the moment says
 * it whole.
 */
function standingSpeaks(cell: WorkCellId, checkWaits: boolean): boolean {
  if ((cell === "C1" || cell === "C2") && checkWaits) return true;
  return !MOMENT_SAYS.has(cell);
}
