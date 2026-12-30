// @effect-diagnostics nodeBuiltinImport:off
/**
 * The small programs the connector runs as its children on a Mac (`connector/build-tools.sh`). They
 * come with the program and lie outside the Mate's folder.
 *
 * @module computer/host/macTools
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import packed from "../connector/tools.tgz";

export const toolsIn = (root: string): string => NodePath.join(root, "apps", "tools");

/**
 * Puts them in place, each time the program starts: it may have come with newer ones. Says whether
 * these are the ones there now, and not those of an older connector.
 */
export const placeTools = (root: string, tools = packed): boolean => {
  NodeFS.mkdirSync(toolsIn(root), { recursive: true });
  const { status } = NodeChildProcess.spawnSync(
    "/usr/bin/tar",
    ["-xzf", "-", "-C", toolsIn(root)],
    { input: Buffer.from(tools, "base64") },
  );
  const retired = NodePath.join(toolsIn(root), "own");
  if (status === 0 && NodeFS.lstatSync(retired, { throwIfNoEntry: false })?.isFile()) {
    NodeFS.rmSync(retired, { force: true });
  }
  return status === 0;
};
