// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
/**
 * What the person lets the Mate do on this computer, read from its disk before each act. `files`: only
 * exchange files in the Mate's folder, nothing runs. `programs`: what the person's own account can, by
 * the yes in `programs-allowed`, which only Return in this computer's terminal writes. `before`:
 * connected before anyone was asked, so it goes on as it was. No file is no yes, so a full disk still
 * takes a no, and whatever cannot be read is the least of them.
 *
 * One Return is one file (`chosen.json`): the level, the apps and for how long. The start that takes it
 * first takes away, then gives, and lends last; what is not whole lends nothing.
 *
 * @module computer/host/level
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLevel, ZeropsComputerLoan } from "@t3tools/contracts";

import { asksHowLong, endLoan, lend, type Loan, loanOf, makeLoan } from "./loan.ts";
import { readSettings, writeSettings } from "./settings.ts";

/** Who said yes, by their name on this computer, and when. */
export interface Yes {
  readonly by: string;
  readonly at: number;
}

const fileOf = (root: string) => NodePath.join(root, "programs-allowed");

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

const wordsIn = (root: string): string | undefined => {
  try {
    return NodeFS.readFileSync(fileOf(root), "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "";
  }
};

const yesOf = (words: string | undefined): Yes | undefined => {
  try {
    const { by, at } = JSON.parse(words ?? "") as Partial<Yes>;
    return typeof by === "string" && typeof at === "number" ? { by, at } : undefined;
  } catch {
    return undefined;
  }
};

const asked = (root: string): boolean => {
  try {
    return readSettings(root).levels === true;
  } catch {
    return true;
  }
};

/** What the next start takes it for. */
export const levelIn = (root: string): ZeropsComputerLevel => {
  const words = wordsIn(root);
  if (yesOf(words) !== undefined) return "programs";
  return words !== undefined || asked(root) ? "files" : "before";
};

/** From now on this computer asks its person. First of all writes: cut short here, it is the least. */
export const askFromNowOn = (root: string): void => {
  const settings = readSettings(root);
  if (settings.levels !== true) writeSettings(root, { ...settings, levels: true });
};

/** Keeps the yes said in this computer's terminal, whole or not at all. */
export const keepYes = (root: string, yes: Yes): void => {
  // Where the disk has no room for it, a computer from before stays as it was.
  NodeFS.writeFileSync(`${fileOf(root)}.new`, JSON.stringify(yes), { mode: 0o600 });
  askFromNowOn(root);
  NodeFS.renameSync(`${fileOf(root)}.new`, fileOf(root));
};

/** Takes the yes off the disk. */
export const dropYes = (root: string): void => {
  NodeFS.rmSync(fileOf(root), { force: true });
  askFromNowOn(root);
};

export const makeLevel = (root: string) => {
  /** The yes the person took back while the disk still has it; one said later is another. */
  let taken: { readonly words: string | undefined } | undefined;
  const holds = () => taken !== undefined && wordsIn(root) === taken.words;
  /** Tries the disk again; the no holds in memory until it takes it. */
  const settle = () => {
    if (!holds()) taken = undefined;
    if (taken === undefined) return;
    try {
      dropYes(root);
    } catch (error) {
      console.error(error);
    }
    if (levelIn(root) === "files") taken = undefined;
  };
  const waiting = makeWaiting(root);
  return {
    waiting,
    now: (): ZeropsComputerLevel => (holds() ? "files" : levelIn(root)),
    yes: (): Yes | undefined => (holds() ? undefined : yesOf(wordsIn(root))),
    /** The person's no holds, but the next start would not know it. */
    unkept: () => holds() || waiting.unkept(),
    lower: () => {
      taken = { words: wordsIn(root) };
      settle();
      waiting.refuse();
    },
    /**
     * A later word on for how long: what a line left with one of its own is never lent. Less of it holds
     * at once.
     */
    passOver: () => {
      const left = readChosen(root);
      if (left === undefined || !replacesLoan(root, left)) return;
      if (left.level === "files") {
        taken = { words: wordsIn(root) };
        settle();
      }
      waiting.refuse(true);
    },
    settle: () => {
      settle();
      waiting.settle();
    },
  };
};
export type Level = ReturnType<typeof makeLevel>;

/**
 * What the person chose with the line they pasted, left for the next start of the program: the one that
 * runs meanwhile keeps files of its own, so only the program ever writes them.
 */
export interface Chosen {
  readonly level: "files" | "programs";
  readonly apps: boolean;
  /** Said with Return just now; absent where nothing more was chosen than before. */
  readonly yes?: Yes;
}
/** What was chosen, with the yes just said in the terminal: only programs take one, less needs none. */
export const saidYes = (chosen: Chosen, yes: Yes): Chosen =>
  chosen.level === "programs" ? { ...chosen, yes } : chosen;
const chosenFile = (root: string) => NodePath.join(root, "chosen.json");

/** What one Return left: without a level where only for how long was said, without a loan where only what. */
type Left = Partial<Chosen> & { readonly loan?: Loan | undefined };

/** Leaves it, or nothing, in place of what a line before left. */
export const leaveChosen = (root: string, chosen: Left | undefined): void => {
  // One left before never outlives this one, also where the disk has no room for it.
  drop(root);
  if (chosen === undefined) return;
  NodeFS.writeFileSync(`${chosenFile(root)}.new`, JSON.stringify(chosen), { mode: 0o600 });
  NodeFS.renameSync(`${chosenFile(root)}.new`, chosenFile(root));
};

const LEAST = { level: "files", apps: false, unread: true } as const;
const readChosen = (root: string): (Left & { readonly unread?: boolean }) | undefined => {
  if (!NodeFS.existsSync(chosenFile(root))) return undefined;
  try {
    const { level, apps, yes, loan } = JSON.parse(NodeFS.readFileSync(chosenFile(root), "utf8"));
    const lends = loan === undefined ? undefined : loanOf(JSON.stringify(loan));
    if (loan !== undefined && lends === undefined) return LEAST;
    if (level === undefined && lends !== undefined) return { loan: lends };
    if (level === "files") return { level, apps: false, loan: lends };
    if (level !== "programs") return LEAST;
    const said = yesOf(JSON.stringify(yes ?? null));
    return {
      level,
      apps: apps === true,
      loan: lends,
      ...(said === undefined ? {} : { yes: said }),
    };
  } catch {
    // As with everything that cannot be read.
    return LEAST;
  }
};
/** Whether the loan before it ends with it. One from before loans said nothing of them. */
const replacesLoan = (root: string, left: NonNullable<ReturnType<typeof readChosen>>): boolean =>
  left.loan !== undefined ||
  (left.unread === true && (waitingWords(root) === "" || asksHowLong(root)));

/** Leaves an empty one, which every start takes for the least and no loan, and ends the loan before it. */
const close = (root: string) => {
  try {
    NodeFS.writeFileSync(chosenFile(root), "", { mode: 0o600 });
  } finally {
    endLoan(root);
  }
};
/** Takes off what waits: where it was to replace a loan, nothing is lent after it. */
const drop = (root: string) => {
  const left = readChosen(root);
  // Whether it could be emptied is no matter where it goes at once; whether the loan ended is.
  if (left !== undefined && replacesLoan(root, left) && !tried(() => close(root))) endLoan(root);
  NodeFS.rmSync(chosenFile(root), { force: true });
};

/** What a line pasted here finds; where one still waits, nothing is lent. */
export const loanIn = (root: string): ZeropsComputerLoan => {
  const left = readChosen(root);
  const lost = left !== undefined && replacesLoan(root, left);
  return makeLoan(root, { notes: false, lost }).now();
};

/** Whether what a line chose still waits for the start that takes it. */
export const choiceWaits = (root: string): boolean => NodeFS.existsSync(chosenFile(root));

/** Whether what was chosen still waits, or its yes was not kept. */
export const chosenLost = (root: string, chosen: Chosen | undefined): boolean =>
  choiceWaits(root) || (chosen?.yes !== undefined && yesOf(wordsIn(root))?.at !== chosen.yes.at);

const waitingWords = (root: string): string | undefined => {
  try {
    return NodeFS.readFileSync(chosenFile(root), "utf8");
  } catch {
    return undefined;
  }
};

/**
 * A yes that no start has taken yet, which every no of the person's ends too. What the disk refuses is
 * tried again; one left meanwhile is another, and stays.
 */
export const makeWaiting = (root: string) => {
  let refused: string | undefined;
  const settle = () => {
    if (refused === undefined) return;
    try {
      const words = waitingWords(root);
      // Emptied by the try before.
      if (words === refused || words === "") drop(root);
      refused = undefined;
    } catch (error) {
      console.error(error);
    }
  };
  return {
    /** `any`: also one that says no more than for how long, or less. */
    refuse: (any = false) => {
      if (any || readChosen(root)?.yes !== undefined) refused = waitingWords(root);
      settle();
    },
    settle,
    /** The next start could still take it. */
    unkept: () => refused !== undefined,
  };
};

const tried = (step: () => void): boolean => {
  try {
    step();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
};

/**
 * Takes what was chosen over: first the loan before it and all it takes away, then what it gives, and it
 * lends last, where all before it held. Less is tried until it holds; more has this one try, so that
 * none comes up after a later no. Says whether the person just allowed apps,
 * which macOS then has to be asked for, and whether for how long was lost: then nothing is lent.
 */
export const takeChosen = (
  root: string,
  level: Level,
  allowed: {
    readonly now: () => boolean;
    readonly set: (apps: boolean) => void;
    readonly unkept: () => boolean;
  },
): { readonly asksMac: boolean; readonly lost: boolean } => {
  const left = readChosen(root);
  const replaces = left !== undefined && replacesLoan(root, left);
  const closed = !replaces || tried(() => close(root));
  // Ahead of a lowering: written then, a full disk could lose it.
  if (level.now() !== "files") noteRan(root);
  if (left?.level === "files") level.lower();
  if (left?.level !== undefined && !left.apps && allowed.now()) allowed.set(false);
  if (!closed) level.waiting.refuse(true);
  const { yes } = left ?? {};
  const gives =
    yes !== undefined && closed && !level.waiting.unkept() && tried(() => keepYes(root, yes));
  // Apps are a part of programs: alone they allow nothing, and an old yes never comes back with them.
  const before = allowed.now();
  const apps = level.now() !== "files" && (before || (gives && left?.apps === true));
  if (apps !== before) allowed.set(apps);
  if (level.now() !== "files") noteRan(root);
  const taken =
    closed &&
    !level.unkept() &&
    !allowed.unkept() &&
    tried(() => NodeFS.rmSync(chosenFile(root), { force: true }));
  const { loan } = left ?? {};
  const lent =
    loan !== undefined && taken && gives === (yes !== undefined) && tried(() => lend(root, loan));
  return { asksMac: apps && !before, lost: replaces && !lent };
};
