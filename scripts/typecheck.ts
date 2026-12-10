// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off -- the package typecheck logs to a host file.
/**
 * A package's `typecheck` script. Green prints one line, red each type error with file:line and
 * message, capped; the whole compiler output goes to the printed log. CI's job log keeps the whole
 * output.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeChildProcess from "node:child_process";
import { failureSummary, gateLogDirectory, removeGateLogs, runLogged } from "./gate-log.ts";

const args = ["exec", "effect-tsgo", "tsrs", "--noEmit", ...process.argv.slice(2)];
const name = `typecheck ${NodePath.basename(process.cwd())}`;
if (process.env.CI) {
  const result = NodeChildProcess.spawnSync("vp", args, { stdio: "inherit" });
  process.exit(result.status ?? 1);
}
const logPath = NodePath.join(gateLogDirectory("typecheck"), "typecheck.log");
const started = Date.now();
const status = runLogged("vp", args, { cwd: process.cwd(), env: process.env }, logPath);
const seconds = ((Date.now() - started) / 1000).toFixed(2);
if (status === 0) {
  removeGateLogs(NodePath.dirname(logPath));
  console.log(`${name} ok · ${seconds}s`);
} else {
  const output = NodeFS.readFileSync(logPath, "utf8");
  const errors = output.match(/\): error TS\d+/gu)?.length ?? 0;
  console.error(
    `${name} FAIL · ${errors} errors · ${seconds}s\n${failureSummary(output, logPath)}`,
  );
}
process.exit(status);
