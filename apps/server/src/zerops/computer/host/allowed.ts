// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * What the person lets the Mate do on this computer, and for how long: one file, which is the state itself
 * and is read before each act. `files`: only exchange files in the Mate's folder, nothing runs. `programs`:
 * what the person's own account can, by a yes only Return in this computer's terminal says. `before`:
 * connected before anyone was asked, so it goes on as it was.
 *
 * Every change replaces it whole by one rename, so a Return is saved whole or changed nothing. What cannot
 * be read is the least and lends nothing. Less holds in memory at once; where the disk refuses it, the next
 * start begins stopped (`stop.ts`). Left over: a disk that refuses both files, and a restart before either
 * gives way. A Return in the terminal between this program's read and its rename is lost to it: two lines
 * of code apart.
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
  waitsFromBefore,
  wordsOf,
  yesOf,
} from "./before.ts";
import { beginNote, type Loan, loanOf, makeLoan } from "./loan.ts";
import { makeNextStart, type NextStart } from "./stop.ts";

export interface Allowed extends Rights {
  /** Nothing where it cannot be read: over. `before`: always, for nobody was asked for how long yet. */
  readonly loan?: Loan | "before" | undefined;
}
/** Files alone, and not lent. */
export const NOTHING: Allowed = { ...LEAST, loan: undefined };

const fileOf = (root: string) => NodePath.join(root, "allowed.json");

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
/** Whether the program that started here last goes by it. */
export const goesByIt = (root: string): boolean => startIn(root).goesByIt;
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
    const { level, apps, yes, loan, asksMac, at } = JSON.parse(words);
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
      asksMac: asksMac === true || undefined,
      loan: loan === "before" ? loan : loanOf(loan),
    };
  } catch {
    return undefined;
  }
};

/** What this computer allows, as its disk says it. */
export const allowedIn = (root: string): Allowed => {
  const words = wordsOf(fileOf(root));
  if (words === undefined) {
    const before = rightsBefore(root);
    return before === undefined ? NOTHING : { ...before, loan: "before" };
  }
  const said = saidIn(words);
  if (said === undefined || olderSince(root, said.at)) return NOTHING;
  const { at, ...allowed } = said;
  return allowed;
};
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

/** Puts it in place of what held, whole, or throws and nothing changed. */
export const save = (root: string, next: Allowed): void => {
  const file = fileOf(root);
  NodeFS.writeFileSync(`${file}.new`, JSON.stringify({ ...next, at: Date.now() }), {
    mode: 0o600,
    flush: true,
  });
  const { loan } = next;
  const anew =
    typeof loan === "object" && loan.kind === "work" && !same(loan, allowedIn(root).loan);
  const takeBack = anew ? beginNote(root, loan.at) : undefined;
  try {
    NodeFS.renameSync(`${file}.new`, file);
  } catch (error) {
    takeBack?.();
    throw error;
  }
  // Windows opens no folder; its file system writes a rename down by itself.
  if (NodePath.sep === "/") tried(() => flush(root));
  endBefore(root);
};
/** Before a connection begins anew: nothing of the one before it. */
export const dropAllowed = (root: string): void =>
  tried(() => NodeFS.rmSync(fileOf(root), { force: true }));

/** The program's own hold on it. */
export const makeAllowed = (
  root: string,
  nextStart: Pick<NextStart, "lacks"> = makeNextStart(root),
) => {
  /** Less than the disk took, while the disk says what it said then: a Return since is newer. */
  let held: { readonly state: Allowed; readonly instead: string | undefined } | undefined;
  const free = () => {
    held = undefined;
    nextStart.lacks("less", false);
  };
  const now = (): Allowed => {
    if (held !== undefined && wordsOf(fileOf(root)) !== held.instead) free();
    return held?.state ?? allowedIn(root);
  };
  const settle = (): boolean => {
    const state = now();
    if (held === undefined) return true;
    try {
      save(root, state);
      free();
      return true;
    } catch (error) {
      console.error(error);
      nextStart.lacks("less", true);
      return false;
    }
  };
  const less = (change: Partial<Allowed>): boolean => {
    const instead = wordsOf(fileOf(root));
    const before = now();
    const state = { ...before, ...change };
    if (same(state, before)) return held === undefined;
    held = { state, instead };
    return settle();
  };
  const more = (change: Partial<Allowed>): boolean => {
    try {
      save(root, { ...now(), ...change });
      free();
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  const words = wordsOf(fileOf(root));
  if (words !== undefined) {
    // Said by this program from now on: its own start is the newest again and would hide the older one's.
    const said = saidIn(words);
    if (said !== undefined && olderSince(root, said.at)) {
      held = { state: NOTHING, instead: words };
      settle();
    }
    endBefore(root);
  } else if (waitsFromBefore(root)) more({});
  return {
    now,
    /** Holds from now on; says whether the next start knows it too. */
    less,
    /** Only where the disk took it. */
    more,
    /** From always to this work, and never longer nor anew. */
    shorten: (at: number): boolean => {
      const { loan } = now();
      const always = loan === "before" ? "" : loan?.kind === "always" ? loan.by : undefined;
      if (always !== undefined) return less({ loan: { kind: "work", by: always, at } });
      return held === undefined || same(loan, allowedIn(root).loan);
    },
    /** Tries the disk again. */
    settle,
    /** What of the person's no the disk does not know yet. */
    unkept: (): { readonly level: boolean; readonly apps: boolean } | undefined => {
      const state = now();
      if (held === undefined) return undefined;
      const kept = allowedIn(root);
      return { level: kept.level !== state.level, apps: kept.apps && !state.apps };
    },
  };
};
export type AllowedHere = ReturnType<typeof makeAllowed>;
