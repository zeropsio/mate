import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { DesignDrawn } from "../conversation.logic";
import type { MessagesTimelineRow, FoldsFrom, PersonInto, RecordItem } from "./row";

export interface StableMessagesTimelineRowsState {
  byId: Map<string, MessagesTimelineRow>;
  result: MessagesTimelineRow[];
}

/** The rows with each run's card's parts in its place (`cardRows`), an errand's run's too. */
export function withParts(rows: ReadonlyArray<MessagesTimelineRow>): MessagesTimelineRow[] {
  return rows.flatMap((row) =>
    row.kind === "card"
      ? row.parts
      : row.kind === "crew-errand"
        ? [row, ...withParts(row.parts)]
        : [row],
  );
}

/** The row of the list `id` stands in: itself, or the card or the errand that holds it. */
export const holdsRow = (row: MessagesTimelineRow, id: string): boolean =>
  row.id === id || withParts([row]).some((part) => part.id === id);

/**
 * The rows as the list draws them: each run's card, told as slices (`card`), one row of its own,
 * keyed by its line's row (`kind: "card"`), so it paints only inside the one box the list measures
 * and places, and a change of its height moves nothing the list does not know about.
 */
function cardRows(rows: ReadonlyArray<MessagesTimelineRow>): MessagesTimelineRow[] {
  const out: MessagesTimelineRow[] = [];
  let parts: MessagesTimelineRow[] = [];
  const close = () => {
    const top = parts[0];
    if (top !== undefined) out.push({ kind: "card", id: top.id, createdAt: top.createdAt, parts });
    parts = [];
  };
  for (const row of rows) {
    if (row.card === "top") close();
    if (row.card === "top" || (parts.length > 0 && row.card !== undefined)) {
      parts.push(row);
      if (row.card === "bottom") close();
      continue;
    }
    close();
    out.push(row.kind === "crew-errand" ? { ...row, parts: cardRows(row.parts) } : row);
  }
  close();
  return out;
}

/**
 * The rows as the list draws them (`cardRows`), structurally shared with the last ones: a row whose
 * content has not changed is the previous object, and a card that changed keeps its unchanged parts.
 */
export function computeStableMessagesTimelineRows(
  derived: MessagesTimelineRow[],
  previous: StableMessagesTimelineRowsState,
): StableMessagesTimelineRowsState {
  const rows = cardRows(derived);
  const next = new Map<string, MessagesTimelineRow>();
  let anyChanged = rows.length !== previous.byId.size;

  const result = rows.map((row, index) => {
    const prevRow = previous.byId.get(row.id);
    const nextRow = prevRow && isRowUnchanged(prevRow, row) ? prevRow : stableParts(prevRow, row);
    next.set(row.id, nextRow);
    if (!anyChanged && previous.result[index] !== nextRow) {
      anyChanged = true;
    }
    return nextRow;
  });

  return anyChanged ? { byId: next, result } : previous;
}

function sameFold(a: FoldsFrom | undefined, b: FoldsFrom | undefined): boolean {
  return a?.turnKey === b?.turnKey && a?.cardKey === b?.cardKey && a?.cardClosed === b?.cardClosed;
}

const intoWhy = (into: PersonInto | undefined): string | undefined =>
  into?.kind === "refused" || into?.kind === "unknown" ? into.why : undefined;

export function sameRecordItem(a: RecordItem, b: RecordItem): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind || a.key !== b.key || a.at !== b.at) return false;
  switch (a.kind) {
    case "note":
      return a.message === (b as typeof a).message;
    case "thought": {
      const bt = b as typeof a;
      return (
        a.durationMs === bt.durationMs &&
        a.messages.length === bt.messages.length &&
        a.messages.every((message, index) => message === bt.messages[index])
      );
    }
    case "person": {
      const bp = b as typeof a;
      return (
        a.message === bp.message &&
        a.words === bp.words &&
        a.into?.kind === bp.into?.kind &&
        (a.into?.kind !== "taken" || bp.into?.kind !== "taken" || a.into.at === bp.into.at) &&
        intoWhy(a.into) === intoWhy(bp.into)
      );
    }
    default:
      return sameValue(a, b);
  }
}

export const NO_DREW: ReadonlyArray<DesignDrawn> = [];

/** Whether two cards drew the same files of the Mate's designs. */
const sameDrawn = (a: ReadonlyArray<DesignDrawn>, b: ReadonlyArray<DesignDrawn>): boolean =>
  a.length === b.length &&
  a.every(
    (drawn, index) =>
      drawn.design === b[index]!.design &&
      drawn.file === b[index]!.file &&
      drawn.how === b[index]!.how,
  );

/** A card or an errand that changed keeps the parts of it that did not: only those draw again. */
function stableParts(
  previous: MessagesTimelineRow | undefined,
  row: MessagesTimelineRow,
): MessagesTimelineRow {
  if (!(
    (previous?.kind === "card" && row.kind === "card") ||
    (previous?.kind === "crew-errand" && row.kind === "crew-errand")
  ))
    return row;
  const held = new Map(previous.parts.map((part) => [part.id, part]));
  return {
    ...row,
    parts: row.parts.map((part) => {
      const kept = held.get(part.id);
      return kept !== undefined && isRowUnchanged(kept, part) ? kept : stableParts(kept, part);
    }),
  };
}

function isRowUnchanged(a: MessagesTimelineRow, b: MessagesTimelineRow): boolean {
  if (a === b) return true;
  if (
    a.kind !== b.kind ||
    a.id !== b.id ||
    a.createdAt !== b.createdAt ||
    a.gap !== b.gap ||
    a.card !== b.card ||
    a.cardWhole !== b.cardWhole ||
    a.cardOver !== b.cardOver ||
    a.cardWords !== b.cardWords ||
    a.cardListed !== b.cardListed
  ) {
    return false;
  }
  switch (a.kind) {
    case "card": {
      const bc = b as typeof a;
      return (
        a.parts.length === bc.parts.length &&
        a.parts.every((part, index) => isRowUnchanged(part, bc.parts[index]!))
      );
    }
    case "crew-errand": {
      const be = b as typeof a;
      return (
        sameValue(a.ask, be.ask) &&
        sameValue(a.status, be.status) &&
        a.parts.length === be.parts.length &&
        a.parts.every((part, index) => isRowUnchanged(part, be.parts[index]!))
      );
    }
    case "message": {
      const bm = b as typeof a;
      return (
        a.message === bm.message &&
        a.receipt === bm.receipt &&
        a.saidBelow === bm.saidBelow &&
        a.aside === bm.aside &&
        a.imageOnly === bm.imageOnly &&
        a.showAssistantMeta === bm.showAssistantMeta &&
        sameFold(a.foldsFrom, bm.foldsFrom) &&
        a.change?.number === bm.change?.number &&
        a.underTask === bm.underTask &&
        a.olderChapter === bm.olderChapter &&
        a.askedSince === bm.askedSince &&
        a.cutByStop === bm.cutByStop &&
        a.chapterTask?.taskId === bm.chapterTask?.taskId &&
        a.chapterTask?.title === bm.chapterTask?.title &&
        a.chapterTask?.takenAgain === bm.chapterTask?.takenAgain &&
        a.taskCard === bm.taskCard &&
        sameValue(a.report, bm.report)
      );
    }
    case "record": {
      const br = b as typeof a;
      return (
        a.live === br.live &&
        a.answering === br.answering &&
        a.hasWork === br.hasWork &&
        sameValue(a.paging, br.paging) &&
        sameValue(a.chatItems, br.chatItems) &&
        sameValue(a.slot, br.slot) &&
        sameValue(a.now, br.now) &&
        // Its now line's clock and its worked line's effort.
        sameValue(a.status, br.status) &&
        sameValue(a.outcome, br.outcome) &&
        sameDrawn(a.drew ?? NO_DREW, br.drew ?? NO_DREW) &&
        a.items.length === br.items.length &&
        a.items.every((item, index) => sameRecordItem(item, br.items[index]!))
      );
    }
    case "queued-message": {
      const bq = b as typeof a;
      return a.queuedMessage === bq.queuedMessage && a.isNext === bq.isNext;
    }
    default:
      // The rest are rebuilt on every derive from fresh reads (operations,
      // work entries, landings): compare what they hold, not their identity.
      return sameValue(a, b);
  }
}
