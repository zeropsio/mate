// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off globalTimers:off
/**
 * Seeing and using apps on a Mac: opening one behind the person's windows, clicking and typing in it
 * through agent-device, and its window, live.
 *
 * Off until the person allows it on the Mac itself: turning it on asks there, never only in Mate, so
 * nothing in the container can allow it. An opened app is the person's own app, not held to the
 * Mate's folder, which is what the question says. macOS then asks for two permissions for the app that
 * started the program (`macApp.ts`), and keeps them for every later one we signed. Stop Sharing in the
 * Mac's menu bar is the person's no to all of it: it turns this off.
 *
 * @module computer/host/apps
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import type { ZeropsComputerApps } from "@t3tools/contracts";
import { ADDED_BY_HAND, askToAllow } from "@t3tools/shared/macAccess";

import {
  END,
  ERR,
  IN_USE_EXIT,
  NOT_ALLOWED_EXIT,
  OUT,
  piece,
  type Press,
  type Pressed,
  STOPPED_CODE,
  STOPPED_WORDS,
} from "../wire.ts";
import { NO_DEBUGGER } from "./confine.ts";
import { APP_NAME, appIcon } from "./macApp.ts";
import { toolsIn } from "./macTools.ts";
import type { Screen } from "./screen.ts";
import { appNow, type HostWindow, pickWindow } from "./window.ts";

export const AGENT_DEVICE_VERSION = "0.21.24";
/** Seconds since the last keyboard or mouse input after which the Mac counts as free. */
const IDLE_SECONDS = 60;
/** The word that goes ahead while the person works, with their say-so. */
export const WHILE_IN_USE = "--while-in-use";

const TURNED_OFF = "The person turned seeing and using apps off meanwhile, so this did not finish.";

/** What an app needs: `control` reads and presses its window, `screen` pictures it. */
type Permission = "control" | "screen";
const PERMISSIONS: ReadonlyArray<Permission> = ["control", "screen"];
const PERMISSION_WAIT_MS = 5 * 60_000;

/** The list in this Mac's Privacy & Security settings where the person turns a permission on. */
export const listOf = (permission: Permission, version: string): string => {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  if (permission === "screen") {
    return major >= 15 ? "Screen & System Audio Recording" : "Screen Recording";
  }
  if (major < 27) return "Accessibility";
  return major === 27 && minor < 3 ? "Device Control and Data Access" : ADDED_BY_HAND;
};

/** agent-device commands that move nothing on screen, so they run while the person works. */
const MOVES_NOTHING = new Set([
  "apps",
  "devices",
  "doctor",
  "help",
  "--help",
  "--version",
  "close",
  "logs",
]);
const BUNDLE_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref());

const output = (
  file: string,
  args: ReadonlyArray<string>,
  env?: NodeJS.ProcessEnv,
  timeout = 60_000,
  started: (child: NodeChildProcess.ChildProcess) => void = () => {},
) =>
  new Promise<{ readonly ok: boolean; readonly stdout: string }>((resolve) => {
    const child = NodeChildProcess.execFile(
      file,
      [...args],
      { env: env ?? process.env, timeout, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => resolve({ ok: error === null, stdout: String(stdout) }),
    );
    started(child);
  });

/** Seconds since the last keyboard or mouse input, from ioreg's HIDIdleTime (nanoseconds). */
export const idleSeconds = (ioreg: string): number | undefined => {
  const nanoseconds = /"HIDIdleTime" = (\d+)/.exec(ioreg)?.[1];
  return nanoseconds === undefined ? undefined : Math.floor(Number(nanoseconds) / 1e9);
};

/**
 * Whether someone is working on the Mac: input inside the last minute, or `within`, that came after
 * the Mate's own last click, which is input too.
 */
export const personWorking = (
  idle: number | undefined,
  now: number,
  lastDrive: number,
  within = IDLE_SECONDS,
): boolean => idle !== undefined && idle < within && now - lastDrive > idle + 2;

/** How long after their last touch a Mac still counts as somebody's: they may be reading. */
const AT_IT_SECONDS = 5 * 60;

const workingWithin = async (lastDrive: number, within?: number): Promise<boolean> => {
  const { stdout } = await output("/usr/sbin/ioreg", ["-c", "IOHIDSystem"]);
  return personWorking(idleSeconds(stdout), Math.floor(Date.now() / 1000), lastDrive, within);
};
/** Whether somebody is at this Mac, so what runs beside them keeps back. */
export const somebodyAtIt = (screen: Screen): Promise<boolean> =>
  workingWithin(screen.driven(), AT_IT_SECONDS);

/**
 * What runs of the build at `path` in `ps`'s list of processes and their commands: what the Mate
 * opened itself (`own`), and what somebody else did. An app whose program is a script runs as its shell.
 */
export const runningOf = (
  ps: string,
  path: string,
  own: ReadonlySet<number>,
): { readonly own: ReadonlyArray<number>; readonly others: ReadonlyArray<number> } => {
  const pids = ps.split("\n").flatMap((line) => {
    const [, pid, command = ""] = /^\s*(\d+) (.*)$/.exec(line) ?? [];
    const program = command.replace(/^\S*\/(ba|da|z)?sh /, "");
    return program.startsWith(`${path}/Contents/MacOS/`) ? [Number(pid)] : [];
  });
  return { own: pids.filter((pid) => own.has(pid)), others: pids.filter((pid) => !own.has(pid)) };
};

/** Asks an app to quit as its own Quit does, so one that holds unsaved work asks the person first. */
const QUIT =
  'function run(pids) { ObjC.import("AppKit"); for (const pid of pids) $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(pid)).terminate; }';

/**
 * Opens an app behind the person's windows, taking no focus. A .app path is the copy's build: `quits`,
 * what the Mate opened of it before, is quit first, or macOS would only bring the old one back. An app that
 * activates itself on launch gets the front taken back for the app the person was in. Prints what the
 * window follows: the app's real path, or the bundle id or name as given.
 */
export const openScript = (cwd: string, app: string, quits: ReadonlyArray<number>): string => {
  const isPath = app.includes("/") || app.endsWith(".app");
  const [open, key] = isPath
    ? [`open -g "$app"`, "bundlepath"]
    : BUNDLE_ID.test(app)
      ? [`open -g -b "$app"`, "bundleid"]
      : [`open -g -a "$app"`, "name"];
  return [
    // Newer macOS answers `-only` as a whole record with the other values left out.
    `front() { lsappinfo info -only "$1" "$(lsappinfo front 2>/dev/null)" 2>/dev/null | sed -n -e 's/^"[^"]*"="\\(.*\\)"$/\\1/p' -e 's/^ *bundle[^=]*="\\(.*\\)" *$/\\1/p' -e 's/^"\\([^"]*\\)" ASN:.*/\\1/p'; }`,
    `app=${quote(app)}`,
    ...(isPath
      ? [
          `cd ${quote(cwd)} || exit 66`,
          `[ -d "$app" ] || { printf '%s\\n' "No app at $app in the Mate's folder. Build it there first (computer run), or open an installed app by its bundle id or name." >&2; exit 66; }`,
          `app=$(cd "$app" && pwd -P)`,
        ]
      : []),
    ...(quits.length > 0
      ? [
          `osascript -l JavaScript -e ${quote(QUIT)} ${quits.join(" ")} >/dev/null 2>&1`,
          `i=0; while [ $i -lt 30 ] && kill -0 ${quits.join(" ")} 2>/dev/null; do sleep 0.1; i=$((i + 1)); done`,
          `if kill -0 ${quits.join(" ")} 2>/dev/null; then printf '%s\\n' "The build that is open did not quit: it may be asking the person whether to save their work. Ask them, then open it again." >&2; exit ${IN_USE_EXIT}; fi`,
        ]
      : []),
    `was=$(front bundleid)`,
    `${open} || exit $?`,
    `case "$was" in ''|com.apple.loginwindow) ;; *) i=0; while [ $i -lt 15 ]; do if [ "$(front ${key})" = "$app" ]; then open -b "$was"; break; fi; sleep 0.2; i=$((i + 1)); done;; esac`,
    `printf '%s\\n' "$app"`,
  ].join("; ");
};

/** agent-device flags of `open` that take the next word as their value. */
const OPEN_VALUE_FLAGS = new Set(["--platform", "--surface", "--device", "--session", "--udid"]);

/** The app `device open …` opens, which the window then follows; none for any other command. */
export const openedApp = (args: ReadonlyArray<string>): string | undefined => {
  if (args[0] !== "open") return undefined;
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]!;
    if (OPEN_VALUE_FLAGS.has(arg)) index++;
    else if (!arg.startsWith("-")) return arg;
  }
  return undefined;
};

const LENT_WORDS =
  "Another Zerops Mate is using apps on this Mac right now, and only one can at a time. Wait a minute, then try again.";

/** How long after the Mate's last command an app the person works in stops being its work. */
const LEFT_TO_PERSON_MS = 60_000;
/** How long after its last command an app nobody touched stops being its work. */
const WORK_ENDS_MS = 10 * 60_000;

/**
 * Whether the Mate's work with the app it opened is over, so its window is the person's own again:
 * they went on in it, or no command came for long.
 */
export const workOver = (sinceCommand: number, personInIt: boolean): boolean =>
  sinceCommand > WORK_ENDS_MS || (personInIt && sinceCommand > LEFT_TO_PERSON_MS);

/** Whether `app`, by its name, id or path, is the one `lsappinfo info` describes. */
export const isFront = (said: string, app: string): boolean => {
  const path = /bundle path="([^"]*)"/.exec(said)?.[1];
  return [
    /^"([^"]*)" ASN:/m.exec(said)?.[1],
    /bundleID="([^"]*)"/.exec(said)?.[1],
    path,
    path === undefined ? undefined : NodePath.basename(path, ".app"),
  ].some((name) => name?.toLowerCase() === app.toLowerCase());
};

/**
 * Why a press aimed at a picture is not made now; nothing when that window still stands there. Another
 * of the same app may stand in its very place, so it is also the one the press names, which a page or
 * a Mate from before leaves out, and `shown`, the one last confirmed in the picture.
 */
export const pressRefused = (
  press: Pick<Press, "app" | "bounds">,
  app: string | undefined,
  window: Pick<HostWindow, "bounds" | "number"> | undefined,
  shown: number | undefined,
): string | undefined => {
  if (app !== press.app || window === undefined) {
    return "That window is closed or out of sight there now, so nothing was pressed.";
  }
  const { x, y, width, height } = window.bounds;
  const seen = press.bounds;
  const placed = [x - seen.x, y - seen.y, width - seen.width, height - seen.height].every(
    (by) => Math.abs(by) <= 1,
  );
  const same =
    placed && [seen.window, shown].every((one) => one === undefined || one === window.number);
  return same ? undefined : "The window has just changed, so nothing was pressed. Try again.";
};

/** What macOS withholds, from what `permissions` prints. */
export const withheldIn = (said: string): ReadonlyArray<Permission> =>
  PERMISSIONS.filter((permission) => !said.split("\n").includes(`${permission} yes`));

export interface AppsOptions {
  /** The program's own folder on this Mac. */
  readonly root: string;
  /** The Mate's folder there: what lies in it is its own build. */
  readonly workspace: string;
  readonly node: string;
  readonly path: string;
  /** What macOS calls the program in its questions and lists. */
  readonly listedAs: string;
  /** This Mac's macOS version. */
  readonly version: string;
  readonly allowed: boolean;
  /** Held while something here moves on it, so two Mates never do at once. */
  readonly screen: Screen;
  /** The person's Stop holds: nothing that drives apps runs. */
  readonly stopped: () => boolean;
  /** Keeps the person's answer. */
  readonly keep: (allowed: boolean) => void;
  readonly changed: () => void;
  /** macOS withholds nothing. */
  readonly granted: () => void;
}

export const makeApps = (options: AppsOptions) => {
  const dir = NodePath.join(options.root, "apps");
  const state = NodePath.join(dir, "state");
  const modules = NodePath.join(dir, "node_modules", "agent-device");
  const cli = NodePath.join(modules, "bin", "agent-device.mjs");
  const tools = toolsIn(options.root);
  const streamer = NodePath.join(tools, "window-stream");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: options.path,
    AGENT_DEVICE_STATE_DIR: state,
    AGENT_DEVICE_MACOS_APP_BACKEND: "native",
    AGENT_DEVICE_MACOS_HELPER_BIN: NodePath.join(tools, "agent-device-macos-helper"),
  };
  // Until macOS answers, it is not taken to have let it.
  let status: ZeropsComputerApps | "setting-up" = options.allowed ? "blocked" : "off";
  let missing: ReadonlyArray<Permission> = options.allowed ? PERMISSIONS : [];
  let daemon: NodeChildProcess.ChildProcess | undefined;
  /** The app the Mate opened last, when it last did something in it, and whether that work goes on. */
  let app: string | undefined;
  /** What the Mate opened of its own builds and nobody took over: this alone it may quit. */
  const mine = new Set<number>();
  let workedAt = 0;
  let working = false;
  /** One change of mind at a time: a newer one ends what an older one still waits for. */
  let turn = 0;

  const say = (next: typeof status, withheld: ReadonlyArray<Permission> = []) => {
    if (next === status && withheld.join() === missing.join()) return;
    status = next;
    missing = withheld;
    options.changed();
  };

  /** What does something in an app for the Mate just now. */
  const commands = new Set<NodeChildProcess.ChildProcess>();
  const runsNow = (child: NodeChildProcess.ChildProcess) => {
    commands.add(child);
    child.on("exit", () => commands.delete(child));
  };
  /** What was asked before the person turned it off never acts after it, also once it is on again. */
  let offs = 0;
  const until = (may: () => boolean): (() => boolean) => {
    const at = offs;
    return () => at === offs && may();
  };

  const daemonFile = NodePath.join(modules, "dist", "src", "internal", "daemon.js");
  /**
   * Every one of this project, with all it runs: one whose program crashed lives on, keeps the next one
   * from starting and would act on. Unasked, for it would first finish what it types.
   */
  const stopDaemon = () => {
    const found = NodeChildProcess.spawnSync("/usr/bin/pgrep", ["-f", daemonFile], {
      encoding: "utf8",
      timeout: 5_000,
    });
    const pids = new Set((found.stdout ?? "").split("\n").filter(Boolean).map(Number));
    if (daemon?.pid !== undefined) pids.add(daemon.pid);
    daemon = undefined;
    for (const pid of pids) {
      // The group it leads, or it alone: one from an older connector leads none.
      for (const which of [-pid, pid]) {
        try {
          process.kill(which, "SIGKILL");
        } catch {
          // It ended already.
        }
      }
    }
  };

  const startDaemon = () => {
    if (daemon !== undefined || options.stopped()) return;
    stopDaemon();
    NodeFS.rmSync(NodePath.join(state, "daemon.json"), { force: true });
    const child = NodeChildProcess.spawn(options.node, [NO_DEBUGGER, daemonFile], {
      env: { ...env, AGENT_DEVICE_DAEMON_SERVER_MODE: "http" },
      stdio: "ignore",
      // A process group of its own, which ends as one.
      detached: true,
    });
    daemon = child;
    child.on("error", () => {});
    child.on("exit", () => {
      if (daemon !== child) return;
      daemon = undefined;
      setTimeout(() => {
        if (status !== "off") startDaemon();
      }, 5_000).unref();
    });
  };

  const daemonUp = async (): Promise<boolean> => {
    // A Mac just started is slow, and giving up takes the person's yes back.
    for (let tries = 0; tries < 120 && installed(); tries++) {
      if (NodeFS.existsSync(NodePath.join(state, "daemon.json"))) return true;
      await sleep(500);
    }
    return false;
  };

  /** What macOS withholds now; with `asked`, the person is asked for that one first. */
  const withheld = async (asked?: Permission): Promise<ReadonlyArray<Permission>> => {
    const { stdout } = await output(
      NodePath.join(tools, "permissions"),
      asked === undefined ? [] : [asked],
    );
    return withheldIn(stdout);
  };

  /**
   * Ends the question macOS still shows after its permission was given in the list. While one stands
   * open, macOS neither asks the next one nor puts the app in the next list.
   */
  const closeQuestion = () => output("/usr/bin/killall", ["universalAccessAuthWarn"]);

  /** Whether this version is here whole: npm writes its list last, so an install cut short has none. */
  const installed = (): boolean => {
    try {
      const list = NodeFS.readFileSync(
        NodePath.join(dir, "node_modules", ".package-lock.json"),
        "utf8",
      );
      const { packages } = JSON.parse(list) as {
        packages: Record<string, { readonly version: string } | undefined>;
      };
      return packages["node_modules/agent-device"]?.version === AGENT_DEVICE_VERSION;
    } catch {
      return false;
    }
  };
  let installing: Promise<unknown> | undefined;
  /** What drives the apps comes from the network the first time, one install at a time. */
  const install = async () => {
    if (installed()) return;
    const npm = NodePath.join(
      NodePath.dirname(options.node),
      "..",
      "lib",
      "node_modules",
      "npm",
      "bin",
      "npm-cli.js",
    );
    installing ??= output(
      options.node,
      [
        NO_DEBUGGER,
        npm,
        "install",
        "--silent",
        "--no-audit",
        "--no-fund",
        "--prefix",
        dir,
        `agent-device@${AGENT_DEVICE_VERSION}`,
      ],
      env,
      300_000,
    ).finally(() => {
      installing = undefined;
    });
    await installing;
  };

  /**
   * Brings it up for an allowed Mac. With `waits` the person is at it: macOS asks them for one
   * permission after the other, each beside its list. Without, what is missing is only said. The
   * install runs meanwhile: a slow network holds back no question.
   */
  const bringUp = async (mine: number, waits: boolean) => {
    NodeFS.mkdirSync(state, { recursive: true });
    const first = install();
    let lacking = await withheld();
    let asked: Permission | undefined;
    const until = waits ? Date.now() + PERMISSION_WAIT_MS : 0;
    while (Date.now() < until) {
      const [next] = lacking;
      if (mine !== turn) break;
      if (asked !== undefined && next !== asked) await closeQuestion();
      if (next === undefined) break;
      say("blocked", lacking);
      if (next !== asked) {
        asked = next;
        const pane = next === "control" ? "Privacy_Accessibility" : "Privacy_ScreenCapture";
        await output("/usr/bin/open", [
          `x-apple.systempreferences:com.apple.preference.security?${pane}`,
        ]);
        lacking = await withheld(next);
      } else {
        await sleep(2_000);
        lacking = await withheld();
      }
    }
    if (mine !== turn) return;
    if (lacking.length > 0) return say("blocked", lacking);
    options.granted();
    say("setting-up");
    await first;
    // An install that failed while the person answered is tried once more.
    await install();
    if (mine !== turn) return;
    // Allowed and ready as far as it goes: the rest starts once the person lets the Mate go on.
    if (options.stopped()) return say("on");
    startDaemon();
    const up = await daemonUp();
    if (mine !== turn) return;
    if (options.stopped()) return say("on");
    if (up) return say("on");
    // The page now says that this Mac asks before it turns on, so no later start may turn it on unasked.
    console.error("agent-device did not install or start.");
    turnOff();
  };

  const ask = async (mate: string | undefined): Promise<boolean> => {
    // One short line: the name comes from the Mate's page, the question is the connector's.
    const named = mate
      ?.replaceAll(/[\p{C}\p{Z}]+/gu, " ")
      .trim()
      .slice(0, 40);
    const words = `Let ${named || "your Zerops Mate"} see and use apps on this Mac?\n\nIt can open apps, see their windows, and click and type in them. An app it opens can reach your files, as any app of yours can.`;
    const icon = appIcon();
    const answer = await output(
      "/usr/bin/osascript",
      [
        "-e",
        `display dialog ${JSON.stringify(words)} with title "${APP_NAME}"${icon === undefined ? "" : ` with icon POSIX file ${JSON.stringify(icon)}`} buttons {"Don't Allow", "Allow"} default button "Don't Allow" giving up after 120`,
      ],
      undefined,
      130_000,
    );
    return answer.stdout.includes("button returned:Allow");
  };

  /** The window the tab's picture is of, as last looked up. */
  let picturedWindow: number | undefined;

  /** The Mate works with `next`, or on with the app it opened last. */
  const work = (next = app) => {
    // What ends after the person turned it off leaves no app open.
    if (next === undefined || status !== "on") return;
    const shown = working ? app : undefined;
    app = next;
    workedAt = Date.now();
    working = true;
    if (shown !== next) options.changed();
  };
  /** Its work ends for good: a later command names its app anew. */
  const leaveApp = () => {
    app = undefined;
    if (working) options.changed();
    working = false;
  };

  const endWork = () => {
    for (const child of commands) child.kill();
    stopDaemon();
    mine.clear();
  };
  /** What the Mate does in apps ends, and the apps are the person's. */
  const halt = () => {
    endWork();
    leaveApp();
  };

  /**
   * The person's no, wherever they said it, or apps that did not start. It holds at once, what acts
   * ends, the yes is taken back, and only then is anyone told. Whatever of that fails, what stands
   * before it holds.
   */
  const turnOff = () => {
    turn += 1;
    offs += 1;
    status = "off";
    missing = [];
    endWork();
    options.keep(false);
    app = undefined;
    working = false;
    options.changed();
  };

  const setAllowed = async (allowed: boolean, mate?: string) => {
    if (!allowed) return turnOff();
    turn += 1;
    const mine = turn;
    // Allowed already, macOS withholds something or it still gets ready: the press asks nothing.
    if (status !== "blocked" && status !== "setting-up") {
      say("asking");
      const yes = await ask(mate);
      if (mine !== turn) return;
      if (!yes) return turnOff();
      options.keep(true);
    }
    await bringUp(mine, true);
  };

  if (options.allowed) void bringUp(turn, false);

  const inUse = async (): Promise<boolean> => {
    if (status !== "on") return false;
    return workingWithin(options.screen.driven());
  };

  const lists = () => missing.map((permission) => listOf(permission, options.version));

  const refused = (): string | undefined =>
    status === "on"
      ? undefined
      : status === "blocked"
        ? `macOS has not let ${options.listedAs} use apps yet. Ask the person to ${askToAllow(options.listedAs, lists())}`
        : status === "setting-up"
          ? "The person allowed it and this Mac is still getting ready for apps. Try again in a minute."
          : 'The person has not allowed seeing and using apps on this Mac. Ask them to turn on "See and use apps" in Your computers, in the side panel. Renders, builds and a headless browser need none of it.';

  /** Runs one command for the Mate, telling its output in pieces to `to`; none once it was stopped. */
  const tell = (
    may: () => boolean,
    file: string,
    args: ReadonlyArray<string>,
    to: NodeStream.Writable,
    runEnv: NodeJS.ProcessEnv,
  ) =>
    new Promise<{ readonly code: number; readonly stdout: string }>((resolve) => {
      if (!may()) return resolve({ code: STOPPED_CODE, stdout: "" });
      const child = NodeChildProcess.spawn(file, [...args], {
        env: runEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      runsNow(child);
      let stdout = "";
      child.stdout.on("data", (bytes: Buffer) => {
        stdout = (stdout + bytes.toString("utf8")).slice(-4_000);
        to.write(piece(OUT, bytes));
      });
      child.stderr.on("data", (bytes: Buffer) => to.write(piece(ERR, bytes)));
      child.on("error", () => resolve({ code: 127, stdout }));
      child.on("close", (code) => resolve({ code: code ?? 1, stdout }));
      to.on("close", () => child.kill());
    });
  const finish = (to: NodeStream.Writable, code: number, words?: string) => {
    if (words !== undefined) to.write(piece(ERR, Buffer.from(`${words}\n`)));
    to.end(piece(END, Buffer.from(JSON.stringify({ code }))));
  };

  const running = async (build: string | undefined) =>
    build === undefined
      ? { own: [], others: [] }
      : runningOf(
          (await output("/bin/ps", ["-A", "-ww", "-o", "pid=,command="])).stdout,
          build,
          mine,
        );

  /** The person at the Mac has this app in front. */
  const inFront = async (name: string): Promise<boolean> => {
    const front = (await output("/usr/bin/lsappinfo", ["front"])).stdout.trim();
    return isFront((await output("/usr/bin/lsappinfo", ["info", front])).stdout, name);
  };

  return {
    state: () => ({
      ...(status === "setting-up"
        ? { apps: "asking" as const, settingUp: true }
        : { apps: status, settingUp: false }),
      missing: lists(),
      app: working ? app : undefined,
    }),
    setAllowed,
    /** Whether someone is at the Mac; ends the picture of an app the Mate is done with. */
    look: async (): Promise<boolean> => {
      const now = await inUse();
      if (!working || app === undefined) return now;
      const since = Date.now() - workedAt;
      if (workOver(since, false) || (now && workOver(since, true) && (await inFront(app)))) {
        // A command that came meanwhile goes on with it.
        if (Date.now() - workedAt >= since) {
          working = false;
          mine.clear();
          options.changed();
        }
      }
      return now;
    },
    work: () => work(),
    /** A press in the tab: into the window its picture showed, or nowhere. */
    press: async (press: Press, notStopped: () => boolean): Promise<Pressed> => {
      const may = until(notStopped);
      const no = refused();
      if (no !== undefined) return { refused: no };
      // First, so that the window is looked up right before the press, not before a wait.
      if (!(await options.screen.take())) return { refused: LENT_WORDS };
      const back = (answer: Pressed): Pressed => {
        options.screen.done(false);
        return answer;
      };
      const shown = working ? app : undefined;
      const { bundle, windows } =
        shown === press.app ? await appNow(shown) : { bundle: undefined, windows: [] };
      const window = pickWindow(windows.filter((one) => one.onscreen));
      const gone = pressRefused(press, shown, window, picturedWindow);
      if (!may()) {
        const why = notStopped() ? "Apps are turned off there now" : "This computer is stopped";
        return back({ refused: `${why}, so nothing was pressed.`, drop: true });
      }
      if (gone !== undefined) return back({ refused: gone, drop: true });
      if (bundle === undefined) {
        return back({
          refused: "Another copy of this app runs there too, so nothing was pressed.",
        });
      }
      const words =
        press.at === undefined
          ? ["type", "--text", press.text ?? ""]
          : ["press", "--x", String(press.at.x), "--y", String(press.at.y), "--surface", "app"];
      const { ok } = await output(
        NodePath.join(tools, "agent-device-macos-helper"),
        [...words, "--bundle-id", bundle],
        env,
        undefined,
        runsNow,
      );
      options.screen.done(true);
      if (may()) work();
      return ok
        ? {}
        : {
            refused: "macOS did not take it. Look at the window before you try again.",
            drop: true,
          };
    },
    shows: (window: number) => {
      picturedWindow = window;
    },
    streamer: () => (NodeFS.existsSync(streamer) ? streamer : undefined),
    open: async (cwd: string, name: string, to: NodeStream.Writable, notStopped: () => boolean) => {
      const may = until(notStopped);
      if (!may()) return finish(to, NOT_ALLOWED_EXIT, STOPPED_WORDS);
      const no = refused();
      if (no !== undefined) return finish(to, NOT_ALLOWED_EXIT, no);
      const path = NodePath.resolve(cwd, name);
      const place = NodeFS.existsSync(path) ? NodeFS.realpathSync(path) : "";
      const build = place.startsWith(options.workspace + NodePath.sep) ? place : undefined;
      const { own, others } = await running(build);
      // What it opened itself is quit to open the new one, unless the person is in it just now.
      if (build !== undefined && own.length > 0 && (await inUse()) && (await inFront(build))) {
        return finish(
          to,
          IN_USE_EXIT,
          "The person is using this app right now, and opening it again would quit it. Ask them, or wait until they step away.",
        );
      }
      if (!(await options.screen.take())) return finish(to, IN_USE_EXIT, LENT_WORDS);
      if (others.length > 0) {
        to.write(
          piece(
            ERR,
            Buffer.from(
              "This app is open there already and may hold the person's work, so it was not quit: you see the build it was started from. For the new one, ask them to quit it, then open it again.\n",
            ),
          ),
        );
      }
      const { code, stdout } = await tell(
        may,
        "/bin/sh",
        ["-c", openScript(cwd, name, own)],
        to,
        env,
      );
      options.screen.done(false);
      const opened = stdout.trim().split("\n").at(-1);
      const now = code === 0 && opened ? (await running(build)).others : [];
      if (!notStopped()) return finish(to, STOPPED_CODE, STOPPED_WORDS);
      if (!may()) return finish(to, NOT_ALLOWED_EXIT, refused() ?? TURNED_OFF);
      if (code === 0 && opened) {
        for (const pid of now) if (!others.includes(pid)) mine.add(pid);
        work(opened);
      }
      finish(to, code);
    },
    device: async (
      words: ReadonlyArray<string>,
      to: NodeStream.Writable,
      notStopped: () => boolean,
    ) => {
      const may = until(notStopped);
      if (!may()) return finish(to, NOT_ALLOWED_EXIT, STOPPED_WORDS);
      const no = refused();
      if (no !== undefined) return finish(to, NOT_ALLOWED_EXIT, no);
      const goesAhead = words[0] === WHILE_IN_USE;
      const args = goesAhead ? words.slice(1) : words;
      const moves = !MOVES_NOTHING.has(args[0] ?? "");
      if (moves && !goesAhead && (await inUse())) {
        return finish(
          to,
          IN_USE_EXIT,
          `The person is working on this Mac right now, so this did not take over their screen. Ask them, or wait until they step away; with their go-ahead, add ${WHILE_IN_USE}.`,
        );
      }
      if (moves && !(await options.screen.take())) return finish(to, IN_USE_EXIT, LENT_WORDS);
      const platform = args.some((arg) => arg.startsWith("--platform"))
        ? []
        : ["--platform", "macos"];
      const { code, stdout } = await tell(
        may,
        options.node,
        [NO_DEBUGGER, cli, ...args, ...platform],
        to,
        env,
      );
      if (moves) options.screen.done(true);
      if (!notStopped()) return finish(to, STOPPED_CODE, STOPPED_WORDS);
      if (!may()) return finish(to, NOT_ALLOWED_EXIT, refused() ?? TURNED_OFF);
      // Also where nothing answered to it: the Mate is done with the app either way.
      if (args[0] === "close") leaveApp();
      else if (code === 0 && moves) work(openedApp(args));
      const unseen =
        listOf("control", options.version) === ADDED_BY_HAND &&
        stdout.includes("Snapshot: 0 nodes");
      finish(
        to,
        code,
        unseen
          ? `macOS may be keeping this app from you: the person allows each one. Ask them to answer the question on their Mac, or to add the app in System Settings > Privacy & Security > ${ADDED_BY_HAND} > ${options.listedAs}. Then try again.`
          : undefined,
      );
    },
    halt,
    /** Why it may not be used now, in words for the Mate. */
    refused,
    /** What `halt` ended starts again, once the person let the Mate go on. */
    goOn: () => {
      if (status !== "on" && status !== "setting-up") return;
      turn += 1;
      say("setting-up");
      void bringUp(turn, false);
    },
    stop: () => {
      turn += 1;
      stopDaemon();
    },
  };
};
export type Apps = ReturnType<typeof makeApps>;
