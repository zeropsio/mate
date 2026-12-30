// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
/**
 * What a connector from before `allowed.ts` kept, each part in a file of its own. Read only where there is
 * no `allowed.json` yet, so a computer from before goes on as it was until its person chooses anything.
 * The first `allowed.json` ends them. An older connector that starts here later then finds no yes to
 * programs, none to apps, and settings that say its person is asked: to it that is files only. It knows no
 * end of a loan, so files are all it may ever hand out here.
 *
 * @module computer/host/before
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerLevel } from "@t3tools/contracts";

import { readSettings, type Settings, writeSettings } from "./settings.ts";

/** Who said yes, by their name on this computer, and when. */
export interface Yes {
  readonly by: string;
  readonly at: number;
}
export interface Rights {
  readonly level: ZeropsComputerLevel;
  /** Seeing and using apps, a part of what programs may. */
  readonly apps: boolean;
  /** The yes to programs, which only Return in this computer's terminal says. */
  readonly yes?: Yes | undefined;
  /** The person just allowed apps there, and macOS has not been asked for it yet. */
  readonly asksMac?: boolean | undefined;
}
/** What whatever cannot be read allows. */
export const LEAST: Rights = { level: "files", apps: false, yes: undefined, asksMac: undefined };

const programsFile = (root: string) => NodePath.join(root, "programs-allowed");
const appsFile = (root: string) => NodePath.join(root, "apps-allowed");
/** What a line chose, left for the next start. */
const chosenFile = (root: string) => NodePath.join(root, "chosen.json");

/** Nothing where there is no file; one that cannot be read is an empty one. */
export const wordsOf = (file: string): string | undefined => {
  try {
    return NodeFS.readFileSync(file, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "";
  }
};
/**
 * Leaves the file there with nothing in it, which a full disk takes too: what could not be written down is
 * not known, and what is not known lends nothing.
 */
export const unsay = (file: string): void => {
  if (wordsOf(file) === "") return;
  try {
    NodeFS.writeFileSync(file, "", { mode: 0o600, flush: true });
  } catch (error) {
    console.error(error);
  }
};
export const yesOf = (said: unknown): Yes | undefined => {
  const { by, at } = (said ?? {}) as Partial<Yes>;
  return typeof by === "string" && typeof at === "number" ? { by, at } : undefined;
};
export const parsed = (words: string | undefined): unknown => {
  try {
    return JSON.parse(words ?? "");
  } catch {
    return undefined;
  }
};
const settingsIn = (root: string): Settings | undefined => {
  try {
    return readSettings(root);
  } catch {
    return undefined;
  }
};

/** Nothing where this computer had an `allowed.json`, which is gone. */
export const rightsBefore = (root: string): Rights | undefined => {
  const settings = settingsIn(root);
  if (settings === undefined || settings.loans === true) return undefined;
  const words = wordsOf(programsFile(root));
  const yes = yesOf(parsed(words));
  const asks = words !== undefined || settings.levels === true;
  const level = yes !== undefined ? "programs" : asks ? "files" : "before";
  const apps = level !== "files" && (NodeFS.existsSync(appsFile(root)) || settings.apps === true);
  const waits = wordsOf(chosenFile(root));
  if (waits === undefined) return { level, apps, yes };
  // The person's newest word, which no start has taken.
  const chosen = parsed(waits) as (Partial<Rights> & { readonly level?: string }) | undefined;
  if (chosen?.level !== "programs") return LEAST;
  const said = yesOf(chosen.yes);
  if (said === undefined) return { level, yes, apps: apps && chosen.apps === true };
  const all = chosen.apps === true;
  return { level: "programs", yes: said, apps: all, asksMac: (all && !apps) || undefined };
};

/** Whether a line's choice from before still waits for a start. */
export const waitsFromBefore = (root: string): boolean => NodeFS.existsSync(chosenFile(root));

/**
 * Ends them once `allowed.json` says it. One the disk holds on to is tried again at every start and
 * later: until it goes, only an older connector would still read it.
 */
export const endBefore = (root: string): void => {
  const steps = [
    () => {
      const { apps, ...settings } = readSettings(root);
      if (apps === undefined && settings.levels === true && settings.loans === true) return;
      writeSettings(root, { ...settings, levels: true, loans: true });
    },
    ...[chosenFile, programsFile, appsFile].map(
      (file) => () => NodeFS.rmSync(file(root), { force: true }),
    ),
  ];
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      console.error(error);
    }
  }
};
