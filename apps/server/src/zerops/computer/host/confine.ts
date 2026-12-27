// @effect-diagnostics nodeBuiltinImport:off
/**
 * Holds what the Mate runs to its own folder on the person's computer: it reads the system and the
 * installed programs, never the person's files, and writes only in its folder.
 *
 * macOS: a sandbox profile. It denies the person's folders and other disks, the keychain, and the
 * ways to have something else run outside it: opening apps, Apple events, new background jobs. It
 * starts without the connector's permissions too (`connector/own.c`): the screen and other apps' windows
 * are for `computer device` alone, which the person allows and one Mate has at a time. It signals only
 * what it started itself.
 * Linux: bubblewrap, with home folders and mounted disks replaced by empty ones. Windows has no such
 * tool a person need not install as an administrator, so there it is not held, and says so.
 *
 * @module computer/host/confine
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ZeropsComputerSystem } from "@t3tools/contracts";

/** Every Node.js that has the connector's permissions starts with this: SIGUSR1 opens no debugger in it. */
export const NO_DEBUGGER = "--disable-sigusr1";

export interface Confinement {
  readonly system: ZeropsComputerSystem;
  /** The person's home folder. */
  readonly home: string;
  /** The Mate's folder: all it may write. */
  readonly workspace: string;
  /** A short-named temporary folder of its own: a socket's path has little room. */
  readonly temp: string;
  /** What it may read besides: files and folders of the program's own. */
  readonly reads: ReadonlyArray<string>;
  /** On a Mac, the tool that starts a command without the connector's permissions: macOS shows its name. */
  readonly own: string;
  /** Sockets to cover, those that are there: bubblewrap covers only what exists. */
  readonly hidden: ReadonlyArray<string>;
}

export interface Command {
  readonly file: string;
  readonly args: ReadonlyArray<string>;
}

/** Where a container service listens on Linux. */
export const CONTAINER_SOCKETS = [
  "/run/docker.sock",
  "/run/podman/podman.sock",
  "/run/containerd/containerd.sock",
];

/** Programs people install in their home folder, read-only: where they are, never their settings. */
const HOME_TOOLS = [
  ".local/bin",
  ".local/share/uv",
  ".local/share/mise",
  ".nvm",
  ".volta",
  ".asdf",
  ".bun/bin",
  ".cargo/bin",
  ".rustup",
  ".pyenv",
  "go/bin",
  "Applications",
];

const SB_ESCAPE = /["\\]/g;
const sb = (path: string): string => `"${path.replaceAll(SB_ESCAPE, "\\$&")}"`;

/** Every folder above `path`: a program walks them to find where it stands. */
const above = (path: string): ReadonlyArray<string> => {
  const parents: string[] = [];
  for (let at = NodePath.posix.dirname(path); at !== "/"; at = NodePath.posix.dirname(at)) {
    parents.push(at);
  }
  return parents;
};

/** The macOS profile. The last rule that matches decides, so each allowance follows its denial. */
export const macProfile = ({ home, workspace, temp, reads }: Confinement): string =>
  [
    "(version 1)",
    "(allow default)",
    "(deny lsopen)",
    "(deny appleevent-send)",
    "(deny job-creation)",
    "(deny signal)",
    "(allow signal (target same-sandbox))",
    '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc") (global-name "com.apple.pasteboard.1"))',
    // Nor does it ask for permissions of its own: the question would name some program, not a Mate.
    '(deny mach-lookup (global-name-regex #"^com[.]apple[.](tccd|replayd|universalaccessAuthWarn)"))',
    '(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/Network"))',
    `(allow file-read-metadata ${[...new Set([...[workspace, ...reads].flatMap(above), home, "/Users"])].map((path) => `(literal ${sb(path)})`).join(" ")})`,
    `(allow file-read* ${HOME_TOOLS.map((tool) => `(subpath ${sb(`${home}/${tool}`)})`).join(" ")} ${[workspace, ...reads].map((path) => `(subpath ${sb(path)})`).join(" ")})`,
    "(deny file-write*)",
    `(allow file-write* (subpath ${sb(workspace)}) (subpath ${sb(temp)}) (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper") (regex #"^/private/var/folders/[^/]+/[^/]+/[CTX]/"))`,
    `(deny network-outbound (remote unix-socket (subpath "/Users")) (remote unix-socket (literal "/private/var/run/docker.sock")))`,
    "",
  ].join("\n");

/** bubblewrap's arguments. A later mount covers an earlier one. */
export const linuxArguments = ({
  home,
  workspace,
  temp,
  reads,
  hidden,
}: Confinement): ReadonlyArray<string> => [
  "--ro-bind",
  "/",
  "/",
  "--dev-bind",
  "/dev",
  "/dev",
  "--proc",
  "/proc",
  ...["/home", "/root", "/mnt", "/media", "/run/user", "/tmp"].flatMap((path) => ["--tmpfs", path]),
  // Whoever reaches a container service's socket reaches the whole disk through it.
  ...hidden.flatMap((path) => ["--ro-bind", "/dev/null", path]),
  ...HOME_TOOLS.flatMap((tool) => ["--ro-bind-try", `${home}/${tool}`, `${home}/${tool}`]),
  ...reads.flatMap((path) => ["--ro-bind", path, path]),
  "--bind",
  workspace,
  workspace,
  "--bind",
  temp,
  temp,
  "--unshare-pid",
  "--die-with-parent",
  "--new-session",
];

/** `command` held to the folder, or as it is where the system cannot hold it. */
export const confine = (place: Confinement, command: Command, held: boolean): Command => {
  if (place.system === "mac") {
    // Not held, it may need the person's files, and macOS asks them for the folders it guards.
    const how = held ? ["/usr/bin/sandbox-exec", "-p", macProfile(place)] : ["--asks"];
    return { file: place.own, args: [...how, command.file, ...command.args] };
  }
  if (!held) return command;
  return { file: "bwrap", args: [...linuxArguments(place), "--", command.file, ...command.args] };
};

/**
 * Whether this computer can hold it, tried once: a file of the person's (`outside`, one the program
 * keeps beside the folder) must be out of reach and the folder writable. A kernel or a policy that
 * forbids it shows here, not in the Mate's first run.
 */
export const canConfine = (place: Confinement, node: string, outside: string): boolean => {
  if (place.system === "windows") return false;
  const script = `const fs=require("fs");const p=${JSON.stringify(NodePath.join(place.workspace, ".held"))};fs.writeFileSync(p,"");fs.rmSync(p);try{fs.readFileSync(${JSON.stringify(outside)});process.exit(3)}catch{}`;
  const { file, args } = confine(place, { file: node, args: ["-e", script] }, true);
  return (
    NodeFS.existsSync(outside) &&
    NodeChildProcess.spawnSync(file, [...args], { stdio: "ignore", timeout: 20_000 }).status === 0
  );
};
