// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * What the person lets the Mate do on this computer, and for how long: one file, which is the whole state.
 * `files`: only exchange files in the Mate's folder, nothing runs. `programs`: what the person's own
 * account can, by a yes only Return in this computer's terminal says. `before`: connected before anyone was
 * asked, so it goes on as it was.
 *
 * One writes at a time. The program reads it at its start and from then on alone writes it, whole, from what
 * it holds in memory. A line in the terminal ends the program for sure before it reads and writes
 * (`line.ts`). Every change is one rename, so it is saved whole or changed nothing. What cannot be read is
 * the least and lends nothing. Less holds in memory at once; where the disk refuses it, what it said before
 * is emptied and marked as not holding, two files so that one held by another program is not enough to
 * bring it back, and the next start begins stopped (`stop.ts`). Left over: a disk that refuses all of
 * them, and a restart before any gives way.
 *
 * @module computer/host/allowed
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLoan } from "@t3tools/contracts";

import {
  endBefore,
  LEAST,
  type Rights,
  rightsBefore,
  unsay,
  waitsFromBefore,
  wordsOf,
  yesOf,
} from "./before.ts";
import { type Loan, loanOf, makeLoan } from "./loan.ts";
import { makeNextStart, type NextStart } from "./stop.ts";

export interface Allowed extends Rights {
  readonly keepOpen?: boolean | undefined;
  /** Nothing where it cannot be read: over. `before`: always, for nobody was asked for how long yet. */
  readonly loan?: Loan | "before" | undefined;
}
/** Files alone, and not lent. */
export const NOTHING: Allowed = { ...LEAST, loan: undefined, keepOpen: undefined };

const fileOf = (root: string) => NodePath.join(root, "allowed.json");
/** There, and empty, while `allowed.json` lacks the last change: whatever it still says does not hold. */
const lacksFile = (root: string) => NodePath.join(root, "allowed.lacks");
const wordsIn = (root: string): string | undefined =>
  NodeFS.existsSync(lacksFile(root)) ? "" : wordsOf(fileOf(root));

/**
 * There once a Mate could run programs here: what those left on the computer may go on, whatever it is
 * allowed now, so nobody is told that nothing of it runs.
 */
const ranFile = (root: string) => NodePath.join(root, "programs-ran");
export const ranIn = (root: string): boolean => NodeFS.existsSync(ranFile(root));
export const noteRan = (root: string): void => {
  try {
    if (!ranIn(root)) NodeFS.writeFileSync(ranFile(root), "");
  } catch (error) {
    console.error(error);
  }
};

/** What a program that goes by `allowed.json` adds to its `run.pid`. */
export const GOES_BY_IT = "allowed";
const startIn = (root: string) => {
  const [, since = "0", mark] = (wordsOf(NodePath.join(root, "run.pid")) ?? "").trim().split(" ");
  return { since: Number(since), goesByIt: mark === GOES_BY_IT };
};
/**
 * Whether an older connector started here since this was said. Its person could only take away there, in
 * files this program does not read, so what was said before it no longer holds.
 */
const olderSince = (root: string, at: number): boolean => {
  const start = startIn(root);
  return !start.goesByIt && start.since > at;
};

const saidIn = (words: string): (Allowed & { readonly at: number }) | undefined => {
  try {
    const { level, apps, yes, loan, asksMac, keepOpen, at } = JSON.parse(words);
    const said = yesOf(yes);
    if (typeof at !== "number") return undefined;
    if (level !== "files" && level !== "before" && (level !== "programs" || said === undefined)) {
      return undefined;
    }
    return {
      at,
      level,
      apps: level !== "files" && apps === true,
      yes: said,
      keepOpen: keepOpen === true || undefined,
      asksMac: asksMac === true || undefined,
      loan: loan === "before" ? loan : loanOf(loan),
    };
  } catch {
    return undefined;
  }
};

/** What this computer allows, as its disk says it. */
export const allowedIn = (root: string): Allowed => {
  const words = wordsIn(root);
  if (words === undefined) {
    const before = rightsBefore(root);
    return before === undefined ? NOTHING : { ...before, loan: "before" };
  }
  const said = saidIn(words);
  if (said === undefined || olderSince(root, said.at)) return NOTHING;
  const { at: _at, ...allowed } = said;
  return allowed;
};
/** Whether the last change here could not be saved, so that nobody knows it any more. */
export const unsavedIn = (root: string): boolean => wordsIn(root) === "";
/** For how long, as anyone but the program itself sees it. */
export const loanIn = (root: string): ZeropsComputerLoan =>
  makeLoan(root, { said: () => allowedIn(root).loan, notes: false }).now();

/** Through to the disk: a power cut right after brings nothing back. */
const flush = (path: string) => {
  const opened = NodeFS.openSync(path, "r");
  try {
    NodeFS.fsyncSync(opened);
  } finally {
    NodeFS.closeSync(opened);
  }
};
const tried = (step: () => void) => {
  try {
    step();
  } catch (error) {
    console.error(error);
  }
};
const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/** Puts it in place of what held, whole, or throws and nothing more is allowed. */
export const save = (root: string, next: Allowed): void => {
  const file = fileOf(root);
  NodeFS.writeFileSync(`${file}.new`, JSON.stringify({ ...next, at: Date.now() }), {
    mode: 0o600,
    flush: true,
  });
  NodeFS.renameSync(`${file}.new`, file);
  NodeFS.rmSync(lacksFile(root), { force: true });
  // Windows opens no folder; its file system writes a rename down by itself.
  if (NodePath.sep === "/") tried(() => flush(root));
  endBefore(root);
};
/** Before a connection begins anew: nothing of the one before it. */
export const dropAllowed = (root: string): void =>
  tried(() => {
    for (const file of [fileOf(root), lacksFile(root)]) NodeFS.rmSync(file, { force: true });
  });

/** The program's own hold on it: read once, here, and written by nobody else until it ends. */
export const makeAllowed = (
  root: string,
  nextStart: Pick<NextStart, "lacks"> = makeNextStart(root),
) => {
  const words = wordsIn(root);
  const said = words === undefined ? undefined : saidIn(words);
  const older = said !== undefined && olderSince(root, said.at);
  let state = allowedIn(root);
  /** What the disk says; nothing where nobody knows that. */
  let kept = words === undefined || (said !== undefined && !older) ? state : undefined;
  /** Less than the disk took. */
  let lacks = false;
  const keep = (next: Allowed): boolean => {
    try {
      save(root, next);
    } catch (error) {
      console.error(error);
      return false;
    }
    state = kept = next;
    lacks = false;
    nextStart.lacks("less", false);
    return true;
  };
  const settle = (): boolean => {
    if (!lacks || keep(state)) return true;
    unsay(lacksFile(root));
    unsay(fileOf(root));
    nextStart.lacks("less", true);
    return false;
  };
  const less = (change: Partial<Allowed>): boolean => {
    state = { ...state, ...change };
    lacks ||= !same(state, kept);
    return settle();
  };
  return {
    /**
     * Whether the disk still says what was read here: asked once this start is written down (`run.pid`),
     * for a line that wrote before that did not know of it.
     */
    stands: () => wordsIn(root) === words,
    /**
     * An older connector ran here since: its start is the newest until this is saved, so that the next one
     * knows of it too.
     */
    older: () => older && kept === undefined,
    /** What this start itself has to write, once it alone may. */
    begin: () => {
      if (older) less(NOTHING);
      if (words !== undefined) endBefore(root);
      else if (waitsFromBefore(root)) keep(state);
    },
    now: (): Allowed => state,
    /** Holds from now on; says whether the next start knows it too. */
    less,
    /** Only where the disk took it. */
    more: (change: Partial<Allowed>): boolean => keep({ ...state, ...change }),
    /** From always to this work, and never longer nor anew. */
    shorten: (at: number): boolean => {
      const { loan } = state;
      const always = loan === "before" ? "" : loan?.kind === "always" ? loan.by : undefined;
      return less({
        keepOpen: undefined,
        ...(always === undefined ? {} : { loan: { kind: "work", by: always, at } }),
      });
    },
    /** Tries the disk again. */
    settle,
    /** This start found that the last change here was never saved, and nobody said anything since. */
    lost: () => words === "" && kept === undefined,
    /** What of the person's no the disk does not know yet. */
    unkept: (): { readonly level: boolean; readonly apps: boolean } | undefined =>
      lacks
        ? { level: kept?.level !== state.level, apps: kept?.apps !== false && !state.apps }
        : undefined,
  };
};
export type AllowedHere = ReturnType<typeof makeAllowed>;
