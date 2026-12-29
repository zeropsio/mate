// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
/**
 * Whether this computer dials its Mate. Somebody in a terminal on the Mate's server closes it, and only
 * the person at this computer opens it again, for the very entry they read about; a newer one asks again.
 * It is kept in a file alone: the line pasted again opens it from another process than the one that dials.
 *
 * PROTOTYPE (z3 b23).
 *
 * @module computer/host/door
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { EnteredWord } from "../wire.ts";

interface Door {
  /** Why it is closed; nothing while it dials. */
  readonly closed?: EnteredWord | undefined;
  /** The last entry the person let it back in after. */
  readonly knows?: number | undefined;
}
const fileOf = (root: string) => NodePath.join(root, "entered.json");
export const doorOf = (root: string): Door => {
  try {
    return JSON.parse(NodeFS.readFileSync(fileOf(root), "utf8")) as Door;
  } catch (error) {
    // A file cut short says nothing of who was there: closed, and asked about anew.
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? {} : { closed: { at: 0, way: "" } };
  }
};
const keep = (root: string, door: Door) => {
  const next = `${fileOf(root)}.${process.pid}`;
  NodeFS.writeFileSync(next, JSON.stringify(door), { mode: 0o600 });
  NodeFS.renameSync(next, fileOf(root));
};
export const closeDoor = (root: string, closed: EnteredWord): void =>
  keep(root, { ...doorOf(root), closed });
/** Opens it after the entry named; false where another one closed it meanwhile. */
export const openDoor = (root: string, at: number): boolean => {
  if (doorOf(root).closed?.at !== at) return false;
  keep(root, { knows: at });
  return true;
};
/** Resolves once it may dial. */
export const doorOpen = async (root: string): Promise<void> => {
  while (doorOf(root).closed !== undefined) {
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

const WAYS: Readonly<Record<string, string>> = {
  ssh: "Somebody connected to its server over SSH",
  service: "Somebody connected to its server from another service of the project",
  web: "Somebody opened its server's terminal or files in Zerops",
  "mate-terminal": "Somebody opened a terminal in Mate",
  command: "An operator of Mate ran a command on its server",
  vscode: "Somebody opened a terminal in VS Code",
};
export const whoCame = ({ way, now }: EnteredWord, clock: string): string =>
  `${WAYS[way] ?? "Somebody was on its server"} at ${clock}${now === true ? " and is still there" : ""}.`;
