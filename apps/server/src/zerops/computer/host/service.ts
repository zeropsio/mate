// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off globalTimers:off
/**
 * Keeps the program running for the person who set it up, with no administrator: at every sign-in,
 * and again when it ends. macOS: one LaunchAgent for every project, which starts the app of
 * `macApp.ts` and through it the programs of the projects (`keeper.ts`). Linux: a systemd
 * user service, or, on a machine without one, a process that lasts until the next restart. Windows:
 * the Run key of the person's own registry. Where nothing restarts a program that ended, a second
 * copy of it does (`supervise`).
 *
 * @module computer/host/service
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ZeropsComputerSystem } from "@t3tools/contracts";

import { allowedIn, GOES_BY_IT } from "./allowed.ts";
import { NO_DEBUGGER } from "./confine.ts";
import { APP_ID, APP_NAME, forgetPermissions, launcher, placeApp, removeApp } from "./macApp.ts";
import { anyRuns } from "./runs.ts";

export interface Service {
  readonly system: ZeropsComputerSystem;
  readonly project: string;
  readonly node: string;
  readonly program: string;
  readonly root: string;
}

/** How the program ends when it is not to be started again. */
export const LEFT_FOR_GOOD = 78;

const MARK_EVERY_MS = 1_000;

/**
 * Says which process runs here, and since when: after a restart its number is someone else's.
 * A clock set forward reads as a restart, so the running process renews what it said. `older`: what an older
 * connector's start here means is not saved yet. Gives what says it anew.
 */
export const writePid = (
  root: string,
  name: "run" | "supervise",
  older: () => boolean = () => false,
): (() => void) => {
  const file = NodePath.join(root, `${name}.pid`);
  // Whole or not at all: a full disk leaves the one before it.
  const mark = () => {
    NodeFS.writeFileSync(
      `${file}.new`,
      `${process.pid} ${Date.now()}${older() ? "" : ` ${GOES_BY_IT}`}`,
    );
    NodeFS.renameSync(`${file}.new`, file);
  };
  mark();
  setInterval(() => {
    try {
      const { pid, since } = markIn(file);
      if (pid === process.pid && since <= startedAt()) mark();
    } catch (error) {
      // A full disk ends nothing that runs; the next look tries again.
      console.error(error);
    }
  }, MARK_EVERY_MS).unref();
  return mark;
};

/** Whether a project's program runs here now, whatever keeps it running. */
export const programRuns = (root: string): boolean =>
  runningPid(NodePath.join(root, "run.pid")) !== undefined;

/** When this computer started, by its clock now. */
const startedAt = () => Date.now() - NodeOS.uptime() * 1000;
export const markIn = (file: string): { readonly pid: number; readonly since: number } => {
  if (!NodeFS.existsSync(file)) return { pid: 0, since: 0 };
  const [pid = 0, since = 0] = NodeFS.readFileSync(file, "utf8").split(" ").map(Number);
  return { pid, since };
};

export const runningPid = (file: string): number | undefined => {
  const { pid, since } = markIn(file);
  if (pid <= 0 || pid === process.pid || since <= startedAt()) return undefined;
  try {
    process.kill(pid, 0);
    return pid;
  } catch {
    return undefined;
  }
};

/**
 * The program's process here; `unsure` where one lives and nobody can say whether it is that. An older
 * connector does not renew what it said, so after a clock set forward only the system knows.
 */
const programIn = (service: Service): number | "unsure" | undefined => {
  const file = NodePath.join(service.root, "run.pid");
  const known = runningPid(file);
  if (known !== undefined) return known;
  const { pid } = markIn(file);
  if (pid <= 0 || pid === process.pid) return undefined;
  try {
    process.kill(pid, 0);
  } catch {
    return undefined;
  }
  const windows = service.system === "windows";
  const said = NodeChildProcess.spawnSync(
    windows ? "powershell.exe" : "ps",
    windows
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`,
        ]
      : ["-ww", "-o", "command=", "-p", String(pid)],
    { encoding: "utf8", timeout: 15_000, windowsHide: true },
  );
  // Windows shows nothing of a process of somebody else's.
  if (said.error !== undefined || (windows && said.stdout.trim() === "")) return "unsure";
  // Windows puts a folder with a space in its name in quotes.
  const line = said.stdout.replaceAll('"', "");
  if (line.includes(`run ${service.root}`)) return pid;
  // One that runs a project from another spelling of this folder may still be it.
  return windows && line.includes(" run ") ? "unsure" : undefined;
};

const END_WAIT_MS = 10_000;
/** Ends it as the system does, and says whether it is gone for sure. */
const ends = (pid: number): boolean => {
  try {
    process.kill(pid);
    for (const since = Date.now(); Date.now() - since < END_WAIT_MS;) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      process.kill(pid, 0);
    }
    return false;
  } catch (error) {
    // No such process: it ended.
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return true;
    console.error(error);
    return false;
  }
};
/**
 * Ends the program here, and says whether none is left for sure. What keeps it running starts it again:
 * who needs it gone holds the line (`line.ts`).
 */
export const endProgram = (service: Service): boolean => {
  const pid = programIn(service);
  return pid === undefined || (pid !== "unsure" && ends(pid));
};

const run = (file: string, args: ReadonlyArray<string>): boolean =>
  NodeChildProcess.spawnSync(file, [...args], {
    stdio: "ignore",
    windowsHide: true,
    timeout: 30_000,
  }).status === 0;

const label = (service: Service) => `io.zerops.mate.computer.${service.project}`;
/** What macOS started a project by when each had a service: its Node.js itself, later the app. */
const ownLabels = (project: string) => [
  `io.zerops.mate.computer.${project}`,
  `${APP_ID}.${project}`,
];
const agentPath = (name: string) =>
  NodePath.join(NodeOS.homedir(), "Library", "LaunchAgents", `${name}.plist`);
const unitName = (service: Service) => `zerops-mate-${service.project.toLowerCase()}.service`;
const unitFile = (service: Service) =>
  NodePath.join(NodeOS.homedir(), ".config", "systemd", "user", unitName(service));
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

const xml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const plist = (root: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${APP_ID}</string>
<key>ProgramArguments</key><array>${[launcher(), KEEPER].map((arg) => `<string>${xml(arg)}</string>`).join("")}</array>
<key>AssociatedBundleIdentifiers</key><string>${APP_ID}</string>
<key>ProcessType</key><string>Interactive</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardErrorPath</key><string>${xml(NodePath.join(root, "error.log"))}</string>
</dict></plist>
`;

const unit = (service: Service): string => `[Unit]
Description=${APP_NAME}
[Service]
ExecStart="${service.node}" "${service.program}" run "${service.root}"
Restart=always
RestartSec=3
RestartPreventExitStatus=${LEFT_FOR_GOOD}
[Install]
WantedBy=default.target
`;

const starter = (service: Service) => NodePath.join(service.root, `${APP_NAME}.lnk`);

/**
 * Has Windows start the program at sign-in; false when it does not. Its Startup list shows a program by
 * its own name, so this one is a file that bears the connector's, and a shortcut opens that without a
 * window. Where no shortcut can be made, Windows starts it under the name of its own `conhost.exe`.
 */
const placeStarter = (service: Service): boolean => {
  const command = NodePath.join(service.root, `${APP_NAME}.cmd`);
  const node = NodePath.relative(service.root, service.node);
  const program = NodePath.relative(service.root, service.program);
  // Written from its own folder: cmd.exe misreads a person's name with letters outside ASCII.
  NodeFS.writeFileSync(
    command,
    `@start "" conhost.exe --headless "%~dp0${node}" "%~dp0${program}" supervise "%~dp0."\r\n`,
  );
  NodeChildProcess.spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:STARTER); $s.TargetPath = $env:STARTS; $s.WindowStyle = 7; $s.Save()",
    ],
    {
      stdio: "ignore",
      windowsHide: true,
      timeout: 30_000,
      env: { ...process.env, STARTER: starter(service), STARTS: command },
    },
  );
  return run("reg", [
    "add",
    RUN_KEY,
    "/v",
    label(service),
    "/t",
    "REG_SZ",
    "/d",
    NodeFS.existsSync(starter(service))
      ? `"${starter(service)}"`
      : `conhost.exe --headless "${service.node}" "${service.program}" supervise "${service.root}"`,
    "/f",
  ]);
};

/** Gives a program that Windows starts under the name of `conhost.exe` the connector's own. */
export const nameStarter = (service: Service): void => {
  if (service.system !== "windows" || NodeFS.existsSync(starter(service))) return;
  if (run("reg", ["query", RUN_KEY, "/v", label(service)])) placeStarter(service);
};

/** Starts a copy that keeps the program running, on its own. */
const supervise = (service: Service) =>
  NodeChildProcess.spawn(service.node, [NO_DEBUGGER, service.program, "supervise", service.root], {
    // Not in its own folder: Windows would not let that go when the person stops.
    cwd: NodePath.dirname(service.root),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();

const agentDomains = () => ["gui", "user"].map((kind) => `${kind}/${process.getuid?.() ?? 0}`);
/** A Mac nobody is signed in to (a mini reached over ssh) has no gui domain. */
const agentDomain = (): string => {
  const [gui = "", user = ""] = agentDomains();
  return run("launchctl", ["print", gui]) ? gui : user;
};
/** launchd takes no service while the last one of its name still ends, which it lets last 5 s. */
const AGENT_WAIT_MS = 10_000;

const endAgent = (name: string) => {
  NodeFS.rmSync(agentPath(name), { force: true });
  for (const domain of agentDomains()) run("launchctl", ["bootout", `${domain}/${name}`]);
};

/** The keeper's folder, beside those of the projects: the app takes its name for one of theirs. */
export const KEEPER = "keeper";
/**
 * Raised with every change of what the keeper does: `keeper.ts`, `screen.ts`, and what they use of
 * this file and of `macApp.ts`. Each project updates on its own, so the keeper is the newest one that
 * any of them brought. It takes over at the next sign-in: a restart now would end what every Mate runs.
 */
const KEEPER_VERSION = 4;

/** What the app starts in a folder (`connector/launcher.c`), whichever Node.js that is now. */
const nodeLink = (root: string) => NodePath.join(root, "node");
const linkNode = (root: string, node: string) => {
  const link = nodeLink(root);
  const next = `${link}.${process.pid}`;
  NodeFS.symlinkSync(node, next);
  NodeFS.renameSync(next, link);
};

const placeKeeper = (service: Service): string => {
  const root = NodePath.join(NodePath.dirname(service.root), KEEPER);
  const version = NodePath.join(root, "version");
  const newest =
    NodeFS.existsSync(nodeLink(root)) &&
    NodeFS.existsSync(version) &&
    Number(NodeFS.readFileSync(version, "utf8")) >= KEEPER_VERSION;
  if (newest) return root;
  NodeFS.mkdirSync(root, { recursive: true });
  linkNode(root, service.node);
  const program = NodePath.join(root, "program.mjs");
  const next = `${program}.${process.pid}`;
  NodeFS.copyFileSync(service.program, next);
  NodeFS.renameSync(next, program);
  NodeFS.writeFileSync(version, String(KEEPER_VERSION));
  return root;
};

/** In a project's folder while its Mate works with an app on this computer. */
export const APP_IN_USE = "app-in-use";

/** Whether any project here has something running, which a new start of the app would end. */
export const anyWork = (folder: string): boolean =>
  connectedIn(folder).some((project) => {
    const root = NodePath.join(folder, project);
    const pid = NodePath.join(root, "run.pid");
    const lives =
      programRuns(root) ||
      (NodeFS.existsSync(pid) &&
        Number(NodeFS.readFileSync(pid, "utf8").split(" ")[0]) === process.pid);
    return (
      lives &&
      (NodeFS.existsSync(NodePath.join(root, APP_IN_USE)) || anyRuns(NodePath.join(root, "runs")))
    );
  });

/** In the keeper's folder while the person has yet to allow anew what a new app lost them. */
const asksAgainFile = (root: string) => NodePath.join(NodePath.dirname(root), KEEPER, "asks-again");
/** Once, in the first start of the new app: the one before is gone and lists itself no more. */
const forgetTheOneBefore = (root: string) => {
  const file = asksAgainFile(root);
  if (!NodeFS.existsSync(`${file}.new`)) return;
  try {
    NodeFS.renameSync(`${file}.new`, file);
  } catch {
    // Another project, started at the same moment, does it.
    return;
  }
  forgetPermissions();
};
let appWaits = false;
let willAskAgain = false;

/** Brings what this project has newer than the Mac: the keeper's program, and the app itself. */
const bringNewest = (service: Service): string => {
  const root = placeKeeper(service);
  // What runs was started by the app that stood there before, so it starts again, and all it keeps.
  const folder = NodePath.dirname(service.root);
  const { app, asksAgain } = placeApp(
    () => anyWork(folder),
    () => {
      const allowed = connectedIn(folder).some(
        (project) => allowedIn(NodePath.join(folder, project)).apps,
      );
      if (allowed) NodeFS.writeFileSync(`${asksAgainFile(service.root)}.new`, "");
    },
  );
  appWaits = app === "waits";
  willAskAgain = appWaits && asksAgain;
  if (app === "replaced") run("launchctl", ["kickstart", "-k", `${agentDomain()}/${APP_ID}`]);
  else if (app === "placed") forgetTheOneBefore(service.root);
  return root;
};

/** Whether a newer app waits for what runs on this Mac to end. */
export const newAppWaits = (): boolean => appWaits;

/** Whether macOS asks the person once more for what they allowed: since the last new app, or with the next. */
export const macAsksAgain = (root: string): boolean =>
  willAskAgain || NodeFS.existsSync(asksAgainFile(root));
/** The person allowed it anew. */
export const macAsked = (root: string): void => {
  try {
    NodeFS.rmSync(asksAgainFile(root), { force: true });
  } catch {
    // Only words on the page hang on it; the next grant tries again.
  }
};

/** Brings the app that waited for what ran on this Mac to end. */
export const bringWaiting = (service: Service): void => {
  try {
    if (appWaits && !anyWork(NodePath.dirname(service.root))) bringNewest(service);
  } catch (error) {
    // It waits on: what runs here is worth more than a newer app.
    console.error(error);
  }
};

/** Puts the keeper on this Mac, now and at every sign-in; false when it is there. */
const placeAgent = (service: Service): boolean => {
  const root = bringNewest(service);
  const domain = agentDomain();
  if (run("launchctl", ["print", `${domain}/${APP_ID}`])) return false;
  NodeFS.mkdirSync(NodePath.dirname(agentPath(APP_ID)), { recursive: true });
  NodeFS.writeFileSync(agentPath(APP_ID), plist(root));
  run("launchctl", ["bootstrap", domain, agentPath(APP_ID)]);
  return true;
};

/** Has the keeper start this project; false when the keeper itself does not run. */
const startKept = (service: Service): boolean => {
  const keeperPid = () =>
    runningPid(NodePath.join(NodePath.dirname(service.root), KEEPER, "run.pid"));
  let told = false;
  let failed: unknown = "macOS did not start the Zerops Mate Connector app.";
  // Turn by turn: another project may be at the same, or a keeper be ending with its last one and
  // taking all of this with it. What one turn finds half done, the next one finds done.
  for (const since = Date.now(); Date.now() - since < AGENT_WAIT_MS;) {
    if (runningPid(NodePath.join(service.root, "run.pid")) !== undefined) return true;
    try {
      if (!placeAgent(service) && !told && keeperPid() !== undefined) {
        told = run("launchctl", ["kill", "SIGHUP", `${agentDomain()}/${APP_ID}`]);
      }
    } catch (error) {
      failed = error;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
  // A slow Mac: the keeper starts it at its next look, and a second copy would only cut it off.
  if (keeperPid() !== undefined) return true;
  console.error(failed);
  return false;
};

/** Whether the app started this program, so macOS lists it by the app's name; else as `node`. */
export const startedByApp = (root: string): boolean => process.argv0 === nodeLink(root);

/** The projects this computer is connected to, by their folders in `folder`. */
export const connectedIn = (folder: string): ReadonlyArray<string> =>
  NodeFS.existsSync(folder)
    ? NodeFS.readdirSync(folder).filter((name) =>
        NodeFS.existsSync(NodePath.join(folder, name, "settings.json")),
      )
    : [];

/** Whether something else than the keeper runs a project: a service of its own, or `supervise`. */
export const keptApart = (folder: string, project: string): boolean =>
  ownLabels(project).some((name) => NodeFS.existsSync(agentPath(name))) ||
  runningPid(NodePath.join(folder, project, "supervise.pid")) !== undefined;

/** Takes the keeper off this Mac, and the app with it. The last thing: it ends who asks. */
export const endKeeper = (folder: string): void => {
  removeApp();
  NodeFS.rmSync(NodePath.join(folder, KEEPER), { recursive: true, force: true });
  endAgent(APP_ID);
};

/**
 * What a project's program does for the keeper when it starts. One that macOS still starts by itself
 * goes under it, which is true. The keeper comes first and what was there goes last, so a Mac that
 * turns off in the middle, or a keeper that does not start, leaves the connection as it was.
 */
export const joinKeeper = (service: Service): boolean => {
  if (service.system !== "mac") return false;
  try {
    if (process.connected === true) {
      bringNewest(service);
      return false;
    }
    linkNode(service.root, service.node);
  } catch (error) {
    console.error(error);
    return false;
  }
  const own = ownLabels(service.project).filter((name) => NodeFS.existsSync(agentPath(name)));
  if (own.length === 0) return false;
  try {
    placeAgent(service);
  } catch (error) {
    console.error(error);
    return false;
  }
  const before = own.map((name) => NodeFS.readFileSync(agentPath(name)));
  // The keeper leaves alone what has a service of its own.
  for (const name of own) NodeFS.rmSync(agentPath(name), { force: true });
  NodeFS.rmSync(NodePath.join(service.root, "run.pid"), { force: true });
  if (startKept(service)) {
    own.forEach(endAgent);
    return true;
  }
  own.forEach((name, index) => NodeFS.writeFileSync(agentPath(name), before[index]!));
  return false;
};

const commandFile = () => NodePath.join(NodeOS.homedir(), ".local", "bin", "mate-connector");
/** A connector that knows no loans takes only its own mark for ours, so it leaves this one in place. */
const COMMAND_MARK = "# Zerops Mate Connector, which lends";
const COMMAND_MARKS = [COMMAND_MARK, "# Zerops Mate Connector"];
export const commandIsOurs = (words: string): boolean =>
  COMMAND_MARKS.includes(words.split("\n")[1] ?? "");
const oursStands = () => commandIsOurs(NodeFS.readFileSync(commandFile(), "utf8"));

/** Puts the command `mate-connector` on a Linux computer; one of another's by that name stays. */
export const placeCommand = (service: Service): void => {
  if (service.system !== "linux") return;
  if (NodeFS.existsSync(commandFile()) && !oursStands()) return;
  NodeFS.mkdirSync(NodePath.dirname(commandFile()), { recursive: true });
  const words = commandWords(service.node, NodePath.dirname(service.root));
  NodeFS.writeFileSync(commandFile(), words, { mode: 0o755 });
};

/** What stands in a program that knows the command, the newest first: one not updated yet knows less of it. */
const KNOWS_COMMAND = ["mate-connector let-in", "mate-connector lend", "mate-connector go-on"];
export const commandWords = (node: string, folder: string): string => {
  const quoted = (word: string) => `'${word.replaceAll("'", "'\\''")}'`;
  return [
    "#!/bin/sh",
    COMMAND_MARK,
    // Any project's program does: one of them may leave this computer meanwhile.
    `for knows in ${KNOWS_COMMAND.map(quoted).join(" ")}; do`,
    `  for program in ${quoted(folder)}/*/program.mjs; do`,
    `    grep -qF "$knows" "$program" 2>/dev/null || continue`,
    `    exec ${quoted(node)} "$program" here ${quoted(folder)} "$@"`,
    "  done",
    "done",
    "echo 'No Mate here can be asked this way. Stop it in Your computers in Mate.' >&2",
    "exit 1",
    "",
  ].join("\n");
};

/** Goes with the last project. */
const removeCommand = (folder: string) => {
  if (connectedIn(folder).length > 0 || !NodeFS.existsSync(commandFile())) return;
  if (oursStands()) NodeFS.rmSync(commandFile(), { force: true });
};

/** Starts it now and at every sign-in; false when it lasts only until the computer restarts. */
export const install = (service: Service): boolean => {
  // First: the keeper starts a program again as soon as it ends.
  if (service.system === "mac") linkNode(service.root, service.node);
  uninstall(service);
  if (service.system === "mac") {
    if (startKept(service)) return true;
    supervise(service);
    return false;
  }
  if (service.system === "windows") {
    const kept = placeStarter(service);
    supervise(service);
    return kept;
  }
  NodeFS.mkdirSync(NodePath.dirname(unitFile(service)), { recursive: true });
  NodeFS.writeFileSync(unitFile(service), unit(service));
  if (
    run("systemctl", ["--user", "daemon-reload"]) &&
    run("systemctl", ["--user", "enable", "--now", unitName(service)])
  ) {
    // Runs while nobody is signed in too; a system that refuses it still runs it at sign-in (`whenItStops`).
    run("loginctl", ["enable-linger"]);
    return true;
  }
  NodeFS.rmSync(unitFile(service), { force: true });
  supervise(service);
  return false;
};

const LOGIN_ITEM_JXA = `ObjC.import("ServiceManagement");
function run(argv) { return $.SMAppService.statusForLegacyURL($.NSURL.fileURLWithPath(argv[0])).toString(); }`;
/** `SMAppServiceStatusRequiresApproval`: the person turned it off. */
const TURNED_OFF = "2";

/** What the system does not do for the program, although it runs now; nothing when it does all. */
export const whenItStops = (service: Service): string | undefined => {
  if (service.system === "mac" && NodeFS.existsSync(agentPath(APP_ID))) {
    const said = NodeChildProcess.spawnSync(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", LOGIN_ITEM_JXA, agentPath(APP_ID)],
      { encoding: "utf8", timeout: 5_000 },
    );
    return said.stdout?.trim() === TURNED_OFF
      ? `It is turned off in System Settings > General > Login Items, so macOS does not start it when you sign in. Turn on ${APP_NAME} there.`
      : undefined;
  }
  return service.system === "linux" &&
    NodeFS.existsSync(unitFile(service)) &&
    !NodeFS.existsSync(`/var/lib/systemd/linger/${NodeOS.userInfo().username}`)
    ? "It stops when you sign out of this computer, with what your Mate runs here, and starts when you sign in."
    : undefined;
};

/**
 * Takes it out of the system's own lists and stops it, whichever way it runs. `forgotten`: the
 * program itself asks, once its settings are gone, and ends by itself after this.
 */
export const uninstall = (service: Service, forgotten = false): void => {
  if (service.system === "linux" && forgotten) removeCommand(NodePath.dirname(service.root));
  if (service.system === "windows") run("reg", ["delete", RUN_KEY, "/v", label(service), "/f"]);
  if (service.system === "linux" && NodeFS.existsSync(unitFile(service))) {
    run("systemctl", ["--user", "disable", unitName(service)]);
    NodeFS.rmSync(unitFile(service), { force: true });
    if (!forgotten) run("systemctl", ["--user", "stop", unitName(service)]);
  }
  if (service.system === "mac") {
    const folder = NodePath.dirname(service.root);
    if (forgotten && connectedIn(folder).length === 0) endKeeper(folder);
    // Also one whose file somebody removed: macOS keeps it until the next restart.
    ownLabels(service.project).forEach(endAgent);
  }
  // What keeps it running ends by itself, told by how this ends (`LEFT_FOR_GOOD`): on Windows a
  // program goes down with the one that started it.
  if (forgotten) return;
  const keeps = NodePath.join(service.root, "supervise.pid");
  const pid = runningPid(keeps);
  NodeFS.rmSync(keeps, { force: true });
  try {
    if (pid !== undefined) process.kill(pid);
  } catch {
    // It ended already.
  }
  const program = programIn(service);
  // First: the next one writes its own.
  NodeFS.rmSync(NodePath.join(service.root, "run.pid"), { force: true });
  // Gone before the next one reads what it leaves.
  if (typeof program === "number") ends(program);
};
