/**
 * Where a conversation draws its runs' changes: the work cards a run's report draws under its
 * answer, and the Drafts its reply's head decides. One answer for the report, which draws exactly
 * these cards, and for the conversation's rows, which claim a change's card only where it is drawn
 * (`rowCardAnchors`), so a press on a change's number never lands on a row that draws nothing.
 */
import type { Projection } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  type DraftKey,
  draftReading,
  type WorkKey,
  workReading,
} from "@t3tools/client-runtime/data/projections/work";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useContext, useMemo } from "react";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useMateDrafts } from "../../zerops/mateDrafts";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import type { OutcomeModel } from "./conversation.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { changeRow, changeRows, type ResultFacts, type ResultRow } from "./runResult.logic";
import { HandedResultFactsContext, useMateGroup } from "./runResultFacts";

/**
 * Whether a run's change draws its work card (`ChangeWorkCard`): a reply head that decides is its
 * control instead, and a change HQ gives no moment draws nothing, or its ended row where it ended.
 */
export function drawsChangeCard(change: NonNullable<ResultRow["change"]>): boolean {
  return (
    change.head?.decides !== true && (change.work.process !== null || change.ended !== undefined)
  );
}

/** Where a run's changes are drawn: its work cards, and the Drafts its reply's head decides. */
export interface DrawnChanges {
  readonly cards: ReadonlyArray<DrawnLink>;
  readonly heads: ReadonlyArray<DrawnLink>;
}

/** A change as its card is anchored: its application and its number. */
type DrawnLink = NonNullable<ResultRow["change"]>["link"];

/**
 * Where each run's changes are drawn (`drawnWork`), by its outcome, read from the HQ reading its
 * cards and head are drawn from. Absent while HQ is unread: no card is drawn, and none is claimed.
 */
export type DrawnWork = (outcome: OutcomeModel) => DrawnChanges;

/** Where one run's changes are drawn, from the change rows its report draws (`changeRows`). */
export function drawnWork(
  outcome: Pick<OutcomeModel, "cards" | "workedMs">,
  facts: ResultFacts,
): DrawnChanges {
  const rows = changeRows(outcome, facts);
  return {
    cards: rows.flatMap(({ change }) =>
      change !== undefined && drawsChangeCard(change) ? [change.link] : [],
    ),
    heads: rows.flatMap(({ change }) => (change?.head?.decides === true ? [change.link] : [])),
  };
}

/** A run of the conversation that left changes: its outcome's key, and the changes it left. */
interface DrawnTurn {
  readonly key: string;
  readonly cards: NonNullable<OutcomeModel["cards"]>;
}

interface DrawnKey {
  readonly work: WorkKey;
  readonly oneDraft: boolean;
  readonly turns: ReadonlyArray<DrawnTurn>;
}

/**
 * Whether a change a run left has a Work verdict HQ has not read yet (`workUnreadOf`): until it is
 * read, whether its card is drawn is not known.
 */
function verdictUnread(cards: NonNullable<OutcomeModel["cards"]>, facts: ResultFacts): boolean {
  const changes = facts.changes;
  if (changes === undefined) return cards.length > 0;
  return cards.some(
    ({ number, appId }) =>
      (appId === undefined || appId === changes.groupId) && changes.reading.unread.includes(number),
  );
}

/** Where the conversation's runs draw their changes, and whether that answer is whole. */
interface ConversationDrawn {
  /** By outcome key; none while HQ is unread. */
  readonly byTurn: Readonly<Record<string, DrawnChanges>> | undefined;
  /** A change a run left whose Work verdict HQ has not read yet: where its card goes is not known. */
  readonly reading: boolean;
}

/**
 * Where the conversation's runs draw their changes, from the Mate's work reading (`workReading`),
 * compared by value: a change's progress that moves no card leaves the answer as it was, and the
 * conversation's list draws nothing anew for it.
 */
const drawnChanges: Projection<DrawnKey, ConversationDrawn> = {
  name: "drawnChanges",
  keyOf: JSON.stringify,
  equals: sameValue,
  derive: (read, { work, oneDraft, turns }) => {
    const reading = read.derived(workReading, work);
    if (reading === undefined) return UNREAD;
    // Only where a card goes is read here: its words are its report's, told by the reader's clock.
    const facts: ResultFacts = {
      ...(oneDraft ? { oneDraft: true } : {}),
      changes: { groupId: work.appId, reading, clock: (at) => at },
    };
    return {
      byTurn: Object.fromEntries(turns.map(({ key, cards }) => [key, drawnWork({ cards }, facts)])),
      reading: turns.some(({ cards }) => verdictUnread(cards, facts)),
    };
  },
  demand: (read, { work }) => workReading.demand?.(read, work) ?? [],
};

const UNREAD: ConversationDrawn = { byTurn: undefined, reading: true };
const UNREAD_DRAWN = Atom.make(UNREAD);
const NO_DRAWN: DrawnChanges = { cards: [], heads: [] };

/** The outcome a row draws a run's changes under: its answer's, its result row's, its line's. */
function rowOutcome(row: MessagesTimelineRow): OutcomeModel | null {
  if (row.kind === "message") return row.report ?? null;
  if (row.kind === "outcome" || row.kind === "record") return row.outcome;
  return null;
}

/** The conversation's runs that left changes, each once, as one string: a streaming row asks nothing anew. */
function drawnTurnsKey(rows: ReadonlyArray<MessagesTimelineRow>): string {
  const turns = new Map<string, DrawnTurn>();
  for (const row of rows.flatMap((each) => (each.kind === "card" ? each.parts : [each]))) {
    const outcome = rowOutcome(row);
    if (outcome?.cards !== undefined && outcome.cards.length > 0)
      turns.set(outcome.key, { key: outcome.key, cards: outcome.cards });
  }
  return JSON.stringify([...turns.values()]);
}

/**
 * Where each of the conversation's runs draws its changes (`drawnWork`), read from the same HQ
 * reading their reports draw from (`drawnChanges`), or the facts a harness hands in, and whether
 * that answer is still being read. A new answer only where a change is drawn somewhere else.
 */
export function useDrawnWork(
  environmentId: EnvironmentId | null,
  projectId: string | undefined,
  rows: ReadonlyArray<MessagesTimelineRow>,
): { readonly drawn: DrawnWork | undefined; readonly reading: boolean } {
  const handed = useContext(HandedResultFactsContext);
  const oneDraft = useMateDrafts(environmentId) === "one-draft";
  const { groupId } = useMateGroup(projectId);
  const orgId = useAccountOrgId();
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const viewer = session?.activeOrganization ?? undefined;
  const turnsKey = drawnTurnsKey(rows);
  const key = useMemo((): DrawnKey | null => {
    if (handed !== null || orgId === null || groupId === undefined || projectId === undefined)
      return null;
    const turns = JSON.parse(turnsKey) as ReadonlyArray<DrawnTurn>;
    const changes = [...new Set(turns.flatMap(({ cards }) => cards.map(({ number }) => number)))];
    return {
      work: { orgId, appId: groupId, mateProjectId: projectId, changes, userId, viewer },
      oneDraft,
      turns,
    };
  }, [groupId, handed, oneDraft, orgId, projectId, turnsKey, userId, viewer]);
  const { byTurn, reading } = useProjection(drawnChanges, key, UNREAD_DRAWN);
  const drawn = useMemo((): DrawnWork | undefined => {
    if (handed !== null) return (outcome) => drawnWork(outcome, handed);
    return byTurn === undefined ? undefined : (outcome) => byTurn[outcome.key] ?? NO_DRAWN;
  }, [byTurn, handed]);
  // Unread until its runs leave a change; a harness's facts say for themselves.
  const unread =
    handed === null
      ? turnsKey !== "[]" && reading
      : (JSON.parse(turnsKey) as ReadonlyArray<DrawnTurn>).some(({ cards }) =>
          verdictUnread(cards, handed),
        );
  return { drawn, reading: unread };
}

/**
 * Whether a Draft draws a card, from its own reading (`drawsChangeCard` of its row); `undefined`
 * while that reading or its Work verdict is unread.
 */
export function draftDrawsOf(number: number, changes: ResultFacts["changes"]): boolean | undefined {
  if (changes === undefined || changes.reading.unread.includes(number)) return undefined;
  const change = changeRow({ number }, changes)?.change;
  return change !== undefined && drawsChangeCard(change);
}

/** Whether a Draft draws a card, from its own Mate's reading of it (`draftReading`). */
const draftDraws: Projection<DraftKey, boolean | undefined> = {
  name: "draftDraws",
  keyOf: ({ orgId, appId, number }) => JSON.stringify([orgId, appId, number]),
  equals: Object.is,
  derive: (read, key) => {
    const reading = read.derived(draftReading, key);
    return draftDrawsOf(
      key.number,
      reading === undefined ? undefined : { groupId: key.appId, reading, clock: (at) => at },
    );
  },
  demand: (read, key) => draftReading.demand?.(read, key) ?? [],
};

const UNREAD_DRAWS = Atom.make<boolean | undefined>(undefined);

/**
 * Whether a Draft draws a card anywhere (`draftDraws`), or in the facts a harness hands in: a press
 * on its number goes to that card, else to its sheet at once (`pressDraft`). `undefined` while its
 * own reading is unread.
 */
export function useDraftDraws(
  draft: { readonly appId: string; readonly number: number } | null,
): boolean | undefined {
  const handed = useContext(HandedResultFactsContext);
  const orgId = useAccountOrgId();
  const appId = draft?.appId;
  const number = draft?.number;
  const read = useProjection(
    draftDraws,
    handed !== null || orgId === null || appId === undefined || number === undefined
      ? null
      : { orgId, appId, number },
    UNREAD_DRAWS,
  );
  if (handed === null || number === undefined) return read;
  return handed.changes?.groupId === appId ? draftDrawsOf(number, handed.changes) : undefined;
}
