// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off globalTimers:off
/**
 * Seeing and using apps on a Mac: opening one behind the person's windows, looking at it, clicking and
 * typing in it (`hands.ts`), and its window, live. Looking waits for nobody. Clicking and typing waits
 * while the person uses the Mac, until their own word lets it go on (`goAhead.ts`).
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
  ENDED_HERE_WORDS,
  UNNOTED_WORDS,
  ERR,
  IN_USE_EXIT,
  NOT_ALLOWED_EXIT,
  OUT,
  PICTURE,
  piece,
  type Press,
  type Pressed,
  STOPPED_CODE,
  OVER_WORDS,
  STOPPED_WORDS,
} from "../wire.ts";
import {
  DEVICE_HELP,
  isHands,
  readSteps,
  stepName,
  type Said,
  type Step,
  type Target,
  Unread,
} from "../steps.ts";
import type { GoAhead } from "./goAhead.ts";
import { type Done, makeHands } from "./hands.ts";
import { APP_NAME, appIcon } from "./macApp.ts";
import { toolsIn } from "./macTools.ts";
import type { Screen } from "./screen.ts";
import { appNow, type HostWindow, pickWindow, pictureOf } from "./window.ts";

/** Seconds since the last keyboard or mouse input after which the Mac counts as free. */
const IDLE_SECONDS = 60;
/** What a Mate of before says to go ahead while the person works: its own word, which counts for nothing. */
const WHILE_IN_USE = "--while-in-use";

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
 * the Mate's own last click or key, which is input too.
 */
export const personWorking = (
  idle: number | undefined,
  now: number,
  lastDrive: number,
  within = IDLE_SECONDS,
): boolean => idle !== undefined && idle < within && now - lastDrive > idle + 2;

/** How long after their last touch a Mac still counts as somebody's: they may be reading. */
const AT_IT_SECONDS = 5 * 60;

const untouched = async (): Promise<number | undefined> =>
  idleSeconds((await output("/usr/sbin/ioreg", ["-c", "IOHIDSystem"])).stdout);
const workingWithin = async (
  lastDrive: number,
  within?: number,
  touched = untouched,
): Promise<boolean> =>
  personWorking(await touched(), Math.floor(Date.now() / 1000), lastDrive, within);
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
export const openScript = (
  cwd: string,
  app: string,
  quits: ReadonlyArray<number>,
  url?: string,
): string => {
  const page = url === undefined ? "" : ` ${quote(url)}`;
  const isPath = app.includes("/") || app.endsWith(".app");
  const [open, key] = isPath
    ? [page === "" ? `open -g "$app"` : `open -g -a "$app"${page}`, "bundlepath"]
    : BUNDLE_ID.test(app)
      ? [`open -g -b "$app"${page}`, "bundleid"]
      : [`open -g -a "$app"${page}`, "name"];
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

/** What a Mate does about a click or a key that waits for the person's word. */
const ASK_THEM =
  "Looking works meanwhile. Do not try again in a loop: ask them now whether you may go on while they use it, and once they wrote yes, take their word with use_their_computer_now, which holds until this turn ends; or they press Let it click now in Your computers. Only if they are away or say no, wait until they step away.";

/** How long one step may take, with the wait for the person's hands to rest. */
const ASK_SECONDS = 40;
/** How often a wait looks again: between two looks the person's own click in the tab gets its turn. */
const LOOKS_AGAIN_MS = 300;
const rest = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
  readonly path: string;
  /** What macOS calls the program in its questions and lists. */
  readonly listedAs: string;
  /** This Mac's macOS version. */
  readonly version: string;
  readonly allowed: boolean;
  /** Held while something here moves on it, so two Mates never do at once. */
  readonly screen: Screen;
  /** The person's word that it may go on while they use the Mac. */
  readonly goAhead: GoAhead;
  /** Seconds since anybody touched the Mac; macOS says it where this is left out. */
  readonly untouched?: () => Promise<number | undefined>;
  /** Why nothing may be begun here now, in words for the Mate: the person's Stop, or a loan that is over. */
  readonly closed: (begun?: boolean) => string | undefined;
  /** Whether the Mate's work was refused last because the computer could not note when it begins. */
  readonly unnoted?: () => boolean;
  /** Keeps the person's answer; says whether it holds, which a yes the disk refuses does not. */
  readonly keep: (allowed: boolean) => boolean;
  readonly changed: () => void;
  /** macOS withholds nothing. */
  readonly granted: () => void;
}

export const makeApps = (options: AppsOptions) => {
  const dir = NodePath.join(options.root, "apps");
  const tools = toolsIn(options.root);
  const streamer = NodePath.join(tools, "window-stream");
  const hands = makeHands(NodePath.join(tools, "app-hands"), options.goAhead.table);
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: options.path };
  // Until macOS answers, it is not taken to have let it.
  let status: ZeropsComputerApps | "setting-up" = options.allowed ? "blocked" : "off";
  let missing: ReadonlyArray<Permission> = options.allowed ? PERMISSIONS : [];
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
  /** What was asked before the person ended it or turned it off never acts after it, also once it goes on again. */
  let offs = 0;
  const until = (may: () => boolean): (() => boolean) => {
    const at = offs;
    return () => at === offs && may();
  };

  /** What drove the apps before this did it: it ends, and nothing of it stays on the person's Mac. */
  const clearOld = () => {
    const old = NodePath.join(dir, "node_modules");
    if (!NodeFS.existsSync(old)) return;
    NodeChildProcess.spawnSync("/usr/bin/pkill", ["-9", "-f", NodePath.join(old, "agent-device")]);
    for (const left of [
      old,
      NodePath.join(dir, "state"),
      NodePath.join(dir, "package.json"),
      NodePath.join(dir, "package-lock.json"),
      NodePath.join(tools, "agent-device-macos-helper"),
      NodePath.join(tools, "agent-device-LICENSE"),
    ]) {
      NodeFS.rmSync(left, { recursive: true, force: true });
    }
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

  /**
   * Brings it up for an allowed Mac. With `waits` the person is at it: macOS asks them for one
   * permission after the other, each beside its list. Without, what is missing is only said.
   */
  const bringUp = async (mine: number, waits: boolean) => {
    clearOld();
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
    // Allowed and ready as far as it goes: the rest starts once the person lets the Mate go on.
    if (options.closed() !== undefined) return say("on");
    say("setting-up");
    const { code } = await hands.ask({ do: "apps" }, 30);
    if (mine !== turn) return;
    if (code === 0 || options.closed() !== undefined) return say("on");
    // The page now says that this Mac asks before it turns on, so no later start may turn it on unasked.
    console.error("What uses the apps did not start.");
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

  /** The app each conversation opened last: its next command goes on there, never in another's. */
  const opened = new Map<string, string>();
  /** When the Mate last made input here, by the clock. */
  let droveAt = 0;
  /** Clicks and keys under way. */
  let moving = 0;
  /** Commands that have the screen, a wait between their clicks included. */
  let lending = 0;

  const endWork = () => {
    offs += 1;
    opened.clear();
    for (const child of commands) child.kill();
    options.goAhead.end();
    void hands.end();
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
      if (!yes || !options.keep(true)) return turnOff();
    }
    await bringUp(mine, true);
  };

  if (options.allowed) void bringUp(turn, false);

  /** For the page and for what runs beside them: whether a click may be made only the hands decide. */
  const inUse = async (): Promise<boolean> => {
    if (status !== "on") return false;
    // One of its own commands that only waits hides nobody.
    const last =
      moving === 0 && lending > 0 ? Math.floor(droveAt / 1_000) : options.screen.driven();
    return workingWithin(last, undefined, options.untouched);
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

  /** Why it is not the Mate's turn though nothing holds here: the person ended that work, or it was not noted. */
  const notBegun = () => (options.unnoted?.() ? UNNOTED_WORDS : ENDED_HERE_WORDS);
  const closedWords = () => options.closed() ?? STOPPED_WORDS;
  /** What a Stop cut answers as ended; what the loan's end did not let begin was only refused. */
  const closedCode = () => (closedWords() === OVER_WORDS ? NOT_ALLOWED_EXIT : STOPPED_CODE);
  const refusedNow = (may: () => boolean, notStopped: () => boolean): string | undefined =>
    notStopped() ? (refused() ?? (may() ? undefined : notBegun())) : closedWords();

  /** Opens an app, or a page in one, and says why where it did not. */
  const openApp = async (
    cwd: string,
    name: string,
    url: string | undefined,
    to: NodeStream.Writable,
    may: () => boolean,
    /** Asks the hands, right before it opens. */
    asks?: () => Promise<Done>,
  ): Promise<{ readonly code: number; readonly words?: string; readonly opened?: string }> => {
    const path = NodePath.resolve(cwd, name);
    const place = NodeFS.existsSync(path) ? NodeFS.realpathSync(path) : "";
    const build = place.startsWith(options.workspace + NodePath.sep) ? place : undefined;
    const { own, others } = await running(build);
    // What it opened itself is quit to open the new one, unless the person is in it just now.
    if (build !== undefined && own.length > 0 && (await inUse()) && (await inFront(build))) {
      return {
        code: IN_USE_EXIT,
        words:
          "The person is using this app right now, and opening it again would quit it. Ask them, or wait until they step away.",
      };
    }
    if (!(await options.screen.take())) return { code: IN_USE_EXIT, words: LENT_WORDS };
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
    const script = openScript(cwd, name, own, url);
    const asked = await asks?.();
    if (asked !== undefined && asked.code !== 0) {
      options.screen.done(false);
      return { code: asked.code, words: asked.said };
    }
    const { code, stdout } = await tell(may, "/bin/sh", ["-c", script], to, env);
    options.screen.done(false);
    const opened = stdout.trim().split("\n").at(-1);
    const now = code === 0 && opened ? (await running(build)).others : [];
    if (!may()) return { code: closedCode(), words: refused() ?? closedWords() };
    if (code === 0 && opened) {
      for (const pid of now) if (!others.includes(pid)) mine.add(pid);
      work(opened);
      return { code, opened };
    }
    return { code };
  };

  /** The last picture of an app each conversation got: its press at x y counts in its pixels. */
  const taken = new Map<
    string,
    {
      readonly window: number;
      readonly width: number;
      readonly height: number;
      readonly scale: number;
    }
  >();

  const pictureFor = (by: string, of: string) => `${by}\n${of}`;

  /** One command as its steps run. */
  interface Course {
    /** The conversation that asks. */
    readonly by: string;
    readonly cwd: string;
    readonly pictures: boolean;
    readonly to: NodeStream.Writable;
    readonly may: () => boolean;
    /** The app its steps are in, whatever another command opens meanwhile. */
    app: string | undefined;
    readonly open: (app: string | undefined) => void;
    /** The same, and no word of the person's that let it click ended since it began. */
    readonly mayClick: () => boolean;
    /** What a step asks of the app: a click or a key only once this Mac's screen is lent to it. */
    readonly act: (step: object, seconds: number, moves: boolean) => Promise<Done>;
  }

  const takePicture = async ({ act, app: of, by, may, to }: Course): Promise<Done> => {
    const {
      window,
      width = 0,
      height = 0,
      ...place
    } = await act({ do: "place", app: of }, ASK_SECONDS, false);
    if (place.code !== 0 || window === undefined || of === undefined) return place;
    const made = await pictureOf(window, Math.max(width, height));
    if (made === undefined)
      return { code: 66, said: "macOS made no picture of that window. Try again." };
    if (!may()) return { code: STOPPED_CODE, said: "" };
    taken.set(pictureFor(by, of), { window, width, height, scale: made.width / width });
    to.write(piece(PICTURE, made.bytes));
    return {
      code: 0,
      said: `It is ${made.width} by ${made.height}: press x y counts from its top left.`,
    };
  };

  const aim = (target: Target, picture: string): object => {
    const aimed = "x" in target ? taken.get(picture) : undefined;
    if (!("x" in target) || aimed === undefined) return target;
    const { window, width, height, scale } = aimed;
    return { x: target.x / scale, y: target.y / scale, window, width, height };
  };

  /** Does one step; what it needs from the Mac's own ways first, the rest in the app itself. */
  const doStep = async (step: Step, course: Course): Promise<Done> => {
    const { act, by, cwd, may, to } = course;
    if (step.do === "apps") return act(step, ASK_SECONDS, false);
    if (step.do === "open") {
      const clicks = isHands(step);
      const {
        code,
        opened,
        words = "It did not open.",
      } = await openApp(
        cwd,
        step.app,
        step.url,
        to,
        clicks ? course.mayClick : may,
        clicks ? () => act({ do: "may" }, ASK_SECONDS, true) : undefined,
      );
      if (code !== 0) {
        // The person took their word back in the moment before it opened.
        return may() && clicks && !course.mayClick()
          ? { code: IN_USE_EXIT, said: `It was not opened: they ended their yes. ${ASK_THEM}` }
          : { code, said: words };
      }
      course.open(opened);
      if (opened !== undefined) taken.delete(pictureFor(by, opened));
      // A page opens in whichever of the browser's windows was used last, not in the one chosen before.
      const page = step.url !== undefined;
      return act({ do: "ready", app: opened, page }, ASK_SECONDS, false);
    }
    const until = Date.now() + (step.do === "wait" ? (step.seconds ?? 0) : 0) * 1_000;
    if (step.do === "wait" && step.text === undefined) {
      while (may() && Date.now() < until) await rest(Math.min(LOOKS_AGAIN_MS, until - Date.now()));
      return { code: 0, said: "" };
    }
    const { app: of } = course;
    if (of === undefined) {
      return {
        code: 66,
        said: 'No app is open. Open one first: computer device open "Google Chrome".',
      };
    }
    switch (step.do) {
      case "close":
        if (app === of) leaveApp();
        course.open(undefined);
        return { code: 0, said: "" };
      case "screenshot":
        return course.pictures
          ? takePicture(course)
          : { code: 64, said: "Take it with computer screenshot." };
      case "wait":
        for (;;) {
          const seen = await act({ do: "wait", app: of, text: step.text }, ASK_SECONDS, false);
          if (seen.code === 0 || !may() || Date.now() >= until) return seen;
          await rest(LOOKS_AGAIN_MS);
        }
      case "key": {
        for (const key of step.keys) {
          const done = await act(
            { do: "key", app: of, ...key },
            ASK_SECONDS + (key.seconds ?? 0),
            true,
          );
          if (done.code !== 0) return done;
        }
        return { code: 0, said: `Pressed ${step.keys.map(({ name }) => name).join(", ")}.` };
      }
      default: {
        const { target, ...what } = step as Step & { readonly target?: Target };
        if (target !== undefined && "x" in target && !taken.has(pictureFor(by, of))) {
          return {
            code: 66,
            said: "There is no picture of this app yet, so x y names no place in it. Take a screenshot first.",
          };
        }
        const long = step.do === "type" || step.do === "fill" ? step.text.length / 50 : 0;
        return act(
          { ...what, app: of, ...(target === undefined ? {} : aim(target, pictureFor(by, of))) },
          ASK_SECONDS + long,
          isHands(step),
        );
      }
    }
  };
  /** Where newer macOS keeps an app from us, the person allows each one by hand. */
  const unseen = ({ said, withheld: kept }: Done): string =>
    kept !== true
      ? said
      : listOf("control", options.version) === ADDED_BY_HAND
        ? `macOS may be keeping this app from you: the person allows each one. Ask them to answer the question on their Mac, or to add the app in System Settings > Privacy & Security > ${ADDED_BY_HAND} > ${options.listedAs}. Then try again.`
        : `${said} Try again in a moment; if it stays so, look at a picture.`;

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
    /** How long the Mate has left the apps alone. */
    quietMs: (): number => Date.now() - workedAt,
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
      const { windows } = shown === press.app ? await appNow(shown) : { windows: [] };
      const window = pickWindow(windows.filter((one) => one.onscreen));
      const gone = pressRefused(press, shown, window, picturedWindow);
      if (!may()) {
        const why = notStopped()
          ? "Apps are turned off there now"
          : closedWords() === OVER_WORDS
            ? "This computer is no longer lent to your Mate"
            : "This computer is stopped";
        return back({ refused: `${why}, so nothing was pressed.`, drop: true });
      }
      if (gone !== undefined) return back({ refused: gone, drop: true });
      const into = { app: shown, window: window?.number, now: true };
      const { x, y } = press.bounds;
      const { code, said, sent } = await hands.ask(
        press.at === undefined
          ? { do: "type", text: press.text ?? "", ...into }
          : { do: "press", x: press.at.x - x, y: press.at.y - y, ...into },
        ASK_SECONDS,
        may,
      );
      await hands.ask({ do: "back" }, ASK_SECONDS);
      if (sent === true) droveAt = Date.now();
      options.screen.done(sent === true);
      if (may()) work();
      return code === 0 ? {} : { refused: said, drop: true };
    },
    shows: (window: number) => {
      picturedWindow = window;
    },
    streamer: () => (NodeFS.existsSync(streamer) ? streamer : undefined),
    /** `by`: the conversation that asks. */
    open: async (
      cwd: string,
      name: string,
      to: NodeStream.Writable,
      notStopped: () => boolean,
      by = "",
    ) => {
      const may = until(notStopped);
      const no = refusedNow(may, notStopped);
      if (no !== undefined) return finish(to, NOT_ALLOWED_EXIT, no);
      const { code, words, opened: theirs } = await openApp(cwd, name, undefined, to, may);
      if (theirs !== undefined) opened.set(by, theirs);
      if (code === 0) to.write(piece(OUT, Buffer.from(`${app}\n`)));
      finish(to, code, words);
    },
    /**
     * The steps of one command, until one fails. `pictures`: who asked takes a picture among the
     * pieces; one from before gets none.
     */
    device: async (
      given: ReadonlyArray<string>,
      cwd: string,
      pictures: boolean,
      to: NodeStream.Writable,
      notStopped: () => boolean,
      by = "",
    ) => {
      const words = given[0] === WHILE_IN_USE ? given.slice(1) : given;
      if (words.length === 0 || ["help", "--help", "-h"].includes(words[0]!)) {
        to.write(piece(OUT, Buffer.from(`${DEVICE_HELP}\n`)));
        return finish(to, 0);
      }
      let steps: ReadonlyArray<Said>;
      try {
        steps = readSteps(words);
      } catch (error) {
        if (!(error instanceof Unread)) throw error;
        return finish(to, 64, error.message);
      }
      const may = until(notStopped);
      const no = refusedNow(may, notStopped);
      if (no !== undefined) return finish(to, NOT_ALLOWED_EXIT, no);
      let lent = false;
      let drove = false;
      // Whoever asked is gone, so what is left of it is not wanted.
      let gone = false;
      /** A click or a text of this command is being made. */
      let underWay = false;
      to.on("close", () => {
        gone = true;
        if (underWay) void hands.end();
      });
      /** The person's word that ends while it runs ends its clicks for good. */
      const ends = options.goAhead.ends(by);
      const wanted = () => !gone && may();
      const kept = async (): Promise<Done | undefined> => {
        if (lent) return undefined;
        lent = await options.screen.take();
        if (lent) lending += 1;
        return lent ? undefined : { code: IN_USE_EXIT, said: LENT_WORDS };
      };
      const course: Course = {
        by,
        cwd,
        pictures,
        to,
        may: wanted,
        mayClick: () => wanted() && ends === options.goAhead.ends(by),
        app: opened.get(by),
        open: (next) => {
          course.app = next;
          if (next === undefined) opened.delete(by);
          else opened.set(by, next);
        },
        act: async (step, seconds, moves) => {
          if (moves) moving += 1;
          const done = await hands.ask(
            { ...step, ...(by === "" ? {} : { who: by }), ends },
            seconds,
            wanted,
            moves
              ? async () => {
                  const no = await kept();
                  underWay = no === undefined;
                  return no;
                }
              : undefined,
          );
          underWay = false;
          if (moves) moving -= 1;
          if (done.sent === true) {
            droveAt = Date.now();
            drove = true;
          }
          return done.waits === true ? { ...done, said: `${done.said} ${ASK_THEM}` } : done;
        },
      };
      let failed: { readonly at: number; readonly code: number; readonly why: string } | undefined;
      for (const [at, one] of steps.entries()) {
        if (!wanted()) break;
        const closed = options.closed(true);
        if (closed) {
          failed = { at, code: closedCode(), why: closed };
          break;
        }
        const done = await doStep(one.step, course);
        if (!may()) break;
        if (done.code !== 0) {
          failed = { at, code: done.code, why: unseen(done) };
          break;
        }
        if (course.app !== undefined) work(course.app);
        if (done.said === "") continue;
        const which = steps.length === 1 ? "" : `[${at + 1} ${stepName(one)}] `;
        to.write(piece(OUT, Buffer.from(`${which}${done.said}\n`)));
      }
      if (lent) {
        lending -= 1;
        await hands.ask({ do: "back" }, ASK_SECONDS);
        options.screen.done(drove);
      }
      if (!notStopped()) return finish(to, closedCode(), closedWords());
      if (!may()) return finish(to, NOT_ALLOWED_EXIT, refused() ?? notBegun());
      if (failed === undefined) return finish(to, 0);
      const { at, code, why } = failed;
      const left = steps.length - at - 1;
      const where =
        steps.length === 1
          ? ""
          : `Stopped at step ${at + 1} of ${steps.length} (${stepName(steps[at]!)})${left > 0 ? ", the rest was not done" : ""}: `;
      finish(to, code, `${where}${why}`);
    },
    halt,
    endWork,
    /** The person's word changed: answers once the hands go by it, or are gone. */
    heard: hands.say,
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
      // What still waits for its turn starts no hands anew.
      offs += 1;
      void hands.end();
    },
  };
};
export type Apps = ReturnType<typeof makeApps>;
