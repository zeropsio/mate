/**
 * What a message tells its agent besides the person's words, fitted to what the engine takes: the
 * changes merged since it last spoke, then each vault change on a line of its own — names, never a
 * value. More than fits ends in how many more there are; vault changes not told wait for the next
 * message. Context never makes a send fail, so nothing here outgrows the bound.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module data/projections/agentContext
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { isSlashCommand, PUT_ON_BOARD_NOTE } from "@t3tools/shared/userAsk";
import { ENGINE_SEND_CONTEXT_LIMITS } from "@t3tools/contracts";

import { vaultNote } from "./vaultChanges.ts";
import type { VaultChange } from "./vaultModel.ts";

const { lines: MAX_LINES, lineChars: MAX_CHARS } = ENGINE_SEND_CONTEXT_LIMITS;
const ELLIPSIS = "…";

/** A line cut to the bound on a word boundary, with an ellipsis; a line that fits stays whole. */
export function fitContextLine(line: string): string {
  const whole = line.trim();
  if (whole.length <= MAX_CHARS) return whole;
  const room = MAX_CHARS - ELLIPSIS.length;
  const head = whole.slice(0, room);
  const atBoundary = /\s/u.test(whole.charAt(room));
  const lastSpace = head.search(/\s\S*$/u);
  const cut = atBoundary || lastSpace <= 0 ? head : head.slice(0, lastSpace);
  return `${cut.trimEnd()}${ELLIPSIS}`;
}

/**
 * The context lines for a message, and the vault changes they tell: only those are marked told,
 * so the rest are told with a later message. `asked` are lines the person's own words or view call
 * for (the design in sight, a Mate they named): they come first and keep their room, one line
 * left whenever anything else waits. The rest fit in what is left, the newest landings first, and
 * what does not fit is counted on the last line, never left out unsaid. `send`, the message they go
 * with: a Put on board's note leads them all, what the turn is for, and a slash command carries it
 * alone. Nothing is added to the lines after this.
 */
export function agentContext(
  landed: ReadonlyArray<string>,
  vault: ReadonlyArray<VaultChange>,
  asked: ReadonlyArray<string> = [],
  send: { readonly text: string; readonly board: boolean } = { text: "", board: false },
): { readonly lines: ReadonlyArray<string>; readonly told: ReadonlyArray<VaultChange> } {
  const board = send.board ? [PUT_ON_BOARD_NOTE] : [];
  if (isSlashCommand(send.text)) return { lines: board, told: [] };
  const waiting = landed.length + vault.length > 0;
  const named = [...board, ...asked]
    .map(fitContextLine)
    .filter((line) => line.length > 0)
    .slice(0, waiting ? MAX_LINES - 1 : MAX_LINES);
  const room = MAX_LINES - named.length;
  const landings = landed.map(fitContextLine).filter((line) => line.length > 0);
  if (landings.length + vault.length <= room) {
    return { lines: [...named, ...landings, ...vault.map(lineOf)], told: vault };
  }
  // The newest landings keep their lines, then vault changes; one line counts the rest.
  const kept = landings.slice(landings.length - Math.min(landings.length, room - 1));
  const listed = vault.slice(0, room - 1 - kept.length);
  const earlier = landings.length - kept.length;
  const more = vault.length - listed.length;
  const rest = [
    ...(earlier === 0
      ? []
      : [
          `${String(earlier)} earlier ${oneOrMany(earlier, "change", "changes")} landed since you last spoke`,
        ]),
    ...(more === 0 ? [] : [`${String(more)} more vault ${oneOrMany(more, "change", "changes")}`]),
  ];
  return {
    lines: [...named, ...kept, ...listed.map(lineOf), `and ${rest.join(", ")}`],
    told: listed,
  };
}

const lineOf = (change: VaultChange): string => fitContextLine(vaultNote([change]) ?? change.key);
