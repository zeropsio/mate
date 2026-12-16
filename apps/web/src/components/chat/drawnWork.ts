/**
 * Where a conversation draws its runs' changes: the work cards a run's report draws under its
 * answer, and the Drafts its reply's head decides. One answer for the report, which draws exactly
 * these cards, and for the conversation's rows, which claim a change's card only where it is drawn
 * (`rowCardAnchors`), so a press on a change's number never lands on a row that draws nothing.
 */
import type { Projection } from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  type DraftHolder,
  draftHolder,
  type WorkKey,
  workReading,
} from "@t3tools/client-runtime/data/projections/work";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
} from "react";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useMateDrafts } from "../../zerops/mateDrafts";
import { useOpenTaskConversation } from "../../zerops/useBoardTasks";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import type { OutcomeModel } from "./conversation.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { changeRows, type ResultFacts, type ResultRow } from "./runResult.logic";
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
function drawnWork(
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
 * The changes runs left whose Work verdict HQ has not read yet (`workUnreadOf`), by number: until
 * it is read, whether a card of theirs is drawn is not known. Another application's change is read
 * by its own application's reading, never this one's.
 */
function unreadOf(
  cards: NonNullable<OutcomeModel["cards"]>,
  facts: ResultFacts,
): ReadonlyArray<number> {
  const changes = facts.changes;
  return cards.flatMap(({ number, appId }) =>
    changes !== undefined &&
    (appId === undefined || appId === changes.groupId) &&
    changes.reading.unread.includes(number)
      ? [number]
      : [],
  );
}

/** Where the conversation's runs draw their changes, and which of them are still being read. */
interface ConversationDrawn {
  /** By outcome key; none while HQ is unread. */
  readonly byTurn: Readonly<Record<string, DrawnChanges>> | undefined;
  /** The Mate's application's changes a run left whose Work verdict HQ has not read yet; `all`
   * while HQ is unread. */
  readonly unread: ReadonlyArray<number> | "all";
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
      unread: [...new Set(turns.flatMap(({ cards }) => unreadOf(cards, facts)))].toSorted(
        (a, b) => a - b,
      ),
    };
  },
  demand: (read, { work }) => workReading.demand?.(read, work) ?? [],
};

const UNREAD: ConversationDrawn = { byTurn: undefined, unread: "all" };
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
 * A change a run the conversation holds left (handed over or pushed to), as the conversation's own
 * record says it, and whether its Work verdict is still being read: where a press on its number
 * goes (`pressDraft`).
 */
export interface LeftChange {
  readonly appId: string;
  readonly number: number;
  readonly unread: boolean;
}

/**
 * Where each of the conversation's runs draws its changes (`drawnWork`), read from the same HQ
 * reading their reports draw from (`drawnChanges`), or the facts a harness hands in, and the
 * changes its runs left. A new answer only where a change is drawn somewhere else, or its verdict
 * is read.
 */
export function useDrawnWork(
  environmentId: EnvironmentId | null,
  projectId: string | undefined,
  rows: ReadonlyArray<MessagesTimelineRow>,
): { readonly drawn: DrawnWork | undefined; readonly left: ReadonlyArray<LeftChange> } {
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
  const { byTurn, unread } = useProjection(drawnChanges, key, UNREAD_DRAWN);
  const drawn = useMemo((): DrawnWork | undefined => {
    if (handed !== null) return (outcome) => drawnWork(outcome, handed);
    return byTurn === undefined ? undefined : (outcome) => byTurn[outcome.key] ?? NO_DRAWN;
  }, [byTurn, handed]);
  // A harness's facts say for themselves; with no reading asked, nothing is on its way.
  const appId = handed?.changes?.groupId ?? groupId;
  const unreadKey =
    handed !== null
      ? JSON.stringify(
          (JSON.parse(turnsKey) as ReadonlyArray<DrawnTurn>).flatMap(({ cards }) =>
            unreadOf(cards, handed),
          ),
        )
      : key === null
        ? "[]"
        : JSON.stringify(unread);
  const left = useMemo((): ReadonlyArray<LeftChange> => {
    const turns = JSON.parse(turnsKey) as ReadonlyArray<DrawnTurn>;
    const reading = JSON.parse(unreadKey) as ReadonlyArray<number> | "all";
    const seen = new Map<string, LeftChange>();
    for (const { cards } of turns)
      for (const card of cards) {
        const own = card.appId ?? appId;
        if (own === undefined) continue;
        const isOwn = own === appId;
        seen.set(`${own}#${String(card.number)}`, {
          appId: own,
          number: card.number,
          unread: isOwn && (reading === "all" || reading.includes(card.number)),
        });
      }
    return [...seen.values()];
  }, [appId, turnsKey, unreadKey]);
  return { drawn, left };
}

const NO_HOLDER = Atom.make<DraftHolder | null>(null);

/** Opens a Mate's conversation and tells `then` its key as it opens (`useOpenTaskConversation`). */
type OpenHolder = (holder: DraftHolder, then: (conversation: string) => void) => void;

const OpenHolderContext = createContext<OpenHolder | null>(null);

/**
 * Where a routed conversation is drawn (ChatView): a press on a Draft whose copy another
 * conversation holds may open that one (`useDraftHolder`). A page without it (a harness) opens the
 * Draft's sheet instead.
 */
export function OpenDraftHolderProvider({ children }: { readonly children: ReactNode }) {
  const openConversation = useOpenTaskConversation();
  const open = useCallback<OpenHolder>(
    (holder, then) => openConversation(holder, (thread) => then(scopedThreadKey(thread))),
    [openConversation],
  );
  return createElement(OpenHolderContext, { value: open }, children);
}

/**
 * Which conversation holds a Draft's copy as HQ's reports of its application's Mates' work say it
 * (`draftHolder`), beside the conversation pressed in (`scopedThreadKey`): none (in a harness too),
 * this one, or another, with the way to open that other one where the page can.
 */
export interface DraftHolding {
  readonly holder: "none" | "here" | "elsewhere";
  readonly open: ((then: (conversation: string) => void) => void) | null;
}

export function useDraftHolder(
  draft: { readonly appId: string; readonly number: number } | null,
  conversation: string,
): DraftHolding {
  const handed = useContext(HandedResultFactsContext);
  const orgId = useAccountOrgId();
  const openHolder = useContext(OpenHolderContext);
  const appId = draft?.appId;
  const number = draft?.number;
  const holder = useProjection(
    draftHolder,
    handed !== null || orgId === null || appId === undefined || number === undefined
      ? null
      : { orgId, appId, number },
    NO_HOLDER,
  );
  return useMemo((): DraftHolding => {
    if (holder === null) return { holder: "none", open: null };
    if (holder.conversationId === parseScopedThreadKey(conversation)?.threadId)
      return { holder: "here", open: null };
    return {
      holder: "elsewhere",
      open: openHolder === null ? null : (then) => openHolder(holder, then),
    };
  }, [conversation, holder, openHolder]);
}
