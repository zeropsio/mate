// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
/**
 * What the person lets the Mate do on this computer, read from its disk before each act. `files`: only
 * exchange files in the Mate's folder, nothing runs. `programs`: what the person's own account can, by
 * the yes in `programs-allowed`, which only Return in this computer's terminal writes. `lend`: a closed
 * space with nothing of theirs (`lend.ts`), by a yes of its own file, so a program from before it takes
 * it for files only. `before`:
 * connected before anyone was asked, so it goes on as it was. No file is no yes, so a full disk still
 * takes a no, and whatever cannot be read is the least of them.
 *
 * @module computer/host/level
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLevel } from "@t3tools/contracts";

import { readSettings, writeSettings } from "./settings.ts";

/** Who said yes, by their name on this computer, and when. */
export interface Yes {
  readonly by: string;
  readonly at: number;
}

const fileOf = (root: string) => NodePath.join(root, "programs-allowed");
const lentFile = (root: string) => NodePath.join(root, "space-lent");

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

const wordsIn = (root: string, file = fileOf): string | undefined => {
  try {
    return NodeFS.readFileSync(file(root), "utf8");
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
  if (yesOf(wordsIn(root, lentFile)) !== undefined) return "lend";
  if (yesOf(words) !== undefined) return "programs";
  return words !== undefined || asked(root) ? "files" : "before";
};

/** From now on this computer asks its person. First of all writes: cut short here, it is the least. */
export const askFromNowOn = (root: string): void => {
  const settings = readSettings(root);
  if (settings.levels !== true) writeSettings(root, { ...settings, levels: true });
};

/** Keeps the yes said in this computer's terminal, whole or not at all. */
export const keepYes = (root: string, yes: Yes, level: "lend" | "programs" = "programs"): void => {
  const [file, other] = level === "lend" ? [lentFile, fileOf] : [fileOf, lentFile];
  // Where the disk has no room for it, a computer from before stays as it was.
  NodeFS.writeFileSync(`${file(root)}.new`, JSON.stringify(yes), { mode: 0o600 });
  askFromNowOn(root);
  NodeFS.rmSync(other(root), { force: true });
  NodeFS.renameSync(`${file(root)}.new`, file(root));
};

/** Takes the yes off the disk. */
export const dropYes = (root: string): void => {
  NodeFS.rmSync(fileOf(root), { force: true });
  NodeFS.rmSync(lentFile(root), { force: true });
  askFromNowOn(root);
};

export const makeLevel = (root: string) => {
  /** The yes the person took back while the disk still has it; one said later is another. */
  let taken: { readonly words: string } | undefined;
  const both = () => JSON.stringify([wordsIn(root), wordsIn(root, lentFile)]);
  const holds = () => taken !== undefined && both() === taken.words;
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
    yes: (): Yes | undefined =>
      holds() ? undefined : (yesOf(wordsIn(root, lentFile)) ?? yesOf(wordsIn(root))),
    /** The person's no holds, but the next start would not know it. */
    unkept: () => holds() || waiting.unkept(),
    lower: () => {
      taken = { words: both() };
      settle();
      waiting.refuse();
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
  readonly level: "files" | "lend" | "programs";
  readonly apps: boolean;
  /** Said with Return just now; absent where nothing more was chosen than before. */
  readonly yes?: Yes;
}
/** What was chosen, with the yes just said in the terminal: what runs something takes one, less needs none. */
export const saidYes = (chosen: Chosen, yes: Yes): Chosen =>
  chosen.level === "files" ? chosen : { ...chosen, yes };
const chosenFile = (root: string) => NodePath.join(root, "chosen.json");

/** Leaves it, or nothing, in place of what a line before left. */
export const leaveChosen = (root: string, chosen: Chosen | undefined): void => {
  // One left before never outlives this one, also where the disk has no room for it.
  NodeFS.rmSync(chosenFile(root), { force: true });
  if (chosen === undefined) return;
  NodeFS.writeFileSync(`${chosenFile(root)}.new`, JSON.stringify(chosen), { mode: 0o600 });
  NodeFS.renameSync(`${chosenFile(root)}.new`, chosenFile(root));
};

const LEAST: Chosen = { level: "files", apps: false };
const readChosen = (root: string): Chosen | undefined => {
  if (!NodeFS.existsSync(chosenFile(root))) return undefined;
  try {
    const { level, apps, yes } = JSON.parse(NodeFS.readFileSync(chosenFile(root), "utf8"));
    if (level !== "programs" && level !== "lend") return LEAST;
    const said = yesOf(JSON.stringify(yes ?? null));
    return {
      level,
      apps: apps === true && level === "programs",
      ...(said === undefined ? {} : { yes: said }),
    };
  } catch {
    // As with everything that cannot be read.
    return LEAST;
  }
};

/** Whether what a line chose still waits for the start that takes it. */
export const choiceWaits = (root: string): boolean => NodeFS.existsSync(chosenFile(root));

/** Whether what was chosen still waits, or its yes was not kept. */
export const chosenLost = (root: string, chosen: Chosen | undefined): boolean =>
  choiceWaits(root) ||
  (chosen?.yes !== undefined &&
    yesOf(wordsIn(root, chosen.level === "lend" ? lentFile : fileOf))?.at !== chosen.yes.at);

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
      if (waitingWords(root) === refused) NodeFS.rmSync(chosenFile(root), { force: true });
      refused = undefined;
    } catch (error) {
      console.error(error);
    }
  };
  return {
    refuse: () => {
      if (readChosen(root)?.yes !== undefined) refused = waitingWords(root);
      settle();
    },
    settle,
    /** The next start could still take it. */
    unkept: () => refused !== undefined,
  };
};

/**
 * Takes what was chosen over. Less is tried until it holds; more has this one try, taken off the disk
 * first, so that none comes up after a later no. Says whether the person just allowed apps, which macOS
 * then has to be asked for.
 */
export const takeChosen = (
  root: string,
  level: Level,
  allowed: { readonly now: () => boolean; readonly set: (apps: boolean) => void },
): boolean => {
  let chosen = readChosen(root);
  // Ahead of a lowering: written then, a full disk could lose it.
  if (level.now() !== "files") noteRan(root);
  if (chosen?.level === "files") level.lower();
  if (chosen?.yes !== undefined) {
    level.waiting.refuse();
    try {
      if (level.waiting.unkept()) chosen = undefined;
      else keepYes(root, chosen.yes, chosen.level === "lend" ? "lend" : "programs");
    } catch (error) {
      console.error(error);
      chosen = undefined;
    }
  }
  // Apps are a part of programs: alone they allow nothing, and an old yes never comes back with them.
  const before = allowed.now();
  const wants = chosen === undefined ? before : chosen.apps && (before || chosen.yes !== undefined);
  const apps = level.now() !== "files" && level.now() !== "lend" && wants;
  if (apps !== before) allowed.set(apps);
  if (level.now() !== "files") noteRan(root);
  try {
    if (chosen !== undefined && !level.unkept()) NodeFS.rmSync(chosenFile(root), { force: true });
  } catch (error) {
    console.error(error);
  }
  return apps && !before;
};
