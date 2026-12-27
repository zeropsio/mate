/**
 * What a person drew on a design and their Mate does not hold yet: their steps, kept in this
 * browser per design and seat until the Mate's answer names them (`took`), so a reload, a lost
 * link, a Mate's restart or a tab opened again tomorrow puts them on what the Mate shows and sends
 * them again, which is harmless (SAVES-OPS.md §6b). And each canvas's own mark, the end of its seat.
 *
 * Kept under the signed-in account, so another account in this browser never sends them.
 */
import { DesignOpStep, DesignFileName } from "@t3tools/contracts";
import type { OpStep } from "@t3tools/shared/design/ops";
import * as Schema from "effect/Schema";

import { storedValue } from "../../lib/storedState";
import { accountLocalStorage } from "../accountLifetime";
import { webLocks } from "../keptSessions";

// ── A canvas's mark ─────────────────────────────────────────────────────────────────────────────

const lockOf = (mark: string) => `mate:design-seat:${mark}`;
/** The marks this page holds: never claimed twice. */
const held = new Set<string>();
/** The marks this page let go: free, though their lock may not be let go yet. */
const freed = new Set<string>();

/**
 * A new mark for a canvas, the end of its seat (`<the Mate's seat>.<mark>`), held by a Web Lock
 * until `release` (the canvas goes) or the page does: no other canvas, tab or duplicated tab ever
 * stamps with it, and a mark nobody holds is a gone canvas's, whose unsent steps another canvas
 * of the person's sends.
 */
function claimMark(): { readonly mark: string; readonly release: () => void } {
  let mark: string;
  do mark = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  while (held.has(mark));
  held.add(mark);
  let release = () => {};
  const holding = new Promise<void>((done) => {
    release = done;
  });
  void webLocks()?.request(lockOf(mark), () => holding);
  return {
    mark,
    release: () => {
      held.delete(mark);
      freed.add(mark);
      release();
    },
  };
}

// ── Unsent steps ────────────────────────────────────────────────────────────────────────────────

/** One design of one Mate, as its steps are kept: by the Mate's seat and the design's folder. */
export interface UnsentKey {
  readonly seat: string;
  readonly path: string;
}

/** One step of a person's on one file, as it is kept and as it goes over the room. */
export const StepOnFile = Schema.Struct({ ...DesignOpStep.fields, file: DesignFileName });
const KeptSteps = Schema.Array(StepOnFile);

const PREFIX = "design-steps:";
const keyOf = (key: UnsentKey, seat: string) =>
  `${PREFIX}${encodeURIComponent(JSON.stringify([key.path, seat]))}`;
const seatOfKey = (stored: string, key: UnsentKey): string | null => {
  if (!stored.startsWith(PREFIX)) return null;
  try {
    const [path, seat] = JSON.parse(decodeURIComponent(stored.slice(PREFIX.length))) as [
      unknown,
      unknown,
    ];
    return path === key.path && typeof seat === "string" && seat.startsWith(`${key.seat}.`)
      ? seat
      : null;
  } catch {
    return null;
  }
};

/** One seat's kept steps, read and written through the account's own storage. */
const shelfOf = (stored: string) => storedValue(stored, KeptSteps, []);

/**
 * What a canvas keeps of a person's unsent steps, under the signed-in account, and the mark it
 * stamps them with: handed to the canvas by the design's read (`DesignRead.unsent`).
 */
export const accountUnsentSteps = {
  claimMark,
  /**
   * The steps kept of this design that no open canvas answers for: those of a page closed (a
   * reload too) before its Mate took them, of any seat of this Mate's.
   */
  load: async (key: UnsentKey): Promise<ReadonlyArray<OpStep>> => {
    const seats = accountLocalStorage.keys().flatMap((stored) => {
      const seat = seatOfKey(stored, key);
      return seat === null ? [] : [{ stored, seat }];
    });
    if (seats.length === 0) return [];
    // A seat whose canvas is open is that canvas's to send; its lock says it lives.
    const locked = new Set(
      ((await webLocks()?.query())?.held ?? []).flatMap((lock) =>
        lock.name === undefined ? [] : [lock.name],
      ),
    );
    return seats.flatMap(({ stored, seat }) => {
      const mark = seat.slice(key.seat.length + 1);
      const lives = held.has(mark) || (locked.has(lockOf(mark)) && !freed.has(mark));
      return lives ? [] : shelfOf(stored).read();
    });
  },
  /**
   * Keeps `steps` as one seat's unsent ones, in place of what it kept of that seat; none forgets
   * the seat. False when the browser could not keep them (full, refused, or no account open).
   */
  keep: (key: UnsentKey, seat: string, steps: ReadonlyArray<OpStep>): boolean => {
    const stored = keyOf(key, seat);
    if (steps.length === 0) {
      accountLocalStorage.removeItem(stored);
      return true;
    }
    try {
      return accountLocalStorage.setItem(stored, JSON.stringify(steps));
    } catch {
      return false;
    }
  },
};
