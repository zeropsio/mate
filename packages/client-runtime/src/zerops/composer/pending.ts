import type { ComposerWaits } from "./facts.ts";

interface InputFacts {
  connecting: boolean;
  projectMissing: boolean;
  waits: ComposerWaits;
}

type Refusal = "blocked" | "compressing" | null;

/** Whose words should the editor hold while an ask waits? */
export function editorHolds(waits: ComposerWaits): "nothing" | "answer" | "draft" {
  if (waits.approval) return "nothing";
  return waits.answering ? "answer" : "draft";
}

/** The ask the Mate's turn stopped on: an approval before a question, one at a time. */
export function composerTurnAsk(waits: ComposerWaits): "approval" | "question" | null {
  return waits.approval ? "approval" : waits.questions ? "question" : null;
}

/**
 * The places of the composer's top, top to bottom: the ask the Mate's turn stopped on, the other
 * asks its cards hold open (a value, a sign-in, a connection), the crew's run, the Board
 * proposals as one row, and the changes waiting for review nearest the editor.
 */
export const COMPOSER_TOP_PLACES = ["turn", "ask", "crew", "proposals", "changes"] as const;

export type ComposerTopPlace = (typeof COMPOSER_TOP_PLACES)[number];

/** An item that may stand at the composer's top. */
export interface ComposerTopItem {
  readonly key: string;
  readonly place: ComposerTopPlace;
  /** What it stands for still waits, and the person did not put it away. */
  readonly waits: boolean;
  /** One of its cards is in view in the conversation. */
  readonly cardInView: boolean;
}

/** An item as it stands: `inView`, its card is in view, and it is only lit for it. */
export interface ComposerTopRow {
  readonly key: string;
  readonly place: ComposerTopPlace;
  readonly inView: boolean;
}

/**
 * What stands at the composer's top: every item that still waits, each in its place's order, the
 * order of arrival within a place. Where the conversation is scrolled never takes one away or
 * brings one in: an item whose card is in view stands lit, nothing more, so the stack never
 * changes as the person reads.
 */
export function composerTop(items: ReadonlyArray<ComposerTopItem>): ReadonlyArray<ComposerTopRow> {
  // `toSorted` is not in Hermes: the filtered copy is sorted, and the sort is stable.
  return items
    .filter((item) => item.waits)
    .map(({ key, place, cardInView }) => ({ key, place, inView: cardInView }))
    .sort(
      (left, right) =>
        COMPOSER_TOP_PLACES.indexOf(left.place) - COMPOSER_TOP_PLACES.indexOf(right.place),
    );
}

/** Is this surface closed to input in the current conversation? */
export function composerInputClosed(surface: "editor" | "paperclip", facts: InputFacts): boolean {
  return (
    facts.connecting ||
    facts.projectMissing ||
    facts.waits.openQuestion === "choice-only" ||
    (surface === "editor" && facts.waits.approval)
  );
}

/** Can the requested insertion into the draft be refused? */
export function insertionRefused(facts: InputFacts): boolean {
  return facts.connecting || facts.waits.approval || facts.waits.questions || facts.projectMissing;
}

/** What prevents a send at the moment it is requested? */
export function sendRefusal(input: {
  providerPicked: boolean;
  sendBlocked: boolean;
  compressing: boolean;
}): Refusal {
  if (!input.providerPicked || input.sendBlocked) return "blocked";
  return input.compressing ? "compressing" : null;
}

/** What prevents compaction at the moment it is requested? */
export function compactRefusal(input: {
  compactDisabled: boolean;
  providerPicked: boolean;
  waits: ComposerWaits;
  running: boolean;
  sendBusy: boolean;
  connecting: boolean;
  threadOpen: boolean;
  compressing: boolean;
}): Refusal {
  if (
    input.compactDisabled ||
    !input.providerPicked ||
    input.waits.approval ||
    input.waits.questions ||
    input.running ||
    input.sendBusy ||
    input.connecting ||
    !input.threadOpen
  )
    return "blocked";
  if (input.compressing) return "compressing";
  return null;
}
