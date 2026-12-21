/**
 * Which engine command id a press of a Mate act goes under (`useMateAct`). The engine applies one
 * command id once and answers a second send of it with the first one's result, so an id names one
 * command: a press of the same intent after a lost answer goes again under its id, and any other
 * intent (an edited message, another answer or decision) is a new command under a new id.
 *
 * @module zerops/mateAct.logic
 */

/** The held press of a subject: its command id and the intent it sent. */
export interface HeldMateCommand {
  readonly commandId: string;
  readonly intent: string;
}

/**
 * The id a press of `intent` sends: the held press's own where its answer was lost
 * (`unconfirmed`) and it is the same intent, else a new one from `mint`.
 */
export function mateCommandIdFor(
  held: HeldMateCommand | null,
  unconfirmed: boolean,
  intent: string,
  mint: () => string,
): string {
  return unconfirmed && held !== null && held.intent === intent ? held.commandId : mint();
}
