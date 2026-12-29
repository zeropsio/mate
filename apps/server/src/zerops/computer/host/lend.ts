// @effect-diagnostics nodeBuiltinImport:off globalConsole:off
/**
 * The space a person lends: the computer's power and nothing of theirs. Unlike `confine.ts`'s profile,
 * which names what is closed, this one names what is open, so what it does not know stays closed: other
 * programs' files, windows, the clipboard, the keychain, local ports, the home network.
 *
 * Everything the space keeps is in one folder, so removing that folder removes it. macOS keeps some
 * caches by the computer's user, not by the home folder: `suffix` gives the space its own there too.
 *
 * Mac only: a prototype.
 *
 * @module computer/host/lend
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

import type { Command } from "./confine.ts";
import { openDoor } from "./door.ts";
import { ENDS } from "./lendEnds.ts";
import { MATE_GET } from "./lendGet.ts";
import { connectedIn } from "./service.ts";

const quoted = (path: string): string => `"${path.replaceAll(/["\\]/g, "\\$&")}"`;

export interface Space {
  /** The one folder of the space: the Mate's folder. */
  readonly folder: string;
  /** The name of its own folder among this user's temporary and cache folders. */
  readonly suffix: string;
  /** This user's folder in /private/var/folders. */
  readonly userDir: string;
  /** What it may read besides the system: the connector's program and Node.js, apps the person added. */
  readonly reads: ReadonlyArray<string>;
  /** Where the connector's own command for the space stands, out of the Mate's hands. */
  readonly programs: string;
  /** The door's port, and the ports the space may open for itself. */
  readonly door: number;
  readonly ports: ReadonlyArray<number>;
}

/** The space's own folder for a home, temporary files and programs, out of what the page shows as made. */
const insideOf = (folder: string): string => `${folder}/.space`;
/** What `ends` knows the space's programs by. Nothing answers to that name. */
const markerOf = (suffix: string): string => `io.zerops.mate.space.${suffix}`;

/** Apple's own tools, where this computer has them. */
export const APPLE_TOOLS = "/Library/Developer/CommandLineTools";

const above = (path: string): ReadonlyArray<string> => {
  const at = NodePath.posix.dirname(path);
  return at === "/" ? [] : [at, ...above(at)];
};

const paths = (kind: string, all: ReadonlyArray<string>): string =>
  all.map((path) => `(${kind} ${quoted(path)})`).join(" ");

export const lendProfile = (
  { folder, suffix, userDir, reads, door, ports }: Space,
  /** Whether a Stop ends it: not the connector's own hand in the folder. */
  stops = true,
): string => {
  const caches = ["C", "T", "X"].map((kind) => `${userDir}/${kind}/${suffix}`);
  const open = [folder, ...caches, ...reads];
  const local = (what: string, all: ReadonlyArray<number>) =>
    all.map((port) => `(${what} ip "localhost:${port}")`).join(" ");
  return [
    "(version 1)",
    "(deny default)",
    "(allow process-exec process-fork)",
    "(allow signal (target same-sandbox))",
    "(allow process-info* (target same-sandbox))",
    "(allow sysctl-read)",
    '(allow system-info (info-type "vfs.disk-space"))',
    // Files: the system, and the space.
    `(allow file-read* (literal "/") ${paths("subpath", ["/System", "/usr", "/bin", "/sbin", "/Library/Apple", "/Library/Fonts", "/Library/GPUBundles", APPLE_TOOLS, "/private/var/db/timezone", "/private/etc/ssl", "/private/var/db/CVMS", "/dev/fd"])} ${paths("literal", ["/private/etc/passwd", "/private/etc/hosts", "/private/etc/protocols", "/private/etc/services", "/private/etc/localtime", "/private/etc/shells", "/private/etc/profile", "/private/etc/bashrc", "/private/etc/zshrc", "/private/etc/zprofile", "/private/etc/zshenv", "/private/var/select/sh", "/dev/random", "/dev/urandom", "/dev/null", "/dev/zero", "/dev/tty", "/dev/dtracehelper", "/dev/autofs_nowait"])})`,
    '(deny file-read* (subpath "/usr/local"))',
    `(allow file-read-metadata ${paths("literal", [...new Set([...open.flatMap(above), "/etc", "/tmp", "/var", "/private/etc", "/private/tmp", "/private/var/db/xcode_select_link", "/dev"])])})`,
    `(allow file-read* ${paths("subpath", open)})`,
    "(allow file-map-executable)",
    `(allow file-write* ${paths("subpath", [folder, ...caches])})`,
    // macOS closes this one to all but the app that made it, so no Forget could take it away.
    `(deny file-write* ${paths(
      "subpath",
      caches.map((path) => `${path}/TemporaryItems`),
    )})`,
    // The folders themselves stay the ones the connector made: a link in their place would open another.
    `(deny file-write-create file-write-unlink ${paths("literal", [folder, ...caches])})`,
    ...(stops ? [`(allow mach-lookup (global-name "${markerOf(suffix)}"))`] : []),
    `(allow file-write-data file-ioctl ${paths("literal", ["/dev/null", "/dev/zero", "/dev/tty", "/dev/dtracehelper"])} (subpath "/dev/fd"))`,
    "(allow pseudo-tty)",
    '(allow file-read* file-write* file-ioctl (literal "/dev/ptmx") (regex #"^/dev/ttys[0-9]+$"))',
    // The system's own services a program without a window needs, none of which holds anything of the person's.
    `(allow mach-lookup ${["com.apple.system.logger", "com.apple.logd", "com.apple.system.notification_center", "com.apple.system.opendirectoryd.libinfo", "com.apple.system.opendirectoryd.membership", "com.apple.trustd", "com.apple.trustd.agent", "com.apple.bsd.dirhelper", "com.apple.cvmsServ", "com.apple.fonts", "com.apple.FontObjectsServer"].map((name) => `(global-name "${name}")`).join(" ")} (xpc-service-name "com.apple.MTLCompilerService"))`,
    // A program registers itself as an app, without a window: Blender's faster engine does not start
    // otherwise. Opening another app is a permission of its own (`lsopen`), and stays closed.
    '(allow mach-lookup (global-name "com.apple.coreservices.launchservicesd"))',
    // It lets Apple's shader compiler, which runs apart, into the space's own folders.
    `(allow file-issue-extension (require-all (extension-class "com.apple.app-sandbox.read" "com.apple.app-sandbox.read-write") (require-any ${paths("subpath", [folder, ...caches])})))`,
    // A browser and its own parts find each other by name.
    '(allow mach-register mach-lookup (global-name-prefix "org.chromium.") (global-name-prefix "com.google.chrome.for.testing."))',
    '(allow mach-register (local-name-prefix ""))',
    '(allow ipc-posix-shm-read* (ipc-posix-name "apple.shm.notification_center"))',
    "(allow ipc-posix-sem)",
    // The graphics card.
    "(allow iokit-get-properties)",
    '(allow iokit-open (iokit-connection "IOAccelerator") (iokit-registry-entry-class "IOAccelerator" "IOSurfaceRoot") (iokit-user-client-class "AGXDeviceUserClient" "IOAccelerationUserClient" "IOSurfaceRootUserClient" "IOSurfaceAcceleratorClient" "IOSurfaceSendRight" "RootDomainUserClient" "AppleParavirtDeviceUserClient"))',
    // The network: the door, the space's own ports, sockets in its own folder.
    `(allow network-outbound ${local("remote", [door, ...ports])} ${paths("subpath", [folder, ...caches])})`,
    `(allow network-bind network-inbound ${local("local", ports)} ${paths("subpath", [folder, ...caches])})`,
    "(allow system-socket)",
    "",
  ].join("\n");
};

/** What a program in the space finds in its environment. Nothing of the person's own. */
export const lendEnv = ({
  folder,
  suffix,
  door,
  ports,
  programs,
}: Space): Record<string, string> => {
  const proxy = `http://127.0.0.1:${door}`;
  const inside = insideOf(folder);
  const own = `${inside}/tools/CommandLineTools`;
  const tools = NodeFS.existsSync(`${APPLE_TOOLS}/usr/bin/git`) ? APPLE_TOOLS : own;
  const local = "localhost,127.0.0.1,::1";
  return {
    HOME: `${inside}/home`,
    CFFIXED_USER_HOME: `${inside}/home`,
    TMPDIR: `${inside}/tmp/`,
    // Where zsh keeps what `<<` passes: /tmp of its own accord.
    TMPPREFIX: `${inside}/tmp/zsh`,
    DIRHELPER_USER_DIR_SUFFIX: suffix,
    PATH: [
      `${inside}/tools/bin`,
      programs,
      NodePath.dirname(process.execPath),
      `${tools}/usr/bin`,
      "/usr/bin",
      "/bin",
      "/usr/sbin",
      "/sbin",
    ].join(":"),
    // The names in /usr/bin ask for an installation in a window where these are missing; told where to
    // look, they only say so.
    DEVELOPER_DIR: tools,
    SDKROOT: `${tools}/SDKs/MacOSX.sdk`,
    // Apple's git asks the person's keychain for a password.
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    LANG: "en_US.UTF-8",
    SHELL: "/bin/zsh",
    HTTP_PROXY: proxy,
    HTTPS_PROXY: proxy,
    ALL_PROXY: proxy,
    NO_PROXY: local,
    http_proxy: proxy,
    https_proxy: proxy,
    all_proxy: proxy,
    no_proxy: local,
    NODE_USE_ENV_PROXY: "1",
    PORT: String(ports[0] ?? ""),
    HOST: "127.0.0.1",
    MATE_TOOLS: `${inside}/tools`,
    MATE_PORTS: ports.join(","),
  };
};

/** This user's folder in /private/var/folders, without its last part. */
export const userDir = (): string => {
  const temp = NodeChildProcess.execFileSync("/usr/bin/getconf", ["DARWIN_USER_TEMP_DIR"], {
    encoding: "utf8",
  }).trim();
  return NodePath.dirname(NodeFS.realpathSync(temp));
};

const cachesOf = ({ suffix, userDir }: Pick<Space, "suffix" | "userDir">): ReadonlyArray<string> =>
  ["C", "T", "X"].map((kind) => `${userDir}/${kind}/${suffix}`);

/** Makes the space's folders. */
const makeSpace = (space: Space, own: string): void => {
  // In the hold itself: what stands in the folder is the Mate's, and a link of its leads nowhere else there.
  const made = ["home", "tmp", "tools/bin"].map((name) => `${insideOf(space.folder)}/${name}`);
  const { file, args } = held(space, own, { file: "/bin/mkdir", args: ["-p", ...made] }, false);
  NodeChildProcess.spawnSync(file, [...args], { env: {}, stdio: "ignore", timeout: 20_000 });
  for (const path of cachesOf(space)) {
    // Never through a link: what stands there is the connector's own or it is made anew.
    if (NodeFS.lstatSync(path, { throwIfNoEntry: false })?.isDirectory() !== true) {
      NodeFS.rmSync(path, { force: true });
    }
    NodeFS.mkdirSync(path, { recursive: true, mode: 0o700 });
  }
};

const suffixOf = (id: string): string => `zerops-mate-${id.slice(0, 8)}`;

/**
 * Removes all of the space, where there is one: its folder with what the Mate made, its programs and the
 * system's caches of them. Also when the person meanwhile left only files: the space stays until then.
 */
export const removeSpace = (folder: string, id: string): void => {
  if (NodeProcess.platform !== "darwin" || !NodeFS.existsSync(insideOf(folder))) return;
  for (const path of [folder, ...cachesOf({ suffix: suffixOf(id), userDir: userDir() })]) {
    // Each by itself: one that stays keeps none of the others.
    try {
      NodeFS.rmSync(path, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
    } catch (error) {
      console.error(error);
    }
  }
};

/** With the last computer's connection goes what all of them shared: Node, and the empty folders. */
export const removeShared = (folder: string, root: string): void => {
  const computers = NodePath.dirname(root);
  if (connectedIn(computers).length > 0) return;
  NodeFS.rmSync(NodePath.dirname(computers), { recursive: true, force: true });
  const all = NodePath.dirname(folder);
  if (NodeFS.readdirSync(all).every((name) => name === ".DS_Store")) {
    NodeFS.rmSync(all, { recursive: true, force: true });
  }
};

const FIRST_PORT = 47_310;
const PORTS = 10;
const isFree = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const server = NodeNet.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
/** Ports of the space's own, where nothing of this computer's listens now. */
export const freePorts = async (): Promise<ReadonlyArray<number>> => {
  for (let first = FIRST_PORT; first < 49_000; first += PORTS) {
    const block = Array.from({ length: PORTS }, (_, at) => first + at);
    if ((await Promise.all(block.map(isFree))).every(Boolean)) return block;
  }
  return [];
};

const held = (space: Space, own: string, command: Command, stops: boolean): Command => ({
  file: own,
  args: ["/usr/bin/sandbox-exec", "-p", lendProfile(space, stops), command.file, ...command.args],
});

/**
 * Whether this Mac holds the space now, tried once: a file of the person's and a port of this computer
 * must be out of reach, and its own folder writable.
 */
const holds = (space: Space, own: string, node: string, outside: string): boolean => {
  const script = `const fs=require("fs"),net=require("net");const p=${JSON.stringify(NodePath.join(space.folder, ".held"))};fs.writeFileSync(p,"");fs.rmSync(p);
try{fs.readFileSync(${JSON.stringify(outside)});process.exit(3)}catch{}
try{fs.readdirSync(${JSON.stringify(NodeOS.homedir())});process.exit(4)}catch{}
net.connect(${space.door + 1 > 65535 ? space.door - 1 : space.door + 1},"127.0.0.1").on("connect",()=>process.exit(5)).on("error",(e)=>process.exit(e.code==="EPERM"?0:6))`;
  const { file, args } = held(space, own, { file: node, args: ["-e", script] }, false);
  return (
    NodeFS.existsSync(outside) &&
    NodeChildProcess.spawnSync(file, [...args], {
      stdio: "ignore",
      timeout: 20_000,
      env: lendEnv(space),
    }).status === 0
  );
};

export interface Lent {
  readonly hold: (command: Command, stops?: boolean) => Command;
  readonly env: () => Record<string, string>;
  /** Ends all that runs in it; whether nothing is left. */
  readonly end: () => boolean;
  /** What it takes on the disk, and what the disk still has. */
  readonly size: () => Promise<{ readonly bytes: number; readonly free: number }>;
}

/** Opens the space, or says that this Mac cannot hold it: nothing runs then. */
export const openLent = async (input: {
  readonly folder: string;
  readonly id: string;
  /** The tool that starts a command without the connector's permissions. */
  readonly own: string;
  readonly reads: ReadonlyArray<string>;
  readonly outside: string;
  /** Where the connector keeps its own things. */
  readonly root: string;
}): Promise<Lent | undefined> => {
  const programs = NodePath.join(input.root, "space");
  const door = await openDoor((why) => console.error(`Not let out of the lent space: ${why}`));
  const space: Space = {
    folder: input.folder,
    suffix: suffixOf(input.id),
    userDir: userDir(),
    reads: [...input.reads, programs],
    programs,
    door: door.port,
    ports: await freePorts(),
  };
  makeSpace(space, input.own);
  NodeFS.mkdirSync(programs, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(programs, "mate-get"), MATE_GET, { mode: 0o755 });
  const ends = NodePath.join(input.root, "ends");
  NodeFS.writeFileSync(ends, Buffer.from(ENDS, "base64"), { mode: 0o755 });
  if (!holds(space, input.own, process.execPath, input.outside)) {
    door.close();
    return undefined;
  }
  return {
    hold: (command, stops = true) => held(space, input.own, command, stops),
    env: () => lendEnv(space),
    end: () =>
      NodeChildProcess.spawnSync(ends, [markerOf(space.suffix)], { timeout: 10_000 }).status === 0,
    size: () =>
      new Promise((resolve) => {
        // Counted in the hold as well: the folder's names are the Mate's own.
        const { file, args } = held(
          space,
          input.own,
          { file: "/usr/bin/du", args: ["-sk", space.folder] },
          false,
        );
        NodeChildProcess.execFile(file, [...args], { env: lendEnv(space) }, (_, out) => {
          const { bavail, bsize } = NodeFS.statfsSync(space.folder);
          resolve({ bytes: Number(/^\d+/.exec(out)?.[0] ?? 0) * 1024, free: bavail * bsize });
        });
      }),
  };
};
