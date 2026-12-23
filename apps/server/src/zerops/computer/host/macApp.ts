// @effect-diagnostics nodeBuiltinImport:off
/**
 * The app a Mac shows for this program, in its questions, its permission lists and its Login Items.
 * One stands in the person's Applications folder for every project the computer is connected to, and
 * each project's service starts the program through it (`connector/launcher.c`).
 *
 * @module computer/host/macApp
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import packed from "../connector/connector.tgz";

export const APP_NAME = "Zerops Mate Connector";
export const APP_ID = "io.zerops.mate.connector";

const applications = () => NodePath.join(NodeOS.homedir(), "Applications");
const bundle = () => NodePath.join(applications(), `${APP_NAME}.app`);
const launcherIn = (app: string) => NodePath.join(app, "Contents", "MacOS", APP_NAME);

/** The app's program, which a service starts with a project's id. */
export const launcher = (): string => launcherIn(bundle());

const run = (file: string, args: ReadonlyArray<string>, input?: Buffer) => {
  const { status, error, stderr } = NodeChildProcess.spawnSync(file, [...args], {
    timeout: 30_000,
    ...(input === undefined ? {} : { input }),
  });
  if (status !== 0) {
    throw new Error(`${file} did not finish: ${error?.message ?? String(stderr).trim()}`);
  }
};

/** Puts the app in place. The same app is left as it is: another project's service may run it. */
export const placeApp = (): void => {
  NodeFS.mkdirSync(applications(), { recursive: true });
  // Beside its place, so the last step is a rename.
  const work = NodeFS.mkdtempSync(NodePath.join(applications(), ".zerops-mate-"));
  try {
    run("/usr/bin/tar", ["-xzf", "-", "-C", work], Buffer.from(packed, "base64"));
    const next = NodePath.join(work, `${APP_NAME}.app`);
    const same =
      NodeFS.existsSync(launcher()) &&
      NodeFS.readFileSync(launcher()).equals(NodeFS.readFileSync(launcherIn(next)));
    if (same) return;
    if (NodeFS.existsSync(bundle())) {
      // While it stands in its place: macOS refuses to reset an app it no longer finds.
      forgetPermissions();
      NodeFS.renameSync(bundle(), NodePath.join(work, "before.app"));
    }
    NodeFS.renameSync(next, bundle());
  } finally {
    NodeFS.rmSync(work, { recursive: true, force: true });
  }
};

/** Takes the app's answers out of the Mac's lists: an entry for other bytes looks on and does nothing. */
const forgetPermissions = () => {
  NodeChildProcess.spawnSync("/usr/bin/tccutil", ["reset", "All", APP_ID], { stdio: "ignore" });
};

/** Removes the app and its entries in the Mac's lists. */
export const removeApp = (): void => {
  if (!NodeFS.existsSync(bundle())) return;
  forgetPermissions();
  NodeFS.rmSync(bundle(), { recursive: true, force: true });
};
