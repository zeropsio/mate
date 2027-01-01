/**
 * The Mate and change detail share words from HQ's change standing.
 *
 * @module mateNextStep
 */

import { Equal } from "effect";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { OrchestrationThreadShell } from "@t3tools/contracts";
import { isActiveChange, type HqChange, type HqChangeNotice } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { listChangeWords } from "./changeWords.ts";
import {
  statusOfWork,
  previewBuildTitle,
  unnamedStandingReader,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
import type { FlowPullRequest, MateFlowChange } from "./projectFlow.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { changeWorkPeople, type ChangeWorkPeople } from "./work/workCard.ts";
import { MERGE_ASK_WORDS } from "./work/mergeAsk.ts";
import { changeNumberLabel, changeRow, type StandingFacts } from "./standingTable.ts";
import type { WorkChangeEvidence, WorkStep } from "./work/workStep.ts";
import type { ChangeSituation } from "./work/changeNow.ts";
import type { WorkStanding } from "./work/workCard.ts";
import type { WorkRungTone } from "./work/workLadder.ts";

type RowButton = "Review" | "View";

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
      | "said"
      | "mateWork"
      | "may"
      | "asks"
      | "next"
      | "authorUserId"
      | "previewBuild"
      | "revision"
      | "conflictPaths"
      | "mergeAsks"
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

export type NamedStanding = Pick<
  ChangeStandingLine,
  "source" | "ink" | "rung" | "status" | "words"
>;

export interface ChangeStandingLine extends StandingFacts {
  readonly source?: HqChange["said"];
  readonly number: number;
  readonly numberLabel: string;
  readonly title: string;
  readonly status: ChangeStatus;
  readonly step: WorkStep;
  readonly waits: boolean;
  /** Its ink on a compact row and its rung on a ladder row, as its card stands its step (`stepInks`). */
  readonly ink: ServiceStatusToneId;
  readonly rung: WorkRungTone;
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  readonly button?: RowButton | undefined;
  readonly askToMerge?: string | undefined;
  /** Who it names, from HQ's facts and the reader's presses (`changeWorkPeople`): its Board row's lead and its chat card's people. */
  readonly people: ChangeWorkPeople;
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
 * rung, and View where it moves with no press of the reader's. Every list of changes says
 * its rows through this, so none reads HQ's record a second way. Before its card is read: the line.
 */
export function markedLine(
  line: ChangeStandingLine,
  mark:
    | (Pick<WorkStanding, "stop"> & {
        readonly now: ChangeSituation;
        readonly rung: WorkRungTone;
        readonly word?: string;
        readonly named?: NamedStanding;
      })
    | undefined,
): ChangeStandingLine {
  if (mark === undefined) return line;
  const { named } = mark;
  return named &&
    line.source &&
    Equal.equals(named.source, line.source) &&
    line.status.display?.since === null
    ? {
        ...line,
        ...named,
        ...(named.status.display?.moving &&
          !named.status.press && { button: line.button && ("View" as const), waits: false }),
      }
    : line;
}

/** Navigation links use the named change's read and write offers. */
export function canOpenNamedChange(
  change: Pick<MateFlowChange, "standing" | "may" | "asks" | "said">,
  verb?: "draft" | "accept" | "merge",
) {
  const row = changeRow(change);
  if (row === undefined || !canViewChange(row, change)) return false;
  return verb === "draft" ? row.draft : verb === undefined || row.presses.includes(verb);
}

/** A Draft can be read even when HQ offers the reader no presses, unless this client cannot read its standing. */
export function canViewChange(
  row: StandingFacts,
  change: Pick<ChangeStandingFacts, "standing" | "said">,
): boolean {
  return (
    row.presses.length > 0 ||
    (row.draft && (change.said || change.standing?.draft?.kind !== "unknown") !== false)
  );
}

/** Wording and the offered Review or View press for a named change. */
export function changeStandingLine(
  change: ChangeStandingFacts & Pick<Parameters<typeof statusOfWork>[0], "merge">,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  const row = changeRow(change);
  if (row === undefined) return undefined;
  const reading = listChangeWords(change, reader);
  const { step, ink, rung, ...status } = statusOfWork(change, reader, placement, reading);
  const title =
    status.place === "preview" && status.build !== undefined
      ? previewBuildTitle(change)
      : changeWorkTitle(change);
  const seat = reading?.may.find(({ act }) => act === reading.seat);
  const primary = seat && "basis" in seat ? seat.act : undefined;
  const waits = reading ? status.press === "Review" : step.waits;
  const people = changeWorkPeople(
    change,
    {
      accept: row.presses.includes("accept") || row.presses.includes("accept-merge"),
      merge: row.presses.includes("merge"),
      waits,
    },
    reader,
  );
  const review = reading
    ? waits || primary !== undefined
    : row.tone === "asks" || row.presses.includes("merge");
  const main =
    reading && step.state !== "merged" && step.state !== "live"
      ? status.word
      : (step.summary ?? (step.word || undefined));
  const said = main === undefined ? undefined : [main, row.taskWords].filter(Boolean).join(" · ");
  return {
    ...row,
    presses: reading ? row.presses : [],
    ...(change.said && { source: change.said }),
    number: change.number,
    numberLabel: changeNumberLabel(change.number, row),
    title,
    status,
    waits,
    step,
    ink,
    rung,
    draftLabel: row.workKind === "draft" ? "Draft" : undefined,
    words: said,
    button: canViewChange(row, change) ? (review ? "Review" : "View") : undefined,
    askToMerge: primary === "ask" ? MERGE_ASK_WORDS.open : undefined,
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
