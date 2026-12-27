// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The one service of a Mac: macOS starts the app once, the app starts this, and this keeps a program
 * running for each project the computer is connected to. So a person finds one line in their Login
 * Items, and a project that updates or ends leaves the others alone.
 *
 * It looks at what there is to run when it starts, when one ends, when told to (SIGHUP), and now and
 * then. With no project left it takes itself and the app off the Mac.
 *
 * @module computer/host/keeper
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { NO_DEBUGGER } from "./confine.ts";
import { type Asks, lendScreen } from "./screen.ts";
import { connectedIn, endKeeper, keptApart, KEEPER, writePid } from "./service.ts";

/** A program that ends sooner than this is started again after a rest. */
const SHORT_RUN_MS = 10_000;
const REST_MS = 3_000;
const LOOK_EVERY_MS = 60_000;
/** macOS ends a service that takes longer than 5 s to end. */
const LAST_MS = 3_000;

/** Keeps the programs of the projects in `folder` running. */
export const keep = (folder: string): void => {
  const own = NodePath.join(folder, KEEPER);
  const kept = new Map<string, NodeChildProcess.ChildProcess>();
  const screen = lendScreen(kept);
  let leaving = false;

  const start = (project: string) => {
    const root = NodePath.join(folder, project);
    const log = NodeFS.openSync(NodePath.join(root, "error.log"), "a");
    const since = Date.now();
    const child = NodeChildProcess.spawn(
      NodePath.join(root, "node"),
      [NO_DEBUGGER, NodePath.join(root, "program.mjs"), "run", root],
      { cwd: folder, stdio: ["ignore", "ignore", log, "ipc"] },
    );
    NodeFS.closeSync(log);
    kept.set(project, child);
    screen.greet(project);
    child.on("message", (asks) => screen.asked(project, asks as Asks));
    child.on("error", () => {});
    child.on("close", () => {
      kept.delete(project);
      screen.gone(project);
      if (leaving) return kept.size === 0 ? leave() : undefined;
      setTimeout(look, Date.now() - since < SHORT_RUN_MS ? REST_MS : 0);
    });
  };

  const look = () => {
    if (leaving) return;
    const connected = connectedIn(folder);
    if (connected.length === 0 && kept.size === 0) return endKeeper(folder);
    const mine = connected.filter((project) => !keptApart(folder, project));
    for (const [project, child] of kept) if (!mine.includes(project)) child.kill();
    for (const project of mine) if (!kept.has(project)) start(project);
  };

  const leave = () => {
    NodeFS.rmSync(NodePath.join(own, "run.pid"), { force: true });
    process.exit(0);
  };
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      leaving = true;
      if (kept.size === 0) leave();
      for (const child of kept.values()) child.kill();
      setTimeout(leave, LAST_MS);
    });
  }
  process.on("SIGHUP", look);
  // Says that it can be told to look.
  writePid(own, "run");
  setInterval(look, LOOK_EVERY_MS);
  look();
};
