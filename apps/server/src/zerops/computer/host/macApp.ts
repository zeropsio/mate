// @effect-diagnostics nodeBuiltinImport:off
/**
 * The app a Mac shows for this program, in its questions, its permission lists and its Login Items.
 * One lies in the person's Applications folder for every project the computer is connected to, and
 * starts them all (`connector/launcher.c`, `keeper.ts`).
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

/** The app's program, which macOS starts with the name of a folder. */
export const launcher = (): string => launcherIn(bundle());

/** The app's own picture, for a question asked in its name; none where the app is not there. */
export const appIcon = (): string | undefined => {
  const icon = NodePath.join(bundle(), "Contents", "Resources", "icon.icns");
  return NodeFS.existsSync(icon) ? icon : undefined;
};

const run = (file: string, args: ReadonlyArray<string>, input?: Buffer) => {
  const { status, error, stderr } = NodeChildProcess.spawnSync(file, [...args], {
    timeout: 30_000,
    ...(input === undefined ? {} : { input }),
  });
  if (status !== 0) {
    throw new Error(`${file} did not finish: ${error?.message ?? String(stderr).trim()}`);
  }
};

/** Which build an app is: the time `connector/build.sh` ran, 1 for the first; 0 when it does not say. */
const buildOf = (app: string): number => {
  const about = NodePath.join(app, "Contents", "Info.plist");
  if (!NodeFS.existsSync(about)) return 0;
  const said = /<key>CFBundleVersion<\/key>\s*<string>(\d+)/.exec(
    NodeFS.readFileSync(about, "utf8"),
  );
  return Number(said?.[1] ?? 0);
};

/**
 * Puts the app in place, unless as new a one is there: every project brings its own. It takes the
 * place of another only while `busy` says nothing runs, and says when it did, or waits.
 */
export const placeApp = (busy: () => boolean): "placed" | "replaced" | "waits" => {
  NodeFS.mkdirSync(applications(), { recursive: true });
  // Beside its place, so the last step is a rename.
  const work = NodeFS.mkdtempSync(NodePath.join(applications(), ".zerops-mate-"));
  try {
    run("/usr/bin/tar", ["-xzf", "-", "-C", work], Buffer.from(packed, "base64"));
    const next = NodePath.join(work, `${APP_NAME}.app`);
    if (NodeFS.existsSync(launcher()) && buildOf(bundle()) >= buildOf(next)) return "placed";
    const replaces = NodeFS.existsSync(bundle());
    if (replaces && busy()) return "waits";
    if (replaces) {
      // While it is in its place: macOS refuses to reset an app it no longer finds.
      forgetPermissions();
      NodeFS.renameSync(bundle(), NodePath.join(work, "before.app"));
    }
    NodeFS.renameSync(next, bundle());
    return replaces ? "replaced" : "placed";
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
