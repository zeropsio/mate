/**
 * The Mate and change detail share words from HQ's change standing.
 *
 * @module mateNextStep
 */

import { oneOrMany } from "@t3tools/shared/listWords";
import { acceptedTime } from "./acceptedTime.ts";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { OrchestrationThreadShell } from "@t3tools/contracts";
import {
  CLASHES_WITH_MAIN,
  isActiveChange,
  type HqChange,
  type HqChangeNext,
  type HqChangeNotice,
} from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { blockingHolds, changeReference } from "./baseNote.ts";
import { buildFailureWords } from "./buildWords.ts";
import { workPhaseLine } from "./phaseWords.ts";
import { missedMergeOf, requestedChangesOf, requiredChecksOf } from "./githubWait.ts";
import { repoListWords } from "./mergeRefusal.ts";
import {
  changePastActor,
  changeStatusWord,
  changeWorkStatus,
  previewBuildTitle,
  unnamedStandingReader,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
import { pullRequestChecks, type FlowPullRequest, type MateFlowChange } from "./projectFlow.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { publicationRefusalOf } from "./work/workStep.ts";
import { changeWorkPeople, workNamed, type ChangeWorkPeople } from "./work/workCard.ts";
import { changePressWords, type AskToMergeWords } from "./applicationLadder.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import {
  ACCEPTANCE_MODE_WORDS,
  acceptanceMode,
  changeNumberLabel,
  changeGithubFree,
  MERGED_AUTOMATICALLY,
  notMergedReasonWords,
  readerMove,
  standingFacts,
  WAIT_FOR_GITHUB,
  type StandingFacts,
} from "./standingTable.ts";
import {
  changeWorkStep,
  clashTurn,
  type WorkChangeEvidence,
  type WorkStep,
} from "./work/workStep.ts";
import type { WorkRungTone } from "./work/workLadder.ts";

type GitHubLink = Pick<HqPullRequest, "number" | "url">;
type StandingDetail = string | { readonly github: GitHubLink; readonly after?: string };

type RowButton = "Review" | "View";

interface StandingSheetWords {
  readonly title: string;
  readonly detail: StandingDetail;
  /** The standing's same-line status when a larger surface gives it its own slot. */
  readonly statusDetail?: string;
  readonly listDetail?: string;
  readonly button?: RowButton | "Not now" | AskToMergeWords["label"] | null;
  readonly askToMerge?: AskToMergeWords;
  readonly namedAsk?: string;
}

type ChangeStandingFacts = Pick<MateFlowChange, "number" | "title"> & {
  /** Each repository the change touches, with its pull request and landing there. */
  readonly repos?: WorkChangeEvidence["repos"];
  readonly acceptedVersion?: WorkChangeEvidence["acceptedVersion"];
} & {
  readonly liveTag?: string | undefined;
} & {
  readonly [
    Field in
      | "standing"
      | "may"
      | "asks"
      | "next"
      | "authorUserId"
      | "previewBuild"
      | "revision"
      | "conflictPaths"
      | "asked"
      | "mergeCandidates"
      | "checksGivenUp"
      | "state"
      | "base"
      | "holds"
      | "task"
      | "mergeRefusal"
  ]?: MateFlowChange[Field] | undefined;
} & {
  /** HQ's Work verdict, carried by the change's detail record only. */
  readonly work?: HqChange["work"] | undefined;
};

export interface ChangeStandingLine extends StandingFacts {
  readonly number: number;
  readonly numberLabel: string;
  readonly title: string;
  readonly status: ChangeStatus;
  readonly step: WorkStep;
  /** Its ink on a compact row and its rung on a ladder row, as its card stands its step (`stepInks`). */
  readonly ink: ServiceStatusToneId;
  readonly rung: WorkRungTone;
  /** Named review instructions and the button's pinned-change context. */
  readonly review: StandingSheetWords | undefined;
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  /** Where it stands alone, without how it came to be: a row that is the task itself says this. */
  readonly state?: string | undefined;
  readonly namedAsk?: string | undefined;
  readonly detail?: string | undefined;
  readonly button?: RowButton | undefined;
  readonly askToMerge?: StandingSheetWords["askToMerge"];
  readonly move?: string | undefined;
  /** Who it names, from HQ's facts and the reader's presses (`changeWorkPeople`): its Board row's lead and its chat card's people. */
  readonly people: ChangeWorkPeople;
}

type NextReader = Pick<StandingReader, "mateName" | "userId" | "person">;

export function newerWorkTitle(next: HqChangeNext | null | undefined, reader: NextReader) {
  const actor = workNamed(next, reader);
  return actor === undefined
    ? "There is newer work"
    : `${capital(actor.name)} ${actor.plural ? "have" : "has"} newer work`;
}

const canRebuild = `can ${changePressWords("rebuild").label.toLowerCase()}`;

const moveWords: Partial<Record<HqChangeNext["move"], readonly [string, string]>> = {
  accept: ["accepts next", "accept next"],
  review: ["reviews next", "review next"],
  "try-again": ["can let it try again", "can let it try again"],
  rebuild: [canRebuild, canRebuild],
  merge: ["can merge it", "can merge it"],
  describe: ["describes it next", "describe it next"],
  "merge-main": ["brings the merged code into it", "bring the merged code into it"],
  "build-preview": ["builds it on the Preview", "build it on the Preview"],
};

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Whom a line names as able to merge: the people HQ names next to merge, else everyone HQ says
 * can merge (`mergeCandidates`, the author's ask list), else any merger.
 */
function mergeRecipient(change: ChangeStandingFacts, reader: StandingReader): string {
  const next = change.next?.move === "merge" ? change.next : undefined;
  const who = Array.isArray(next?.who) ? next.who : (change.mergeCandidates ?? next?.who);
  return workNamed({ move: "merge", who: who ?? null }, reader)?.name ?? "a merger";
}

/** Name the next move where HQ gives a reader or a Mate. */
export function changeNextWords(
  change: Pick<ChangeStandingFacts, "asks" | "next">,
  reader: NextReader,
  alreadyNamed?: string,
): string | undefined {
  const { next } = change;
  if (next == null) return undefined;
  const freeing = changeGithubFree(change);
  if (freeing !== undefined) return freeing.mine ? undefined : WAIT_FOR_GITHUB[freeing.move];
  if (next.who === "mergers" && next.move === "merge") return "Waits for a merger";
  const actor = workNamed(next, reader);
  const move = moveWords[next.move];
  if (actor === undefined || move === undefined) return undefined;
  const name = capital(actor.name);
  const words = move[actor.plural ? 1 : 0];
  return name === alreadyNamed ? capital(words) : `${name} ${words}`;
}

/** Draft wording and attribution of past actions shared by the sheet and compact rows. */
export function changeStandingWords(
  change: Pick<ChangeStandingFacts, "authorUserId" | "next" | "acceptedVersion">,
  row: StandingFacts | undefined,
  reader: NextReader,
) {
  const authorId = change.authorUserId;
  const author = authorId == null ? undefined : reader.person(authorId);
  const isAuthor = authorId != null && authorId === reader.userId;
  const authorSubject = isAuthor ? "You" : (author ?? "The author");
  const named = workNamed(change.next, reader);
  const accepts = change.next?.move === "accept" ? named : undefined;
  const accept =
    accepts === undefined || accepts.name === "you"
      ? "Accept"
      : `${capital(accepts.name)}'s Accept`;
  const describes = change.next?.move === "describe" ? named : undefined;
  const version = change.acceptedVersion;
  const acceptor =
    version?.byRule === true ? undefined : changePastActor(version?.acceptedBy, reader);
  const acceptedVersion =
    acceptor === undefined ? "the accepted version" : `the version ${acceptor} accepted`;
  return {
    author,
    isAuthor,
    authorSubject,
    accept,
    acceptor: acceptor === undefined ? undefined : capital(acceptor),
    acceptedVersion,
    newerWork: `New work since ${acceptor === undefined ? "Accept" : `${acceptor} accepted it`}`,
    ready: `${accept} puts this version on the Preview.`,
    /** Whom HQ asks to describe the work, as a line names them. */
    describer: describes?.name,
    /** Said while the work has no description, naming whom HQ asks to describe it. */
    undescribed:
      describes === undefined
        ? "This work has no description yet."
        : `${capital(describes.name)} ${describes.plural ? "have" : "has"} not described this work yet.`,
    draftLabel: row?.workKind === "draft" ? ("Draft" as const) : undefined,
  };
}

/** The standing of an imported change whose accepted version has never been on the Preview. */
export function previewNotYetWords(mateName: string, accept: string, work?: "draft" | "change") {
  return {
    title: "Not on the Preview yet",
    detail: `${mateName} built ${work === undefined ? "it" : `this ${work}`} before the Preview existed. ${accept} puts it there.`,
  };
}

/** The same row when a surface reads a change through the application flow. */
export function flowStandingLine(
  pull: FlowPullRequest,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  return changeStandingLine(pull, reader, placement);
}

/** A flow's compact change record carries the same Work verdict as the named change. */
export function flowWorkStep(pull: FlowPullRequest) {
  return changeWorkStep(pull, unnamedStandingReader);
}

/** Navigation links use the named change's read and write offers. */
export function canOpenNamedChange(
  change: Pick<MateFlowChange, "standing" | "may" | "asks">,
  verb?: "draft" | "accept" | "merge",
) {
  const row = standingFacts(change);
  if (row === undefined || !canViewChange(row, change)) return false;
  return verb === "draft" ? row.draft : verb === undefined || row.presses.includes(verb);
}

function standingButton(row: StandingFacts, words: StandingSheetWords | undefined): RowButton {
  if (row.draft && row.presses.length === 0) return "View";
  if (words?.button === "Review" || words?.button === "View") return words.button;
  return row.tone === "asks" || row.presses.includes("merge") || row.presses.includes("ask")
    ? "Review"
    : "View";
}

/** A Draft can be read even when HQ offers the reader no presses, unless this client cannot read its standing. */
export function canViewChange(
  row: StandingFacts,
  change: Pick<ChangeStandingFacts, "standing">,
): boolean {
  return row.presses.length > 0 || (row.draft && change.standing?.draft?.kind !== "unknown");
}

/** Wording and the offered Review or View press for a named change. */
export function changeStandingLine(
  change: ChangeStandingFacts & Pick<Parameters<typeof changeWorkStatus>[0], "merge">,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  const row = standingFacts(change);
  if (row === undefined) return undefined;
  const { step, ink, rung, ...status } = changeWorkStatus(change, reader, placement);
  const standing = change.standing;
  const title =
    status.place === "preview" && status.build !== undefined
      ? previewBuildTitle(change)
      : changeWorkTitle(change);
  // The pull request of its first repository that has one, as HQ's task fields name it.
  const github = change.repos?.find((entry) => entry.pullRequest !== undefined)?.pullRequest;
  const readerWords = changeStandingWords(change, row, reader);
  const people = changeWorkPeople(
    change,
    {
      accept: row.presses.includes("accept") || row.presses.includes("accept-merge"),
      merge: row.presses.includes("merge"),
      waits: step.waits,
    },
    reader,
  );
  const words =
    standing?.draft == null && standing?.change == null && step.cell !== "C12"
      ? undefined
      : standingSheetWords(change, {
          reader,
          readerWords,
          github: github !== undefined && isBrowsableUrl(github.url) ? github : undefined,
          row,
          status,
          step,
        });
  const main = step.summary ?? (step.word || undefined);
  const said = main === undefined ? undefined : [main, row.taskWords].filter(Boolean).join(" · ");
  const move = step.waits ? readerMove(change, reader.userId) : undefined;
  return {
    ...row,
    number: change.number,
    numberLabel: changeNumberLabel(change.number, row),
    title,
    status,
    step,
    ink,
    rung,
    review: words,
    draftLabel: readerWords.draftLabel,
    words: said,
    state: said,
    detail: words?.listDetail,
    namedAsk: words?.namedAsk,
    button: canViewChange(row, change) ? standingButton(row, words) : undefined,
    askToMerge: words?.askToMerge,
    move: move === undefined ? undefined : changePressWords(move, reader).label,
    people,
  };
}

export function mateStartQuestion(
  pendingAsk: OrchestrationThreadShell["pendingAsk"],
  mayAnswer = false,
  mateName?: string,
) {
  if (pendingAsk !== "start") return undefined;
  return {
    kind: "question",
    words: "Asks where to start",
    title: mateName === undefined ? "Asks where to start" : `${mateName} asks where to start`,
    button: mayAnswer ? "Answer" : undefined,
  } as const;
}

export type MateStartQuestion = NonNullable<ReturnType<typeof mateStartQuestion>>;

/**
 * Where a change offered as the start of new work stands now: open at its accepted version, merged
 * (main has it), or no start any more (closed, unknown, or open with nothing accepted).
 */
export function startCandidateStanding(
  change: Pick<HqNavigationChange, "state" | "acceptedVersion"> | undefined,
):
  | {
      readonly kind: "accepted";
      readonly version: NonNullable<HqNavigationChange["acceptedVersion"]>;
    }
  | { readonly kind: "merged" | "gone" } {
  if (change !== undefined && isActiveChange(change.state) && change.acceptedVersion !== undefined)
    return { kind: "accepted", version: change.acceptedVersion };
  return { kind: change?.state === "merged" ? "merged" : "gone" };
}

export function changeNoticeWords(notice: HqChangeNotice | undefined, mateName: string) {
  switch (notice) {
    case "waiting":
      return `Notice waiting for ${mateName}`;
    case "taken":
      return `${mateName} was told`;
    default:
      return undefined;
  }
}

/**
 * Where a change stands is its step's cell, said in the cell's word: the review sheet, the strip
 * and the Mate's rows say the same. A cell with no word reads as the work's kind.
 */
export function standingTitle(
  step: WorkStep,
  draftLabel: ChangeStandingLine["draftLabel"],
): string {
  return workPhaseLine(step) || (draftLabel ?? "Change");
}

function standingSheetWords(
  change: ChangeStandingFacts,
  {
    reader,
    readerWords,
    github,
    row,
    status,
    step,
  }: {
    readonly reader: StandingReader;
    readonly readerWords: ReturnType<typeof changeStandingWords>;
    readonly github: GitHubLink | undefined;
    readonly row: StandingFacts;
    readonly status: ChangeStatus;
    readonly step: WorkStep;
  },
): StandingSheetWords {
  const changeTitle = changeWorkTitle(change);
  const title = standingTitle(step, readerWords.draftLabel);
  const { noteKey: note, taskWords, tone, presses } = row;
  const draft = change.standing?.draft;
  const side = change.standing?.change;
  const asks = tone === "asks";
  const mayAsk = presses.includes("ask");
  const label = `"${changeTitle}"`;
  const titleOf = (number: number) => reader.relatedChange?.(number)?.title;
  const base =
    change.base === undefined ? "its base" : changeReference(change.base.number, titleOf);
  const { mateName } = reader;
  const notice = changeNoticeWords(row.notice, mateName);
  const authorId = change.authorUserId;
  const { author, acceptedVersion } = readerWords;
  const someoneElses = authorId != null && reader.userId !== undefined && !readerWords.isAuthor;
  const named = author === undefined ? "The change" : `${author}'s change`;
  const onPreview = status.place === "preview";
  const pr = (after?: string): StandingDetail =>
    github === undefined
      ? (after ?? "")
      : { github, ...(after === undefined ? {} : { after: ` · ${after}` }) };
  // A pressed Merge HQ refused while the change waits for its recheck says so before the rest.
  const missed = missedMergeOf(change, side, reader);
  const missedFirst = (sentence: string) =>
    missed === undefined
      ? sentence
      : [missed.pressed.replace(/\.$/, ""), sentence].filter(Boolean).join(" · ");
  const failure = (onPreviewBuild: boolean) => {
    const { build } = status;
    const failed = build?.kind === "failed" ? build : undefined;
    const health = failed?.step?.phase === "health" && onPreviewBuild;
    return {
      title,
      detail: [
        `${label} did not pass on ${onPreviewBuild ? "the Preview" : "today’s merged code"}`,
        buildFailureWords(failed?.step, failed?.reason),
        notice ?? (health ? `Tell ${mateName} what to change` : ""),
      ]
        .filter(Boolean)
        .join(" · "),
    };
  };

  if (draft?.kind === "ready" && side?.kind === "newer-work") {
    return {
      title,
      detail: `${readerWords.newerWork} · The change still has ${acceptedVersion}`,
    };
  }
  if (step.state === "merged" || step.state === "live") {
    if (side?.kind !== "merged") return { title, detail: "" };
    const merged =
      side.reason === "as part of"
        ? "Merged as part of another change"
        : note === "merged-by-rule"
          ? MERGED_AUTOMATICALLY
          : side.reason === "on GitHub"
            ? "Merged on GitHub"
            : "Merged";
    return { title, detail: merged };
  }

  switch (step.cell) {
    case "D3":
    case "D4":
    case "D9":
    case "D12": {
      switch (draft?.kind === "ready" ? (draft.note ?? "") : undefined) {
        case "":
        case "first version": {
          const next = asks ? undefined : changeNextWords(change, reader);
          const standing =
            draft?.kind === "ready" && draft.note === "first version" ? "first version" : "";
          const facts = [standing, next].filter(Boolean).join(" · ");
          return { title, detail: [changeTitle, facts].filter(Boolean).join(" · ") };
        }
        case "after failure":
          return { title, detail: `${changeTitle} · changed since it did not pass` };
        case "stopped":
          return { title, detail: `${changeTitle} · ${status.word}` };
        case "could not build":
          return {
            title,
            detail: `${changeTitle} · ${mateName} could not put it on the Preview`,
          };
        case "needs a Mate update":
          return {
            title,
            detail: `${changeTitle} · ${mateName} needs an update before it can put it on the Preview`,
          };
        case CLASHES_WITH_MAIN: {
          // Who is on the clash is HQ's next move: its Mate bringing main in, else whom HQ asks.
          const on =
            clashTurn(change) === "mate"
              ? `${mateName} is fixing it`
              : asks
                ? undefined
                : changeNextWords(change, reader);
          return {
            title,
            detail: [changeTitle, "clashes with the merged code", on].filter(Boolean).join(" · "),
          };
        }
        default:
          return { title, detail: "" };
      }
    }
    case "D10":
      return draft == null
        ? {
            title,
            detail: `${newerWorkTitle(change.next, reader)}${
              change.acceptedVersion === undefined
                ? ""
                : ` · you see the version accepted at ${reader.clock(acceptedTime({ acceptedVersion: change.acceptedVersion, previewBuild: change.previewBuild }))}`
            }`,
          }
        : { title, detail: "" };
    case "C1":
    case "C2":
      if (draft?.kind === "accepting")
        return { title, detail: `Putting ${label} on the Preview`, button: "View" };
      return {
        title,
        detail: missedFirst(status.sentence),
        button: "View",
      };
    case "D6":
      return failure(true);
    case "C10":
    case "C10-unavailable":
      return failure(false);
    case "C10-main-moved":
      return { title, detail: missedFirst(status.sentence), button: "Review" };
    case "D7":
      return {
        title,
        detail: change.previewBuild?.state === "failed" ? "It did not pass on the Preview." : "",
        button: "Review",
      };
    case "D8":
      switch (draft?.kind === "blocked" ? draft.reason : undefined) {
        case "base not accepted":
          return {
            title,
            detail: `${label} is built on ${base}, which is not accepted yet · Accept ${base} first`,
          };
        case "base dropped":
          return { title, detail: `${label} is built on ${base}, which was dropped` };
        case "holds other work": {
          const [number] = blockingHolds(change.holds);
          const held = number === undefined ? "other work" : changeReference(number, titleOf);
          const heldAuthor =
            number === undefined ? undefined : reader.relatedChange?.(number)?.authorUserId;
          const heldBy = heldAuthor == null ? undefined : reader.person(heldAuthor);
          return {
            title,
            detail: `${label} contains ${heldBy === undefined ? held : `${heldBy}'s ${held}`}, not started from it`,
          };
        }
        default:
          return failure(true);
      }
    case "C13":
      return { title, detail: changeNextWords(change, reader) ?? "" };
    case "C6c":
      if (side?.kind === "base-dropped")
        return { title, detail: `${label} is built on ${base}, which was dropped` };
      if (side?.kind === "merge-waits")
        return { title, detail: `Waiting for ${base} to merge`, button: "Not now" };
      return { title, detail: `Merge ${base} first` };
    case "C7": {
      const unpublished = publicationRefusalOf(change.repos ?? []);
      if (unpublished?.refusal === "github_refused")
        return {
          title,
          detail:
            unpublished.said === undefined
              ? `GitHub refused the push to its branch in ${unpublished.repo}`
              : `GitHub refused it in ${unpublished.repo}: “${unpublished.said}”`,
        };
      if (unpublished !== undefined)
        return { title, detail: `Its code shares no history with ${unpublished.repo} on GitHub` };
      switch (side?.kind === "sending" ? side.reason : undefined) {
        case "behind":
          return {
            title,
            detail:
              github === undefined
                ? "GitHub still has the earlier version"
                : { github, after: " still has the earlier version" },
          };
        case "diverged":
          return { title, detail: `Pushed to on GitHub · ask ${mateName} to bring it in` };
        default:
          return { title, detail: "GitHub does not have this version yet" };
      }
    }
    case "C3":
    case "C4":
    case "C4b":
    case "C5": {
      const modeKey = note === "accepted-by-rule" ? acceptanceMode(authorId) : undefined;
      const mode = modeKey === undefined ? undefined : ACCEPTANCE_MODE_WORDS[modeKey];
      const accepted = mode === undefined ? "" : `${mode} · `;
      const acceptedSuffix = mode === undefined ? "" : ` · ${mode}`;
      const task = taskWords === undefined ? "" : ` · ${taskWords}`;
      const offPreview = onPreview ? undefined : status.previewNote;
      const ready = offPreview === undefined ? "ready to merge" : status.word;
      const titleDetail = `${changeTitle}${acceptedSuffix}${task}`;
      const recipient = change.asked?.userId;
      const mayMerge = presses.includes("merge");
      const merger = mergeRecipient(change, reader);
      if ((mayAsk && recipient === undefined) || (!mayMerge && someoneElses)) {
        const askToMerge =
          mayAsk && recipient === undefined
            ? changePressWords("ask", { mergerName: merger })
            : undefined;
        const introduction =
          mode ??
          (offPreview === undefined && (change.acceptedVersion?.number ?? 1) === 1
            ? "It is a change now"
            : undefined);
        return {
          title,
          detail: [
            introduction,
            offPreview === undefined ? undefined : capital(ready),
            `${merger} can merge it${task}`,
          ]
            .filter(Boolean)
            .join(" · "),
          button: askToMerge?.label ?? "View",
          ...(askToMerge === undefined ? {} : { askToMerge }),
        };
      }
      if (recipient !== undefined && recipient === reader.userId && asks) {
        const namedAsk =
          author === undefined ? "You were asked to merge" : `${author} asks you to merge`;
        return {
          title,
          detail: `${namedAsk} ${label} · ${offPreview === undefined ? titleDetail : `${titleDetail} · ${ready}`}`,
          namedAsk,
        };
      }
      if (!mayMerge) {
        return {
          title,
          detail: `${offPreview === undefined ? "" : `${capital(ready)} · `}${accepted}Waits for ${merger}${task}`,
          button: "View",
        };
      }
      // HQ calls a change mergeable only with its required checks passed, so a check still running
      // or failed here is an optional one and holds nothing.
      const checks = pullRequestChecks(change);
      const checkWords =
        checks === undefined
          ? "no checks"
          : checks === "passing"
            ? "checks passing"
            : `an optional check ${checks === "pending" ? "running" : "failed"}`;
      return {
        title,
        detail: someoneElses
          ? [`${named} is ready to merge`, titleDetail, offPreview].filter(Boolean).join(" · ")
          : github === undefined
            ? `${accepted}${capital(status.previewNote ?? "")}${task}`
            : pr(
                `${accepted}${checkWords}${offPreview === undefined ? "" : ` · ${offPreview}`}${task}`,
              ),
      };
    }
    case "C6":
    case "C6b": {
      const asked = requestedChangesOf(side);
      if (asked !== undefined) return { title, detail: pr("Changes requested on GitHub") };
      if (side?.kind === "merge-waits") {
        const statusDetail = changeStatusWord(status);
        return { title, detail: pr(statusDetail), statusDetail, button: "Not now" };
      }
      if (step.cell === "C6b") return { title, detail: pr() };
      // Only a required check HQ names as failed fails the wait; an optional one never does.
      const required = requiredChecksOf(side);
      const failed = required !== undefined && required.failed.length > 0;
      const handoff = change.checksGivenUp != null && readerWords.isAuthor;
      return failed
        ? {
            title,
            detail: pr(
              handoff
                ? `Tell ${mateName} what to change`
                : `${repoListWords(required.failed)} failed`,
            ),
            ...(handoff ? { button: "Review" as const } : {}),
          }
        : {
            title,
            detail: pr(
              required === undefined
                ? "required checks have not passed"
                : `waiting for ${repoListWords(required.waiting)}`,
            ),
          };
    }
    case "C9":
      return {
        title,
        detail: [
          side?.kind === "not-merged"
            ? notMergedReasonWords(side.reason, change.mergeRefusal, titleOf)
            : undefined,
          notice,
        ]
          .filter(Boolean)
          .join(" · "),
        button: "Review",
      };
    case "C8": {
      if (side?.kind === "not-merged")
        return {
          title,
          detail: [notMergedReasonWords(side.reason, change.mergeRefusal, titleOf), notice]
            .filter(Boolean)
            .join(" · "),
          button: "Review",
        };
      const files = change.conflictPaths?.length;
      const count =
        files === undefined || files === 0
          ? ""
          : `${String(files)} ${oneOrMany(files, "file", "files")}`;
      return {
        title,
        detail: [count, notice].filter(Boolean).join(" · "),
        button: asks || (notice !== undefined && presses.includes("review")) ? "Review" : "View",
      };
    }
    case "D11":
      return { title, detail: step.explain ?? "" };
    case "C10-not-yet": {
      const { detail } = previewNotYetWords(mateName, readerWords.accept);
      return { title, detail, listDetail: detail };
    }
    case "C11":
      return {
        title,
        detail:
          side?.kind === "merging" && side.reason === "unknown"
            ? "Waiting for GitHub's answer"
            : "",
        button: null,
      };
    case "C12":
      return {
        title,
        detail: side?.kind === "dropped" && side.reason === "on GitHub" ? "Dropped on GitHub" : "",
      };
    default:
      return { title, detail: "" };
  }
}
