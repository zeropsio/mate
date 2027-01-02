/**
 * What a change's sheet says of its standing, in its own sentences: the title and body under Now,
 * HQ's notes, the check's progress, GitHub's aggregate and the Mate's repair of a change GitHub holds
 * back. The work door's `changeSheet` answer composes them with the change's steps.
 *
 * @module zerops/work/changeSheetWords
 */
import {
  wordsOfChange,
  changeListTone,
  checksAgain,
  pastLabel,
  type ChangeWords,
} from "../changeWords.ts";
import { CHANGE_CARD_WORDS } from "./changeCard.ts";
import { changeCheck } from "./checkWords.ts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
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
  changeStageDeployment,
  previewReplacementNote,
  type ChangePlacement,
} from "../changeStatus.ts";
import type { ChangeReviewLook } from "../draftLook.ts";
import { repoListWords } from "../mergeRefusal.ts";
import { isDesignChange } from "../projectFlow.ts";
import type { StandingReader } from "../standingReader.ts";
import { requestedChangesPrompt, requiredChecksOf } from "../githubWait.ts";
import type { PreviewBuildPart } from "../partLook.ts";
import { ACCEPTANCE_MODE_WORDS, type ChangeBasePress, changeGithubFree } from "../standingTable.ts";
import { changeButtons } from "./changeReviewOffers.ts";
import type { DraftWork } from "./turnSubject.ts";
import {
  changeOutcome,
  namedWorkRow,
  repoMergeRoute,
  heldRepositoryOf,
  standingLabel,
  workStep,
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
  const { said } = change;
  if (said?.now.word === "older-version") return;
  if (
    said?.facts.checks?.length &&
    [
      "github-checks",
      "github-checks-people",
      "github-checks-mate",
      "github-optional-mate",
    ].includes(said.now.word)
  ) {
    const names = repoListWords(said.facts.checks);
    return said.now.word === "github-checks"
      ? ({ required: true, words: `Waiting for ${names}`, tone: "busy" } as const)
      : ({
          required: said.now.word !== "github-optional-mate",
          words: `Failed: ${names}`,
          tone: "failed",
        } as const);
  }
  const required = said
    ? said.now.word === "github-checks"
    : (side?.kind === "github-wait" || side?.kind === "merge-waits") && side.reason === "checks";
  // HQ names the required checks not passed: an optional check's failure fails nothing here.
  const named = said ? undefined : requiredChecksOf(side);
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
  change: Pick<HqChange, "repos" | "number" | "branch" | "standing" | "said">,
  pausedRepo: string | undefined,
) {
  if (!change.said) return;
  const side = change.standing?.change;
  const requested = requestedChangesPrompt(change, side);
  if (requested !== undefined) return { ...requested, branch: change.branch };
  switch (change.said.now.word) {
    case "github-ahead-people":
    case "github-ahead-mate": {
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
    case "sending":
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
  readonly accept?: boolean;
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
function failedParts(parts: ReadonlyArray<PreviewBuildPart>, told = ""): string {
  const failed = parts.filter(
    ({ result }) => result?.outcome === "failed" || result?.outcome === "unavailable",
  );
  const [first, another] = failed;
  // The title names the one that failed and why: nothing is left to add.
  if (first && !another && told && told.includes(first.result?.reason?.replace(/\.$/u, "") ?? told))
    return "";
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

function heldWork(
  change: HqChange,
  mateName: string,
  nameOf: (id: string) => string | undefined,
  relatedChange: ((number: number) => RelatedChange | undefined) | undefined,
) {
  const numbers = blockingHolds(change.holds);
  const held = numbers.map((number) => {
    const title = relatedChange?.(number)?.title;
    return title === undefined ? `#${number}` : `#${number} "${title}"`;
  });
  const others = numbers.filter(
    (number) => relatedChange?.(number)?.mateProjectId !== change.mateProjectId,
  );
  const owners = others.flatMap((number) => {
    const author = relatedChange?.(number)?.authorUserId;
    return author == null ? [] : (nameOf(author) ?? []);
  });
  const other = owners.length ? `${listWords(owners)}'s` : "another Mate's";
  return {
    title: `Contains ${held.length ? listWords(held) : "other work"}, not started from it`,
    body:
      others.length === 0
        ? `${mateName} can keep it as one Draft or rebuild it without that work.`
        : `It can't be combined with ${other} Draft. ${mateName} can rebuild it without that work.`,
  };
}

function reviewRepairs(
  change: HqChange,
  mayAsk: boolean,
  related: (number: number) => RelatedChange | undefined,
): readonly ChangeBasePress[] {
  const { said, base, holds, mergeRefusal } = change;
  if (!said || change.mergedAt !== null || change.closedAt !== null) return [];
  if (said.now.word === "older-version") return [];
  const { now, facts } = said;
  const number = facts.related;
  if (now.word === "not-merged" && mayAsk && mergeRefusal?.reason === facts.reason) {
    const numbers = mergeRefusal?.changes ?? [];
    if (!numbers.length) return [];
    return (mergeRefusal?.offers ?? []).flatMap<ChangeBasePress>((offer) => {
      if (offer === "keep_work") return [{ kind: "keep-work", numbers }];
      if (offer === "remove_work") return [{ kind: "remove-work", numbers }];
      return [];
    });
  }
  if (now.word === "holds-other-work" && facts.reason === "holds_other_work" && mayAsk) {
    const numbers = blockingHolds(holds);
    if (!numbers.length) return [];
    const own = numbers.every((n) => related(n)?.mateProjectId === change.mateProjectId);
    return [
      ...(own ? [{ kind: "keep-held-work" as const, numbers }] : []),
      { kind: "take-out-held-work", numbers },
    ];
  }
  if (now.word === "base-dropped" && facts.reason === "base_dropped")
    return mayAsk && number !== undefined && base?.number === number
      ? [
          { kind: "keep-base-work", number },
          { kind: "take-out-base-work", number },
        ]
      : [];
  const presses: ChangeBasePress[] = [];
  if (
    number !== undefined &&
    related(number) &&
    (now.word === "base-not-accepted" ||
      now.word === "waits-base" ||
      now.word === "waits-base-merges")
  )
    presses.push({ kind: "view-base", number });
  if (mayAsk && base?.behind && now.word !== "base-not-accepted")
    presses.push({ kind: "bring-base-in", number: base.number });
  return presses;
}

/** Shape the sheet from HQ's standing and visible related changes. */
export function changeSheetVerdict(
  change: HqChange,
  look: ChangeReviewLook,
  {
    atWork,
    crewActive,
    canViewBase,
    conflictCount,
    delivery,
    mate,
    mateName,
    mainBuilding,

    nameOf,
    now,
    clock,
    parts,
    relatedChange,
    viewerId,
    watching,
  }: {
    readonly atWork?: DraftWork | null | undefined;
    readonly crewActive?: boolean;
    readonly canViewBase: boolean;
    readonly conflictCount: number;
    readonly delivery?: ChangeReviewDelivery | undefined;
    /** Its Mate, where it is stopped (`StandingReader.mate`). */
    readonly mate?: StandingReader["mate"];
    readonly mateName: string;
    readonly mainBuilding?: boolean | undefined;

    readonly nameOf: (userId: string) => string | undefined;
    readonly now: number;
    /** The reader's clock, as the sheet's steps say a time (`useSheetClock`). */
    readonly clock: (iso: string) => string;
    readonly parts: ReadonlyArray<PreviewBuildPart>;
    readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
    readonly viewerId?: string | undefined;
    readonly watching?: boolean | undefined;
  },
) {
  const { selectedVersion } = look;
  const freeing = changeGithubFree(change);
  const repo = heldRepositoryOf(change);
  const route = repoMergeRoute(change, repo);
  const ladder = delivery?.ladder;
  const context = {
    atWork,
    crewActive: crewActive === true,
    ladder,
    mate: mateName,
    reader: viewerId ?? "",
    person: nameOf,
    time: clock,
    now,
  };
  const offered = changeButtons(change, look, context);
  const { firstAccept } = offered;
  const related = (number: number) => (canViewBase ? relatedChange?.(number) : undefined);
  const mayAsk = look.mayAskMate && !watching && selectedVersion === undefined && !crewActive;
  const repairs = reviewRepairs(change, mayAsk, related);
  const selected = changeCheck(change, {
    mate: mateName,
    person: nameOf,
    time: clock,
    ...(mainBuilding && { mainPreviewBuilding: true }),
    ...(mate?.stopped && { host: { stopped: true, canStart: true } }),
  });
  const check =
    selectedVersion === undefined || selected?.version === selectedVersion ? selected : undefined;
  const reading = wordsOfChange(change, {
    ...context,
    design: isDesignChange(change),
    ...(selectedVersion !== undefined && { selectedVersion }),
    when: (at) => agoWords(at, now, { style: "sentence" }) ?? "",
    related,
    check,
    canKeep: repairs.some(({ kind }) => kind === "keep-held-work"),
    canRemove: repairs.some(({ kind }) => kind === "take-out-held-work"),
    canCheckRepository: !watching && route?.publicationRefusal === "github_refused",
    ...(freeing?.mine && { repositoryAct: freeing.move }),
    ...(change.mergeCandidates && { candidates: change.mergeCandidates }),
    mergeRefusal: change.mergeRefusal,
    continuingMerge: change.automaticMerge === true,
  });
  const again = reading && checksAgain(reading, check);
  const called = <T extends { readonly press: string }>(press: T): T => {
    const words = press.press === "accept" ? "accept" : press.press === "accept-merge" && "merge";
    return again && words
      ? {
          ...press,
          label: CHANGE_CARD_WORDS.again[words].label,
          sentence: CHANGE_CARD_WORDS.again[words].does,
        }
      : press;
  };
  const buttons = offered.buttons.map(called);
  const writes = offered.writes.map(called);
  const placement = { ladder, environments: delivery?.environments };
  const stage = change.mergedAt === null ? undefined : changeStageDeployment(change, placement);
  const landed =
    changeOutcome(change) === "merged" ||
    change.work?.state === "merged" ||
    change.work?.state === "live";
  const receipt = landed
    ? workStep(namedWorkRow(change), { mateName, person: nameOf, userId: viewerId })
    : undefined;
  if (reading) {
    const { now: display, facts, beside, besideFacts } = reading;
    const notes: string[] = [];
    if (beside) notes.push(beside.line);
    if (check?.active === false) {
      const failures = failedParts(
        parts,
        check.cause && display.label === check.cause ? check.cause : undefined,
      );
      if (failures) notes.push(failures);
    }
    if (display.word === "ready-stopped") notes.push(PREVIEW_BUILD_MAY_FINISH);
    const evidence = (facts: ChangeWords["facts"], { word, line }: ChangeWords["now"]) => {
      if (facts.review !== undefined && word !== "github-changes")
        notes.push("Changes requested on GitHub.");
      if (facts.review?.trim()) notes.push(`“${facts.review}”`);
      // One repository is the whole change: naming it says nothing.
      const repos =
        change.repos.length > 1 ? facts.repos?.filter((repo) => !line.includes(repo)) : undefined;
      if (repos?.length) {
        const checks = facts.checks ?? [];
        const named = checks.map((name) => `“${name}”`);
        const where = repoListWords(repos);
        notes.push(
          checks.length > 0
            ? `${listWords(named)} ${oneOrMany(checks.length, "checks", "check")} ${where}.`
            : `In ${where}.`,
        );
      }
      if (word === "github-refused") {
        const refused = route?.githubSaid?.trim();
        if (refused && route?.publicationRefusal === "github_refused") notes.push(`“${refused}”`);
      }
    };
    evidence(facts, display);
    if (display.aside) notes.push(display.aside);
    const checks = facts.checks?.filter(
      (name) => ![display.label, display.line, ...notes].some((said) => said.includes(name)),
    );
    if (checks?.length) notes.push(`On GitHub: ${listWords(checks)}.`);
    if (beside && besideFacts) evidence(besideFacts, beside);
    if (
      check &&
      check.says.word !== "passed" &&
      !/(?:^|-)failed-(?:mate|people)$/u.test(display.word) &&
      !`${display.label}. ${display.line}`.includes(check.says.line) &&
      !beside?.line.includes(check.says.line)
    )
      notes.push(check.says.line);
    if (conflictCount > 0 && display.word.startsWith("clash-"))
      notes.push(
        oneOrMany(
          conflictCount,
          "1 file conflicts with the merged code.",
          `${conflictCount} files conflict with the merged code.`,
        ),
      );
    const replacement = previewReplacementNote(change, look.version?.number);
    if (replacement) notes.push(replacement);
    const titleOf = (n: number) => related(n)?.title;
    const words: ReviewSheetWords = {
      ...(check?.active &&
        check.says.moving &&
        parts.some((part) => part.steps.length) && {
          previewProgress: reviewPreviewProgress(parts, true, check.says.since ?? undefined),
        }),
      title: display.label,
      body:
        receipt?.cell === "M20" ? (receipt.explain ?? "") : pastLabel(display.label, display.line),
      ...(display.word === "holds-other-work" &&
        facts.reason === "holds_other_work" &&
        repairs.some(({ kind }) => kind === "take-out-held-work") &&
        heldWork(change, mateName, nameOf, related)),
      tone: changeListTone(display),
      ...(change.acceptedVersion?.byRule && {
        statusDetail: ACCEPTANCE_MODE_WORDS["accepted-by-rule"],
      }),
      ...(stage && { stage: stageWords(stage, look.title) }),
    };
    return {
      ...words,
      reading,
      speaks:
        receipt?.cell !== "setup-merged" &&
        display.word !== "queued" &&
        display.word !== "queued_main",
      firstAccept,
      writes,
      buttons,
      kindLabel: facts.side === "draft" ? ("Draft" as const) : ("Change" as const),
      notes: [...new Set([...notes, ...pullRequestTextNotes(change)])],
      basePresses: repairs.map((press) => ({
        press,
        label:
          press.kind === "view-base"
            ? `Review ${changeReference(press.number, titleOf)}`
            : baseRepairWords(
                press.kind,
                mateName,
                `"${look.title}"`,
                repairRelated(press, titleOf),
              ).label,
      })),
      reconnect:
        display.word === "github-off" && freeing?.mine && freeing.move === "reconnect"
          ? facts.repos?.[0]
          : undefined,
    };
  }
  const words: ReviewSheetWords = {
    title: standingLabel(change.standing),
    body: "",
    ...(stage && { stage: stageWords(stage, look.title) }),
  };
  return {
    ...words,
    reading,
    speaks: true,
    firstAccept,
    writes,
    buttons,
    kindLabel: look.draft ? ("Draft" as const) : ("Change" as const),
    notes: pullRequestTextNotes(change),
    basePresses: [],
    reconnect: undefined,
  };
}

function stageWords(stage: ChangeStageState, title: string) {
  return {
    kind: stage.kind,
    line:
      stage.kind === "failed"
        ? stageDidNotTakeWords(stage.reason)
        : stage.kind === "not-known"
          ? deployFollowText(stage.job)!
          : buildWords({ place: "stage", title, state: stage }).line,
  };
}
