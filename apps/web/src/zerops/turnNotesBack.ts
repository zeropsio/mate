/**
 * The context notes of a message its Mate never got to read: it was refused, or taken back while
 * it waited. What they told is untold again at its owner (`vaultTurnNotes`, `addressTurnNotes`),
 * so the conversation's next message says it as it stands then. A note derived from what the agent
 * has heard since it last spoke needs none of this: a message never read does not move that.
 * Memory only, as the vault's own record of what it told is.
 */
import { onAccountLifetimeClose } from "./accountLifetime";

/** Makes what a message told untold; undefined where it told nothing. */
export type Untell = (() => void) | undefined;

const SENT_KEPT = 40;
const sent = new Map<string, ReadonlyArray<Untell>>();
onAccountLifetimeClose(() => sent.clear());

/** A message went, having told this. */
export function notesWent(messageId: string, untell: ReadonlyArray<Untell>): void {
  if (untell.every((each) => each === undefined)) return;
  sent.set(messageId, untell);
  for (const oldest of [...sent.keys()].slice(0, -SENT_KEPT)) sent.delete(oldest);
}

/** The Mate never read these messages, oldest first: what they told is untold. */
export function notesCameBack(messageIds: ReadonlyArray<string>): void {
  for (const id of messageIds.toReversed()) {
    for (const untell of sent.get(id) ?? []) untell?.();
    sent.delete(id);
  }
}
