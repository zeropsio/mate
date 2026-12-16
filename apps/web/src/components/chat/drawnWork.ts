/**
 * Where a conversation draws its runs' changes: the work cards a run's report draws under its
 * answer, and the Drafts its reply's head decides. One answer for the report, which draws exactly
 * these cards, and for the conversation's rows, which claim a change's card only where it is drawn
 * (`rowCardAnchors`), so a press on a change's number never lands on a row that draws nothing.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useContext, useMemo } from "react";

import { useMateDrafts } from "../../zerops/mateDrafts";
import type { OutcomeModel } from "./conversation.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { changeRows, type ResultFacts, type ResultRow } from "./runResult.logic";
import { HandedResultFactsContext, useMateGroup, useMateWork } from "./runResultFacts";

/**
 * Whether a run's change draws its work card (`ChangeWorkCard`): a reply head that decides is its
 * control instead, and a change HQ gives no moment yet draws nothing but its ended row.
 */
export function drawsChangeCard(change: NonNullable<ResultRow["change"]>): boolean {
  return change.head?.decides !== true && (change.work.process !== null || change.dropped === true);
}

/** Where a run's changes are drawn, by number: its work cards, and the Drafts its reply's head decides. */
export interface DrawnChanges {
  readonly cards: ReadonlyArray<number>;
  readonly heads: ReadonlyArray<number>;
}

/**
 * Where each run's changes are drawn (`drawnWork`), by its outcome, read from the HQ reading its
 * cards and head are drawn from. Absent while HQ is unread: no card is drawn, and none is claimed.
 */
export type DrawnWork = (outcome: OutcomeModel) => DrawnChanges;

/** Where one run's changes are drawn, from the change rows its report draws (`changeRows`). */
export function drawnWork(outcome: OutcomeModel, facts: ResultFacts): DrawnChanges {
  const rows = changeRows(outcome, facts);
  return {
    cards: rows.flatMap(({ change }) =>
      change !== undefined && drawsChangeCard(change) ? [change.link.number] : [],
    ),
    heads: rows.flatMap(({ change }) =>
      change?.head?.decides === true ? [change.link.number] : [],
    ),
  };
}

/** The outcome a row draws a run's changes under: its answer's, its result row's, its line's. */
function rowOutcome(row: MessagesTimelineRow): OutcomeModel | null {
  if (row.kind === "message") return row.report ?? null;
  if (row.kind === "outcome" || row.kind === "record") return row.outcome;
  return null;
}

const NO_CHANGES: ReadonlyArray<number> = [];

/**
 * Where each of the conversation's runs draws its changes (`drawnWork`), read from the same HQ
 * reading their reports draw from, or the facts a harness hands in.
 */
export function useDrawnWork(
  environmentId: EnvironmentId | null,
  projectId: string | undefined,
  rows: ReadonlyArray<MessagesTimelineRow>,
): DrawnWork | undefined {
  const handed = useContext(HandedResultFactsContext);
  const oneDraft = useMateDrafts(environmentId) === "one-draft";
  const { groupId } = useMateGroup(projectId);
  // The changes the rows' runs left, as one string: a streaming row asks nothing anew.
  const asked = [
    ...new Set(
      rows
        .flatMap((row) => (row.kind === "card" ? row.parts : [row]))
        .flatMap((row) => (rowOutcome(row)?.cards ?? []).map(({ number }) => number)),
    ),
  ].join(",");
  const numbers = useMemo(
    () => (asked === "" ? NO_CHANGES : asked.split(",").map(Number)),
    [asked],
  );
  const changes = useMateWork(handed === null ? groupId : undefined, projectId, numbers);
  return useMemo(() => {
    const facts: ResultFacts | null =
      handed ??
      (changes === undefined ? null : { ...(oneDraft ? { oneDraft: true } : {}), changes });
    return facts === null ? undefined : (outcome) => drawnWork(outcome, facts);
  }, [changes, handed, oneDraft]);
}
