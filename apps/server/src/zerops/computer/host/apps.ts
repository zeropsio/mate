// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * Seeing and using apps on a Mac: opening one behind the person's windows, clicking and typing in it
 * through agent-device, and its window, live.
 *
 * Off until the person allows it on the Mac itself: turning it on asks there, never only in Mate, so
 * nothing in the container can allow it. An opened app is the person's own app, not held to the
 * Mate's folder, which is what the question says. macOS then asks for Accessibility and Screen
 * Recording for `node`, the program's own copy of it, whose signature keeps them across updates.
 *
 * @module computer/host/apps
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import type { ZeropsComputerApps } from "@t3tools/contracts";

import { END, ERR, OUT, piece } from "../wire.ts";
import { WINDOW_STREAM_SOURCE } from "./windowStream.ts";

export const AGENT_DEVICE_VERSION = "0.21.24";
/** Seconds since the last keyboard or mouse input after which the Mac counts as free. */
const IDLE_SECONDS = 60;
const IN_USE_EXIT = 75;
const NOT_ALLOWED_EXIT = 77;
/** The word that goes ahead while the person works, with their say-so. */
export const WHILE_IN_USE = "--while-in-use";

const PERMISSIONS = ["Accessibility", "Screen Recording"] as const;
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
) =>
  new Promise<{ readonly ok: boolean; readonly stdout: string }>((resolve) => {
    NodeChildProcess.execFile(
      file,
      [...args],
      { env: env ?? process.env, timeout, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => resolve({ ok: error === null, stdout: String(stdout) }),
    );
  });

/** Seconds since the last keyboard or mouse input, from ioreg's HIDIdleTime (nanoseconds). */
export const idleSeconds = (ioreg: string): number | undefined => {
  const nanoseconds = /"HIDIdleTime" = (\d+)/.exec(ioreg)?.[1];
  return nanoseconds === undefined ? undefined : Math.floor(Number(nanoseconds) / 1e9);
};

/**
 * Whether someone is working on the Mac: input inside the last minute that came after the Mate's own
 * last click, which is input too.
 */
export const personWorking = (idle: number | undefined, now: number, lastDrive: number): boolean =>
  idle !== undefined && idle < IDLE_SECONDS && now - lastDrive > idle + 2;

/**
 * Opens an app behind the person's windows, taking no focus. A .app path is the copy's build: a build
 * of it still running is quit first, or macOS would only bring the old one back. An app that
 * activates itself on launch gets the front taken back for the app the person was in. Prints what the
 * window follows: the app's real path, or the bundle id or name as given.
 */
export const openScript = (cwd: string, app: string): string => {
  const isPath = app.includes("/") || app.endsWith(".app");
  const running = `ps -A -o pid= -o command= | P="$app/Contents/MacOS/" awk 'index($0, ENVIRON["P"]) { print $1 }'`;
  const [open, key] = isPath
    ? [`open -g "$app"`, "bundlepath"]
    : BUNDLE_ID.test(app)
      ? [`open -g -b "$app"`, "bundleid"]
      : [`open -g -a "$app"`, "name"];
  return [
    `front() { lsappinfo info -only "$1" "$(lsappinfo front 2>/dev/null)" 2>/dev/null | sed -n 's/^"[^"]*"="\\(.*\\)"$/\\1/p'; }`,
    `app=${quote(app)}`,
    ...(isPath
      ? [
          `cd ${quote(cwd)} || exit 66`,
          `[ -d "$app" ] || { printf '%s\\n' "No app at $app in the Mate's folder. Build it there first (computer run), or open an installed app by its bundle id or name." >&2; exit 66; }`,
          `app=$(cd "$app" && pwd -P)`,
          `pids=$(${running})`,
          `if [ -n "$pids" ]; then kill $pids 2>/dev/null; i=0; while [ $i -lt 30 ] && [ -n "$(${running})" ]; do sleep 0.1; i=$((i + 1)); done; fi`,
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

/** What macOS withholds, from what a try of each did: a snapshot with nothing in it, a refused picture. */
export const missingPermissions = (tried: {
  readonly nodes: number;
  readonly pictured: boolean;
}): ReadonlyArray<string> =>
  PERMISSIONS.filter((permission) =>
    permission === "Accessibility" ? tried.nodes === 0 : !tried.pictured,
  );

export interface AppsOptions {
  /** The program's own folder on this Mac. */
  readonly root: string;
  readonly node: string;
  readonly path: string;
  readonly allowed: boolean;
  /** Keeps the person's answer. */
  readonly keep: (allowed: boolean) => void;
  readonly changed: () => void;
}

export const makeApps = (options: AppsOptions) => {
  const dir = NodePath.join(options.root, "apps");
  const state = NodePath.join(dir, "state");
  const modules = NodePath.join(dir, "node_modules", "agent-device");
  const cli = NodePath.join(modules, "bin", "agent-device.mjs");
  const streamer = NodePath.join(dir, "window-stream");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: options.path,
    AGENT_DEVICE_STATE_DIR: state,
    AGENT_DEVICE_MACOS_APP_BACKEND: "native",
  };
  let status: ZeropsComputerApps = options.allowed ? "blocked" : "off";
  // Until the first try says otherwise, macOS is not taken to have let it.
  let missing: ReadonlyArray<string> = options.allowed ? PERMISSIONS : [];
  let daemon: NodeChildProcess.ChildProcess | undefined;
  let app: string | undefined;
  let lastDrive = 0;
  /** One change of mind at a time: a newer one ends what an older one still waits for. */
  let turn = 0;

  const say = (next: ZeropsComputerApps, withheld: ReadonlyArray<string> = []) => {
    if (next === status && withheld.join() === missing.join()) return;
    status = next;
    missing = withheld;
    options.changed();
  };

  const startDaemon = () => {
    if (daemon !== undefined) return;
    NodeFS.rmSync(NodePath.join(state, "daemon.json"), { force: true });
    const child = NodeChildProcess.spawn(
      options.node,
      [NodePath.join(modules, "dist", "src", "internal", "daemon.js")],
      { env: { ...env, AGENT_DEVICE_DAEMON_SERVER_MODE: "http" }, stdio: "ignore" },
    );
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
  const stopDaemon = () => {
    const child = daemon;
    daemon = undefined;
    child?.kill();
  };

  const daemonUp = async () => {
    for (let tries = 0; tries < 30; tries++) {
      if (NodeFS.existsSync(NodePath.join(state, "daemon.json"))) return;
      await sleep(500);
    }
  };

  /** Tries both permissions on the app in front, so nothing moves. */
  const withheld = async (): Promise<ReadonlyArray<string>> => {
    const device = (...args: string[]) => output(options.node, [cli, ...args], env);
    const picture = NodePath.join(dir, "try.png");
    await device("open", "--platform", "macos", "--surface", "frontmost-app");
    const snapshot = await device("snapshot", "--platform", "macos");
    const pictured = await device("screenshot", picture, "--platform", "macos");
    await device("close", "--platform", "macos");
    NodeFS.rmSync(picture, { force: true });
    return missingPermissions({
      nodes: Number(/^Snapshot:\s+(\d+)/m.exec(snapshot.stdout)?.[1] ?? 0),
      pictured: pictured.ok,
    });
  };

  const prepare = async () => {
    NodeFS.mkdirSync(state, { recursive: true });
    if (!NodeFS.existsSync(cli)) {
      const npm = NodePath.join(
        NodePath.dirname(options.node),
        "..",
        "lib",
        "node_modules",
        "npm",
        "bin",
        "npm-cli.js",
      );
      await output(
        options.node,
        [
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
      );
    }
    // The smooth window needs Apple's compiler; without it the slower capture shows it. xcode-select
    // first: xcrun on a Mac without the tools offers to install them on screen.
    const tools = await output("/usr/bin/xcode-select", ["-p"]);
    if (!NodeFS.existsSync(streamer) && tools.ok && NodeFS.existsSync(tools.stdout.trim())) {
      const source = NodePath.join(dir, "window-stream.swift");
      NodeFS.writeFileSync(source, WINDOW_STREAM_SOURCE);
      await output("/usr/bin/xcrun", ["swiftc", "-O", "-o", streamer, source], env, 300_000);
    }
  };

  /** Brings it up for an allowed Mac, and says what macOS still withholds. */
  const bringUp = async (mine: number, waits: boolean) => {
    await prepare();
    if (mine !== turn) return;
    startDaemon();
    await daemonUp();
    let lacking = await withheld();
    for (let tries = 0; waits && lacking.length > 0 && mine === turn && tries < 30; tries++) {
      if (tries === 0) {
        for (const pane of ["Privacy_ScreenCapture", "Privacy_Accessibility"]) {
          await output("/usr/bin/open", [
            `x-apple.systempreferences:com.apple.preference.security?${pane}`,
          ]);
        }
      }
      say("blocked", lacking);
      await sleep(10_000);
      // Screen Recording reaches a process only once it starts again.
      stopDaemon();
      startDaemon();
      await daemonUp();
      lacking = await withheld();
    }
    if (mine === turn) say(lacking.length === 0 ? "on" : "blocked", lacking);
  };

  const ask = async (): Promise<boolean> => {
    const words =
      "Let your Zerops Mate see and use apps on this Mac?\n\nIt can open apps, see their windows, and click and type in them. An app it opens can reach your files, as any app of yours can.";
    const answer = await output(
      "/usr/bin/osascript",
      [
        "-e",
        `display dialog ${JSON.stringify(words)} with title "Zerops Mate" buttons {"Don't Allow", "Allow"} default button "Don't Allow" giving up after 120`,
      ],
      undefined,
      130_000,
    );
    return answer.stdout.includes("button returned:Allow");
  };

  const setAllowed = async (allowed: boolean) => {
    turn += 1;
    const mine = turn;
    if (!allowed) {
      stopDaemon();
      app = undefined;
      options.keep(false);
      say("off");
      return;
    }
    // Allowed already and macOS withholds something: the press tries again, and asks nothing.
    if (status !== "blocked") {
      say("asking");
      const yes = await ask();
      if (mine !== turn) return;
      if (!yes) return say("off");
      options.keep(true);
    }
    await bringUp(mine, true);
  };

  if (options.allowed) void bringUp(turn, false);

  const inUse = async (): Promise<boolean> => {
    if (status !== "on") return false;
    const { stdout } = await output("/usr/sbin/ioreg", ["-c", "IOHIDSystem"]);
    return personWorking(idleSeconds(stdout), Math.floor(Date.now() / 1000), lastDrive);
  };

  const refused = (): string | undefined =>
    status === "on"
      ? undefined
      : status === "blocked"
        ? `macOS has not let node use ${missing.join(" and ") || "apps"} yet. The person turns it on in System Settings > Privacy & Security, then presses "Check again" in Your computers.`
        : 'The person has not allowed seeing and using apps on this Mac. Ask them to turn on "See and use apps" in Your computers, in the side panel. Renders, builds and a headless browser need none of it.';

  /** Runs one command for the Mate, telling its output in pieces to `to`. */
  const tell = (
    file: string,
    args: ReadonlyArray<string>,
    to: NodeStream.Writable,
    runEnv: NodeJS.ProcessEnv,
  ) =>
    new Promise<{ readonly code: number; readonly stdout: string }>((resolve) => {
      const child = NodeChildProcess.spawn(file, [...args], {
        env: runEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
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

  const follow = (next: string) => {
    app = next;
    options.changed();
  };

  return {
    state: () => ({ apps: status, missing, app }),
    setAllowed,
    inUse,
    streamer: () => (NodeFS.existsSync(streamer) ? streamer : undefined),
    open: async (cwd: string, name: string, to: NodeStream.Writable) => {
      const no = refused();
      if (no !== undefined) return finish(to, NOT_ALLOWED_EXIT, no);
      const { code, stdout } = await tell("/bin/sh", ["-c", openScript(cwd, name)], to, env);
      const opened = stdout.trim().split("\n").at(-1);
      if (code === 0 && opened) follow(opened);
      finish(to, code);
    },
    device: async (words: ReadonlyArray<string>, to: NodeStream.Writable) => {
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
      const platform = args.some((arg) => arg.startsWith("--platform"))
        ? []
        : ["--platform", "macos"];
      const { code } = await tell(options.node, [cli, ...args, ...platform], to, env);
      if (moves) lastDrive = Math.floor(Date.now() / 1000);
      const opened = code === 0 ? openedApp(args) : undefined;
      if (opened !== undefined) follow(opened);
      finish(to, code);
    },
    stop: () => {
      turn += 1;
      stopDaemon();
    },
  };
};
export type Apps = ReturnType<typeof makeApps>;
