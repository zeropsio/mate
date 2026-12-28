// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
/**
 * The person's yes to seeing and using apps on this Mac: a file of its own beside the settings, so no
 * file means no, and a full disk still takes a no. A line pasted again never writes it.
 *
 * @module computer/host/allowed
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { makeWaiting } from "./level.ts";
import { readSettings, writeSettings } from "./settings.ts";

const fileOf = (root: string) => NodePath.join(root, "apps-allowed");

/** The yes a program from before kept in the settings: nobody is asked again for it. */
const oldYes = (root: string): boolean => {
  try {
    return readSettings(root).apps === true;
  } catch {
    return false;
  }
};

/** Whether the next start takes it that the person said yes. */
export const allowedIn = (root: string): boolean => NodeFS.existsSync(fileOf(root)) || oldYes(root);

const keepYes = (root: string) => NodeFS.writeFileSync(fileOf(root), "");

const dropOld = (root: string) => {
  const { apps, ...rest } = readSettings(root);
  if (apps !== undefined) writeSettings(root, rest);
};

const dropYes = (root: string) => {
  if (NodeFS.existsSync(fileOf(root))) {
    NodeFS.rmSync(fileOf(root));
    // So that a power cut right after does not bring it back.
    const folder = NodeFS.openSync(root, "r");
    try {
      NodeFS.fsyncSync(folder);
    } finally {
      NodeFS.closeSync(folder);
    }
  }
  dropOld(root);
};

/** What the disk refuses is tried again later; until then the answer holds in memory. */
const tried = (write: () => void) => {
  try {
    write();
  } catch (error) {
    console.error(error);
  }
};

export const makeAllowed = (root: string) => {
  let yes = allowedIn(root);
  let unkept = false;
  const waiting = makeWaiting(root);
  if (yes) {
    tried(() => {
      if (!NodeFS.existsSync(fileOf(root))) keepYes(root);
      dropOld(root);
    });
  }
  /** Takes the yes off the disk while the answer is no: also one that a line pasted meanwhile put back. */
  const settle = () => {
    if (yes) return;
    tried(() => dropYes(root));
    waiting.settle();
    unkept = allowedIn(root) || waiting.unkept();
  };
  return {
    now: () => yes,
    /** The person's no holds, but the next start would not know it. */
    unkept: () => unkept,
    set: (allowed: boolean) => {
      yes = allowed;
      unkept = false;
      if (allowed) tried(() => keepYes(root));
      else {
        waiting.refuse();
        settle();
      }
    },
    settle,
  };
};
