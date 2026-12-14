#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off - a release workflow step over the packed tarball, no Effect runtime.
/**
 * Writes server-inputs.json: the repository paths the release tarball's server artifact was built
 * from (its sourcemaps and the build tooling). The release publishes it beside the loader artifact,
 * which keeps no sourcemaps, so the next release reads what changed since this one.
 *
 *   node scripts/write-server-inputs.ts <release tarball> <out file>
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { serverArtifactInputs } from "./lib/server-artifact-inputs.ts";

const [tarball, out] = process.argv.slice(2);
if (tarball === undefined || out === undefined) {
  throw new Error("usage: node scripts/write-server-inputs.ts <release tarball> <out file>");
}
const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-server-inputs-"));
try {
  NodeChildProcess.execFileSync("tar", ["-xzf", tarball, "-C", dir]);
  const inputs = serverArtifactInputs(NodePath.join(dir, "package", "dist"));
  NodeFS.writeFileSync(out, `${JSON.stringify(inputs, null, 2)}\n`);
} finally {
  NodeFS.rmSync(dir, { recursive: true, force: true });
}
