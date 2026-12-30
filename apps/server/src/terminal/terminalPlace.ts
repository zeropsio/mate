/**
 * terminalPlace — whose a stored terminal output is, said by its file's name: `<whose>~<terminal>.log`
 * in the terminal logs directory. It is the person's who opened the terminal, so an open reads its
 * caller's own and nobody else's. A name without `~` is from before outputs carried one: whose it was
 * cannot be known, so no open reads it. Neither part can hold a `~` itself.
 *
 * @module terminalPlace
 */
import type { ZeropsUserId } from "@t3tools/contracts";
import * as Base64Url from "effect/encoding/Base64Url";

/** A person's; `null` for a terminal the server opened itself, which no person's open reads. */
export type TerminalPerson = ZeropsUserId | null;

const SERVER = "server";

const placeOf = (person: TerminalPerson): string =>
  person === null ? SERVER : `of-${Base64Url.encode(person)}`;

export const placedName = (person: TerminalPerson, name: string): string =>
  `${placeOf(person)}~${name}`;

/** The terminal's part of a stored name. */
export const terminalPart = (stored: string): string => stored.slice(stored.indexOf("~") + 1);

/** Whether a stored output is another person's: neither this one's, the server's own nor unnamed. */
export const isAnothers = (stored: string, person: ZeropsUserId): boolean =>
  stored.includes("~") &&
  !stored.startsWith(placedName(person, "")) &&
  !stored.startsWith(placedName(null, ""));
