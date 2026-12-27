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
/** The SHA-1 of the certificate `connector/build.sh` signs with. Another one loses people their permissions. */
export const OUR_CERTIFICATE = "e91a3416b20477eb62421bee79a0dc226b8d48ae";
const SIGNED_BY_US = `identifier "${APP_ID}" and certificate leaf = H"${OUR_CERTIFICATE}"`;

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

const codesign = (args: ReadonlyArray<string>) => {
  const { status, stdout } = NodeChildProcess.spawnSync("/usr/bin/codesign", [...args], {
    encoding: "utf8",
    timeout: 30_000,
  });
  if (status === null) throw new Error("codesign did not finish.");
  return { status, stdout };
};

/** How `codesign` ends for a whole app that is not the one the rule means. */
const ANOTHER_APP = 3;
/** Whether macOS takes the app for the one the rule means. What it cannot tell is thrown, never a no. */
const meets = (app: string, rule: string): boolean => {
  const { status } = codesign(["--verify", "--strict", "-R", `=${rule}`, app]);
  if (status !== 0 && status !== ANOTHER_APP) throw new Error(`${app} is not whole.`);
  return status === 0;
};

/** The rule by which macOS knows an app again, from what `codesign -d -r-` prints. */
export const ruleIn = (said: string): string | undefined =>
  /^(?:# )?designated => (.+)$/m.exec(said)?.[1];

/** Whether macOS takes `next` for the app that stands there, and so keeps its permissions. */
const keepsPermissions = (next: string): boolean => {
  const rule = ruleIn(codesign(["-d", "-r-", bundle()]).stdout);
  return rule !== undefined && meets(next, rule);
};

const SWAP_JXA = `ObjC.bindFunction("renamex_np", ["int", ["char *", "char *", "unsigned int"]]);
function run(argv) { if ($.renamex_np(argv[0], argv[1], 2) !== 0) throw new Error("not swapped"); }`;
/** Changes places with the app that stands there in one step, so a power cut never leaves none. */
const swapWith = (next: string) => {
  try {
    run("/usr/bin/osascript", ["-l", "JavaScript", "-e", SWAP_JXA, next, bundle()]);
  } catch {
    // A disk of the old format cannot.
    NodeFS.renameSync(bundle(), `${next}.before`);
    NodeFS.renameSync(next, bundle());
  }
};

/**
 * Puts the app in place, unless as new a one is there: every project brings its own. Only one we
 * signed goes there. It takes the place of another only while `busy` says nothing runs, and says when
 * it did, or waits. `asksAgain`: macOS does not take it for the one before, so the person has to allow
 * it anew; `forgets` hears that before the old answers go, and once more is needed after the restart:
 * the one before still runs and may put itself back in the lists.
 */
export const placeApp = (
  busy: () => boolean,
  forgets: () => void,
): { readonly app: "placed" | "replaced" | "waits"; readonly asksAgain: boolean } => {
  NodeFS.mkdirSync(applications(), { recursive: true });
  // Beside its place, so the last step is a rename.
  const work = NodeFS.mkdtempSync(NodePath.join(applications(), ".zerops-mate-"));
  try {
    run("/usr/bin/tar", ["-xzf", "-", "-C", work], Buffer.from(packed, "base64"));
    const next = NodePath.join(work, `${APP_NAME}.app`);
    if (NodeFS.existsSync(launcher()) && buildOf(bundle()) >= buildOf(next)) {
      return { app: "placed", asksAgain: false };
    }
    if (!meets(next, SIGNED_BY_US)) throw new Error(`The new ${APP_NAME} is not one we signed.`);
    const replaces = NodeFS.existsSync(bundle());
    const asksAgain = replaces && !keepsPermissions(next);
    if (replaces && busy()) return { app: "waits", asksAgain };
    if (asksAgain) {
      forgets();
      // While it is in its place: macOS refuses to reset an app it no longer finds.
      forgetPermissions();
    }
    if (replaces) swapWith(next);
    else NodeFS.renameSync(next, bundle());
    return { app: replaces ? "replaced" : "placed", asksAgain };
  } finally {
    NodeFS.rmSync(work, { recursive: true, force: true });
  }
};

/** Takes the app's answers out of the Mac's lists: an entry for another app looks on and does nothing. */
export const forgetPermissions = () => {
  NodeChildProcess.spawnSync("/usr/bin/tccutil", ["reset", "All", APP_ID], { stdio: "ignore" });
};

/** Removes the app and its entries in the Mac's lists. */
export const removeApp = (): void => {
  if (!NodeFS.existsSync(bundle())) return;
  forgetPermissions();
  NodeFS.rmSync(bundle(), { recursive: true, force: true });
};
