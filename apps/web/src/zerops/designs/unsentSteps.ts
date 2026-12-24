/**
 * What a person drew on a design and their Mate does not hold yet: their steps, kept in this
 * browser per design and seat until the Mate's answer names them (`took`), so a reload, a lost
 * link, a Mate's restart or a tab opened again tomorrow puts them on what the Mate shows and sends
 * them again, which is harmless (SAVES-OPS.md §6b). And the tab's own mark, the end of its seat.
 *
 * One interface (`UnsentSteps`); the panel keeps them under the signed-in account
 * (`accountUnsentSteps`), the test page in a store of its own.
 */
import { DesignOpStep, DesignFileName } from "@t3tools/contracts";
import type { OpStep } from "@t3tools/shared/design/ops";
import * as Schema from "effect/Schema";

import { writeBrowserStorage } from "../../lib/storage";
import { accountLocalStorage } from "../accountLifetime";
import { webLocks } from "../keptSessions";

// ── The tab's mark ──────────────────────────────────────────────────────────────────────────────

const MARK_KEY = "mate:design-tab";
const lockOf = (mark: string) => `mate:design-tab:${mark}`;
const freshMark = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");

/** The mark this tab stamps with once it is its own; null while the claim is under way. */
let mark: string | null = null;

/** Holds `mark`'s lock for as long as the tab lives. */
function hold(claimed: string) {
  void webLocks()?.request(lockOf(claimed), () => new Promise<never>(() => {}));
}

/**
 * Claims the tab's mark: the one `sessionStorage` kept (a reload keeps its seat and goes on with
 * its own steps), unless another tab holds it. A duplicated tab, and some restores, copy
 * `sessionStorage`: two tabs would stamp the same steps, so the second takes a new one. Without
 * Web Locks every load takes a new one.
 */
function claim() {
  if (typeof window === "undefined") return;
  const locks = webLocks();
  let kept: string | null = null;
  try {
    kept = window.sessionStorage.getItem(MARK_KEY);
  } catch {
    kept = null;
  }
  if (locks === undefined || kept === null) {
    takeFresh();
    return;
  }
  const wanted = kept;
  void locks.request(lockOf(wanted), { ifAvailable: true }, (lock) => {
    // Stamped already with a fresh one meanwhile: that stays.
    if (mark !== null) return undefined;
    if (lock === null) {
      takeFresh();
      return undefined;
    }
    mark = wanted;
    return new Promise<never>(() => {});
  });
}

function takeFresh() {
  const fresh = freshMark();
  mark = fresh;
  try {
    window.sessionStorage.setItem(MARK_KEY, fresh);
  } catch {
    // A tab that keeps nothing takes a new mark at its next load.
  }
  hold(fresh);
}

claim();

/**
 * The tab's mark, the end of every seat it stamps (`<the Mate's seat>.<mark>`). Asked before the
 * claim answered (it answers in a moment, long before a design is read), a new one is taken:
 * a step is never stamped with a mark another tab may hold.
 */
export function tabMark(): string {
  if (mark === null) takeFresh();
  return mark!;
}

// ── Unsent steps ────────────────────────────────────────────────────────────────────────────────

/** One design of one Mate, as its steps are kept: by the Mate's seat and the design's folder. */
export interface UnsentKey {
  readonly seat: string;
  readonly path: string;
}

/** A person's unsent steps of one design, kept until their Mate holds them. */
export interface UnsentSteps {
  /**
   * The steps kept of this design that no open tab answers for: this tab's own from before a
   * reload, and those of a tab closed before its Mate took them, of any seat of this Mate's.
   */
  readonly load: (key: UnsentKey) => Promise<ReadonlyArray<OpStep>>;
  /**
   * Keeps `steps` as one seat's unsent ones, in place of what it kept of that seat; none forgets
   * the seat. False when the browser could not keep them (full, or refused).
   */
  readonly keep: (key: UnsentKey, seat: string, steps: ReadonlyArray<OpStep>) => boolean;
}

const KeptSteps = Schema.Array(Schema.Struct({ ...DesignOpStep.fields, file: DesignFileName }));
const decodeKept = Schema.decodeUnknownOption(Schema.fromJsonString(KeptSteps));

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

/** A place to keep strings by key, and to list its keys. */
interface Shelf {
  readonly get: (key: string) => string | null;
  readonly set: (key: string, value: string) => boolean;
  readonly remove: (key: string) => void;
  readonly keys: () => ReadonlyArray<string>;
}

function unsentOn(shelf: Shelf): UnsentSteps {
  return {
    load: async (key) => {
      const seats = shelf.keys().flatMap((stored) => {
        const seat = seatOfKey(stored, key);
        return seat === null ? [] : [{ stored, seat }];
      });
      if (seats.length === 0) return [];
      // A seat whose tab is open is that tab's to send; its lock says it lives.
      const held = new Set(
        ((await webLocks()?.query())?.held ?? []).flatMap((lock) =>
          lock.name === undefined ? [] : [lock.name],
        ),
      );
      const own = tabMark();
      return seats.flatMap(({ stored, seat }) => {
        const ofTab = seat.slice(key.seat.length + 1);
        if (ofTab !== own && held.has(lockOf(ofTab))) return [];
        const raw = shelf.get(stored);
        if (raw === null) return [];
        const read = decodeKept(raw);
        // Unreadable: written by a build that no longer reads it, or broken; nothing to send.
        if (read._tag === "None") {
          shelf.remove(stored);
          return [];
        }
        return read.value;
      });
    },
    keep: (key, seat, steps) => {
      const stored = keyOf(key, seat);
      if (steps.length === 0) {
        shelf.remove(stored);
        return true;
      }
      try {
        return shelf.set(stored, JSON.stringify(steps));
      } catch {
        return false;
      }
    },
  };
}

/** Kept under the signed-in account, so another account in this browser never sends them. */
export const accountUnsentSteps: UnsentSteps = unsentOn({
  get: (key) => accountLocalStorage.getItem(key),
  set: (key, value) => accountLocalStorage.setItem(key, value),
  remove: (key) => accountLocalStorage.removeItem(key),
  keys: () => accountLocalStorage.keys(),
});

/** Kept in this browser under `prefix`: a test page's own people, each by their own prefix. */
export function browserUnsentSteps(prefix: string): UnsentSteps {
  const storage = () => window.localStorage;
  return unsentOn({
    get: (key) => storage().getItem(`${prefix}${key}`),
    set: (key, value) => writeBrowserStorage(storage(), `${prefix}${key}`, value),
    remove: (key) => storage().removeItem(`${prefix}${key}`),
    keys: () => {
      const found: string[] = [];
      for (let index = 0; index < storage().length; index += 1) {
        const key = storage().key(index);
        if (key?.startsWith(prefix)) found.push(key.slice(prefix.length));
      }
      return found;
    },
  });
}
