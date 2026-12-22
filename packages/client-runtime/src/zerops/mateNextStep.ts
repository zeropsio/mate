/**
 * The Mate and change detail share words from HQ's change standing.
 *
 * @module mateNextStep
 */

import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { OrchestrationThreadShell } from "@t3tools/contracts";
import {
  isActiveChange,
  type HqChange,
  type HqChangeNext,
  type HqChangeNotice,
} from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { workPhaseLine } from "./phaseWords.ts";
import { requestedChangesOf, requiredChecksOf } from "./githubWait.ts";
import {
  changePastActor,
  changeWorkStatus,
  previewBuildTitle,
  unnamedStandingReader,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
import type { FlowPullRequest, MateFlowChange } from "./projectFlow.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { changeWorkPeople, workNamed, type ChangeWorkPeople } from "./work/workCard.ts";
import { changePressWords, type AskToMergeWords } from "./applicationLadder.ts";
import {
  changeNumberLabel,
  changeGithubFree,
  readerMove,
  standingFacts,
  WAIT_FOR_GITHUB,
  type StandingFacts,
} from "./standingTable.ts";
import { changeWorkStep, type WorkChangeEvidence, type WorkStep } from "./work/workStep.ts";
import { type ChangeSituation, goesOnAlone } from "./work/changeNow.ts";
import type { WorkStanding } from "./work/workCard.ts";
import type { WorkRungTone } from "./work/workLadder.ts";

type RowButton = "Review" | "View";

interface StandingPress {
  /** The row's press where the standing names one; otherwise its tone picks it (`standingButton`). */
  readonly button?: RowButton;
  readonly askToMerge?: AskToMergeWords;
  /** The line a Preview change's row lists while it is not on the Preview yet. */
  readonly listDetail?: string;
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
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  /** Where it stands alone, without how it came to be: a row that is the task itself says this. */
  readonly state?: string | undefined;
  readonly detail?: string | undefined;
  readonly button?: RowButton | undefined;
  readonly askToMerge?: AskToMergeWords | undefined;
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

/**
 * A change's line as its card stands it (`draftMark`): the card's word while it is open, its ink and
 * rung, and View where no press of the reader's moves it (`goesOnAlone`). Every list of changes says
 * its rows through this, so none reads HQ's record a second way. Before its card is read: the line.
 */
export function markedLine(
  line: ChangeStandingLine,
  mark:
    | (Pick<WorkStanding, "stop"> & {
        readonly now: ChangeSituation;
        readonly rung: WorkRungTone;
        readonly word?: string;
      })
    | undefined,
): ChangeStandingLine {
  if (mark === undefined) return line;
  const { rung, stop, word, now } = mark;
  const ink: ServiceStatusToneId =
    rung === "failed" || rung === "your-turn"
      ? "attention"
      : rung === "busy"
        ? "busy"
        : stop >= 3
          ? "ok"
          : "off";
  return {
    ...line,
    ink,
    rung,
    ...(word === undefined
      ? {}
      : {
          words: [word, line.taskWords].filter(Boolean).join(" · "),
          state: [word, line.taskWords].filter(Boolean).join(" · "),
          status: {
            ...line.status,
            word,
            summary: word,
            sentence: `"${line.title}" · ${word}`,
          },
        }),
    ...(line.button !== undefined && goesOnAlone(now) ? { button: "View" as const } : {}),
  };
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

function standingButton(row: StandingFacts, words: StandingPress | undefined): RowButton {
  if (row.draft && row.presses.length === 0) return "View";
  if (words?.button !== undefined) return words.button;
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
      : standingPress(change, { reader, readerWords, row, step });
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
    draftLabel: readerWords.draftLabel,
    words: said,
    state: said,
    detail: words?.listDetail,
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

/**
 * What a change's row offers beside its step's own words: its Review or View press where the
 * standing names one, Ask to merge where the reader may ask for the merge, and the "not yet" line
 * a Preview change's row lists. Every other word of a change is its step's (`changeWorkStep`).
 */
function standingPress(
  change: ChangeStandingFacts,
  {
    reader,
    readerWords,
    row,
    step,
  }: {
    readonly reader: StandingReader;
    readonly readerWords: ReturnType<typeof changeStandingWords>;
    readonly row: StandingFacts;
    readonly step: WorkStep;
  },
): StandingPress {
  const { tone, presses } = row;
  const draft = change.standing?.draft;
  const side = change.standing?.change;
  if (draft?.kind === "ready" && side?.kind === "newer-work") return {};
  if (step.state === "merged" || step.state === "live") return {};
  switch (step.cell) {
    case "C1":
    case "C2":
      return { button: "View" };
    case "C10-main-moved":
    case "D7":
    case "C9":
      return { button: "Review" };
    case "C3":
    case "C4":
    case "C4b":
    case "C5": {
      const recipient = change.asked?.userId;
      const mayMerge = presses.includes("merge");
      const someoneElses =
        change.authorUserId != null && reader.userId !== undefined && !readerWords.isAuthor;
      if (presses.includes("ask") && recipient === undefined)
        return {
          askToMerge: changePressWords("ask", { mergerName: mergeRecipient(change, reader) }),
        };
      if (!mayMerge && someoneElses) return { button: "View" };
      if (recipient !== undefined && recipient === reader.userId && tone === "asks") return {};
      return mayMerge ? {} : { button: "View" };
    }
    case "C6": {
      if (requestedChangesOf(side) !== undefined || side?.kind === "merge-waits") return {};
      // Only a required check HQ names as failed fails the wait; an optional one never does.
      const required = requiredChecksOf(side);
      const failed = required !== undefined && required.failed.length > 0;
      return failed && change.checksGivenUp != null && readerWords.isAuthor
        ? { button: "Review" }
        : {};
    }
    case "C8": {
      if (side?.kind === "not-merged") return { button: "Review" };
      const noticed = changeNoticeWords(row.notice, reader.mateName) !== undefined;
      return {
        button: tone === "asks" || (noticed && presses.includes("review")) ? "Review" : "View",
      };
    }
    case "C10-not-yet":
      return { listDetail: previewNotYetWords(reader.mateName, readerWords.accept).detail };
    default:
      return {};
  }
}
