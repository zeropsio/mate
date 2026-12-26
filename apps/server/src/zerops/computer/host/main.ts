// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off globalTimers:off
/**
 * The program on the person's computer: one file, run by a Node.js of its own, the same on a Mac, a
 * Windows PC and a Linux machine. The Mate hands it over (`computer setup`) and replaces it when it
 * has another (`PUT /program`).
 *
 * `setup <settings>` puts it in place and starts it; `run <root>` is it, or on a Mac what keeps one
 * for each project (`keeper.ts`); `supervise <root>` keeps it running where the system does not;
 * `files <folder>` is its hand in the Mate's folder.
 *
 * @module computer/host/main
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

import type { ZeropsComputerSystem } from "@t3tools/contracts";
import { listedName } from "@t3tools/shared/macAccess";

import {
  END,
  ERR,
  forward,
  type HostMade,
  type HostState,
  piece,
  type Press,
  socketOf,
  WINDOW,
} from "../wire.ts";
import { type Apps, makeApps } from "./apps.ts";
import {
  canConfine,
  confine,
  type Command,
  type Confinement,
  CONTAINER_SOCKETS,
} from "./confine.ts";
import { computerId, digestOf, makeIdentity } from "../pair.ts";
import { inside, serveFiles } from "./files.ts";
import { keep } from "./keeper.ts";
import { keepLink } from "./link.ts";
import { anyRuns, makeRuns } from "./runs.ts";
import { APP_NAME } from "./macApp.ts";
import { placeTools, toolsIn } from "./macTools.ts";
import { screenOf } from "./screen.ts";
import {
  APP_IN_USE,
  bringWaiting,
  install,
  joinKeeper,
  KEEPER,
  LEFT_FOR_GOOD,
  nameStarter,
  programRuns,
  startedByApp,
  type Service,
  uninstall,
  writePid,
} from "./service.ts";
import { dial, proxyOf, type Way } from "./way.ts";
import { streamWindow } from "./window.ts";

/** What the program keeps between starts, in `settings.json`. */
interface Settings {
  readonly project: string;
  readonly host: string;
  readonly id: string;
  /** Pasted and not answered yet: the next link makes this the Mate's computer. */
  readonly claim: boolean;
  readonly workspace: string;
  /** The person's own search path when they pasted the line: a service gets almost none. */
  readonly path: string;
  readonly apps: boolean;
  /** In place of ssh; a try of the program on one machine. */
  readonly through?: ReadonlyArray<string>;
  /** The Mate's public address, and the keys both ends know each other by. */
  readonly way?: Way | undefined;
}

const SYSTEM: ZeropsComputerSystem =
  NodeProcess.platform === "darwin"
    ? "mac"
    : NodeProcess.platform === "win32"
      ? "windows"
      : "linux";
const MADE_EVERY_MS = 4_000;
const IN_USE_EVERY_MS = 3_000;
/** How often a new build of the app looks whether what it waits for has ended. */
const WAITING_EVERY_MS = 60_000;
/** An answer is on its way for a moment after its stream closed: the program ends after it. */
const LAST_WORD_MS = 300;
const PROGRAM = NodePath.resolve(NodeProcess.argv[1] ?? "");

const settingsFile = (root: string) => NodePath.join(root, "settings.json");
const linkFile = (root: string) => NodePath.join(root, "link.json");
const throughWay = (root: string) => [NodeProcess.execPath, PROGRAM, "way", root];
const readSettings = (root: string): Settings =>
  JSON.parse(NodeFS.readFileSync(settingsFile(root), "utf8")) as Settings;
const writeSettings = (root: string, settings: Settings) => {
  NodeFS.writeFileSync(`${settingsFile(root)}.new`, JSON.stringify(settings, null, 2), {
    mode: 0o600,
  });
  NodeFS.renameSync(`${settingsFile(root)}.new`, settingsFile(root));
};
const serviceOf = (root: string, project: string): Service => ({
  system: SYSTEM,
  project,
  node: NodeProcess.execPath,
  program: PROGRAM,
  root,
});

/** The first answer of a small system command, or nothing. */
const ask = (file: string, args: ReadonlyArray<string>): string | undefined => {
  const said = NodeChildProcess.spawnSync(file, [...args], {
    encoding: "utf8",
    timeout: 5_000,
    windowsHide: true,
  });
  return said.status === 0 ? said.stdout.trim() || undefined : undefined;
};

const describe = (): { readonly name: string; readonly version: string } => {
  if (SYSTEM === "mac") {
    return {
      name: ask("/usr/sbin/scutil", ["--get", "ComputerName"]) ?? NodeOS.hostname(),
      version: ask("/usr/bin/sw_vers", ["-productVersion"]) ?? NodeOS.release(),
    };
  }
  const release = NodeFS.existsSync("/etc/os-release")
    ? NodeFS.readFileSync("/etc/os-release", "utf8")
    : "";
  return {
    name: NodeOS.hostname(),
    version:
      SYSTEM === "windows"
        ? NodeOS.version().replace(/^Windows /, "")
        : (/^PRETTY_NAME="?([^"\n]+)/m.exec(release)?.[1] ?? NodeOS.release()),
  };
};

const placeOf = (root: string, settings: Settings): Confinement => {
  // A socket's path has about a hundred characters, so the temporary folder's name is short.
  const temp = NodePath.join(
    SYSTEM === "windows" ? NodeOS.tmpdir() : "/tmp",
    `zerops-mate-${settings.id.slice(0, 8)}`,
  );
  NodeFS.mkdirSync(temp, { recursive: true, mode: 0o700 });
  NodeFS.mkdirSync(NodePath.join(settings.workspace, ".home"), { recursive: true });
  return {
    system: SYSTEM,
    home: NodeFS.realpathSync(NodeOS.homedir()),
    workspace: NodeFS.realpathSync(settings.workspace),
    temp: NodeFS.realpathSync(temp),
    // The program and the Node.js it runs on, which stand beside the person's own files.
    reads: [PROGRAM, NodePath.dirname(NodePath.dirname(NodeFS.realpathSync(NodeProcess.execPath)))],
    own: NodePath.join(toolsIn(root), "own"),
    hidden: SYSTEM === "linux" ? CONTAINER_SOCKETS.filter((path) => NodeFS.existsSync(path)) : [],
  };
};

/** What a run finds around it: the person's programs, and a home and a temporary folder of its own. */
const runEnv = (settings: Settings, place: Confinement): Record<string, string> => {
  const own = NodePath.join(place.workspace, ".home");
  const path = [settings.path, NodePath.dirname(NodeProcess.execPath)].join(NodePath.delimiter);
  if (SYSTEM === "windows") {
    const inherited = Object.fromEntries(
      Object.entries(NodeProcess.env).filter(
        (entry): entry is [string, string] =>
          entry[1] !== undefined && entry[0].toLowerCase() !== "path",
      ),
    );
    return { ...inherited, Path: path, TEMP: place.temp, TMP: place.temp };
  }
  return {
    PATH: path,
    HOME: own,
    ...(SYSTEM === "mac" ? { CFFIXED_USER_HOME: own } : {}),
    TMPDIR: place.temp,
    USER: NodeOS.userInfo().username,
    SHELL: "/bin/bash",
    LANG: NodeProcess.env["LANG"] ?? "en_US.UTF-8",
  };
};

const readAll = async (source: AsyncIterable<Uint8Array>): Promise<Buffer> => {
  const chunks: Uint8Array[] = [];
  for await (const chunk of source) chunks.push(chunk);
  return Buffer.concat(chunks);
};
const readJson = async <A>(source: AsyncIterable<Uint8Array>): Promise<A> =>
  JSON.parse((await readAll(source)).toString("utf8")) as A;

const run = async (root: string): Promise<void> => {
  if (NodePath.basename(root) === KEEPER) return keep(NodePath.dirname(root));
  if (!NodeFS.existsSync(settingsFile(root))) NodeProcess.exit(LEFT_FOR_GOOD);
  let settings = readSettings(root);
  // Ends here when it moved: the one the keeper started goes on.
  if (joinKeeper(serviceOf(root, settings.project))) NodeProcess.exit(LEFT_FOR_GOOD);
  const listedAs = startedByApp(root) ? APP_NAME : undefined;
  writePid(root, "run");
  nameStarter(serviceOf(root, settings.project));
  const place = placeOf(root, settings);
  if (SYSTEM === "mac") placeTools(root);
  const held = canConfine(place, NodeProcess.execPath, settingsFile(root));
  const digest = NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(PROGRAM)).digest("hex");
  const hold = (command: Command): Command => confine(place, command, held);
  const env = runEnv(settings, place);
  const about = describe();
  let made: ReadonlyArray<HostMade> = [];
  let inUse = false;
  const watching = new Set<() => void>();
  /** The tabs' pictures of the app's window. */
  const pictures = new Set<NodeHttp2.ServerHttp2Stream>();
  const appInUse = NodePath.join(root, APP_IN_USE);
  NodeFS.rmSync(appInUse, { force: true });
  const changed = () => {
    if (apps?.state().app === undefined) {
      NodeFS.rmSync(appInUse, { force: true });
      for (const picture of pictures) picture.close();
    } else NodeFS.writeFileSync(appInUse, "");
    for (const tell of watching) tell();
  };

  // The hand in the Mate's folder, started again when it ends.
  let hand: NodeHttp2.ClientHttp2Session | undefined;
  const startHand = () => {
    const { file, args } = hold({
      file: NodeProcess.execPath,
      args: [PROGRAM, "files", place.workspace],
    });
    const child = NodeChildProcess.spawn(file, [...args], {
      cwd: place.workspace,
      env,
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    child.on("error", () => {});
    let session: NodeHttp2.ClientHttp2Session | undefined;
    void socketOf(child.stdout, child.stdin).then((pipes) => {
      session = NodeHttp2.connect("http://files", {
        createConnection: () => pipes,
        settings: { initialWindowSize: WINDOW },
      });
      session.on("error", () => {});
      hand = session;
    });
    child.on("close", () => {
      session?.destroy();
      setTimeout(startHand, 1_000).unref();
    });
  };

  const lookForMade = () =>
    new Promise<void>((resolve) => {
      if (hand === undefined || hand.destroyed) return resolve();
      const asked = hand.request({ ":method": "GET", ":path": "/made" });
      readJson<ReadonlyArray<HostMade>>(asked)
        .then((found) => {
          if (JSON.stringify(found) !== JSON.stringify(made)) {
            made = found;
            changed();
          }
        })
        .catch(() => {})
        .finally(resolve);
    });

  const runs = makeRuns({
    system: SYSTEM,
    dir: NodePath.join(root, "runs"),
    env,
    held: hold,
    changed: () => {
      changed();
      if (watching.size > 0) void lookForMade();
    },
  });
  const apps: Apps | undefined =
    SYSTEM === "mac"
      ? makeApps({
          root,
          node: NodeProcess.execPath,
          path: settings.path,
          listedAs: listedName(listedAs),
          version: about.version,
          allowed: settings.apps,
          screen: screenOf(settings.project),
          keep: (allowed) => {
            settings = { ...settings, apps: allowed };
            writeSettings(root, settings);
          },
          changed,
        })
      : undefined;

  const state = (): HostState => {
    const seen = apps?.state();
    return {
      computer: {
        ...about,
        system: SYSTEM,
        confined: held,
        apps: seen?.apps ?? "none",
        ...(seen?.settingUp ? { settingUp: true } : {}),
        missing: seen?.missing ?? [],
        ...(listedAs === undefined ? {} : { listedAs }),
      },
      runs: runs.running(),
      made,
      inUse,
      ...(seen?.app === undefined ? {} : { app: seen.app }),
      program: digest,
    };
  };

  // What is made is looked at only while someone watches, whether someone is at the computer also
  // while an app of the Mate's is open: its window is theirs again once its work there is over.
  setInterval(() => {
    if (watching.size > 0 && runs.running().length > 0) void lookForMade();
  }, MADE_EVERY_MS).unref();
  setInterval(() => {
    if (apps === undefined || (watching.size === 0 && apps.state().app === undefined)) return;
    void apps.look().then((now) => {
      if (now === inUse) return;
      inUse = now;
      changed();
    });
  }, IN_USE_EVERY_MS).unref();

  setInterval(() => bringWaiting(serviceOf(root, settings.project)), WAITING_EVERY_MS).unref();

  const leave = (code: number) => {
    runs.stopAll();
    apps?.stop();
    NodeProcess.exit(code);
  };
  const forget = () => {
    runs.stopAll();
    apps?.stop();
    const service = serviceOf(root, settings.project);
    NodeFS.rmSync(place.temp, { recursive: true, force: true });
    NodeFS.rmSync(settingsFile(root), { force: true });
    try {
      NodeFS.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows keeps a folder a program still stands in; it is empty of anything that starts this.
    }
    uninstall(service, true);
    NodeProcess.exit(LEFT_FOR_GOOD);
  };

  const server = NodeHttp2.createServer({ settings: { initialWindowSize: WINDOW } });
  const answer = (to: NodeHttp2.ServerHttp2Stream, value: unknown, status = 200) => {
    to.respond({ ":status": status });
    to.end(JSON.stringify(value));
  };
  /** The folder a call means: its copy when there is one, else the Mate's whole folder. */
  const folderOf = (copy: string | undefined): string => {
    const path = copy === undefined ? undefined : inside(place.workspace, copy);
    return path !== undefined && NodeFS.existsSync(path) ? path : place.workspace;
  };

  const serve = async (
    stream: NodeHttp2.ServerHttp2Stream,
    headers: NodeHttp2.IncomingHttpHeaders,
  ) => {
    const url = new URL(headers[":path"] ?? "/", "http://computer");
    const [, first = "", id = "", part] = url.pathname.split("/");
    const route = `${headers[":method"]} /${first}`;
    if (first === "copy" || first === "get") {
      if (hand === undefined) return answer(stream, "Not ready.", 503);
      return forward(hand, stream, headers);
    }
    if (route === "GET /state") return answer(stream, state());
    if (route === "GET /events") {
      stream.respond({ ":status": 200 });
      let last = "";
      const tell = () => {
        const now = JSON.stringify(state());
        if (now === last || stream.destroyed) return;
        last = now;
        stream.write(`${now}\n`);
      };
      watching.add(tell);
      stream.on("close", () => watching.delete(tell));
      tell();
      await lookForMade();
      return;
    }
    if (route === "PUT /program") {
      const bytes = await readAll(stream);
      NodeFS.writeFileSync(`${PROGRAM}.new`, bytes);
      NodeFS.renameSync(`${PROGRAM}.new`, PROGRAM);
      answer(stream, true);
      // Started again by the system, or by the copy that keeps it running, as the new one.
      stream.on("close", () => setTimeout(() => leave(0), LAST_WORD_MS));
      return;
    }
    if (route === "POST /runs") {
      const asked = await readJson<{ line: string; copy?: string; label?: string }>(stream);
      const cwd = folderOf(asked.copy);
      return answer(stream, {
        id: runs.start({ line: asked.line, cwd, label: asked.label }),
        copied: asked.copy === undefined || cwd !== place.workspace,
      });
    }
    if (first === "runs" && !runs.has(id)) return answer(stream, "No such run.", 404);
    if (route === "GET /runs") {
      stream.respond({ ":status": 200 });
      await runs.follow(id, Number(url.searchParams.get("from") ?? 0), stream);
      stream.end();
      return;
    }
    if (route === "DELETE /runs") return answer(stream, runs.stop(id));
    if (route === "PUT /runs" && part === "input") {
      const input = runs.input(id);
      if (input !== undefined) stream.pipe(input);
      stream.on("end", () => answer(stream, true));
      return;
    }
    if (route === "POST /apps") {
      const { on, mate } = await readJson<{ on: boolean; mate?: string }>(stream);
      void apps?.setAllowed(on, mate);
      return answer(stream, apps !== undefined);
    }
    if (route === "POST /open" || route === "POST /device") {
      const asked = await readJson<{ copy?: string; app?: string; words?: ReadonlyArray<string> }>(
        stream,
      );
      stream.respond({ ":status": 200 });
      if (apps === undefined) {
        stream.write(
          piece(ERR, Buffer.from("Seeing and using apps works on a Mac only, for now.\n")),
        );
        stream.end(piece(END, Buffer.from(JSON.stringify({ code: 69 }))));
        return;
      }
      return first === "open"
        ? apps.open(folderOf(asked.copy), asked.app ?? "", stream)
        : apps.device(asked.words ?? [], stream);
    }
    if (route === "POST /press") {
      const press = await readJson<Press>(stream);
      return answer(stream, apps === undefined ? {} : await apps.press(press));
    }
    if (route === "GET /window") {
      // The Mate's own look at it is work with it.
      const own = url.searchParams.has("own");
      if (own) apps?.work();
      const app = apps?.state().apps === "on" ? apps.state().app : undefined;
      if (apps === undefined || app === undefined) return answer(stream, "No app is open.", 404);
      stream.respond({ ":status": 200 });
      if (!own) {
        pictures.add(stream);
        stream.on("close", () => pictures.delete(stream));
      }
      return streamWindow(app, apps.streamer(), own, stream, own ? undefined : apps.shows);
    }
    if (route === "POST /forget") {
      answer(stream, true);
      stream.on("close", () => setTimeout(forget, LAST_WORD_MS));
      return;
    }
    answer(stream, "Not found.", 404);
  };
  server.on("stream", (stream, headers) => {
    stream.on("error", () => {});
    serve(stream, headers).catch((error: unknown) => {
      if (stream.destroyed) return;
      if (stream.headersSent) return stream.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
      answer(stream, error instanceof Error ? error.message : String(error), 500);
    });
  });

  startHand();
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => leave(0));
  // The keeper is gone, and the next one starts a program of its own.
  process.on("disconnect", () => leave(0));
  let linked = "";
  await keepLink({
    host: settings.host,
    hello: () => ({ project: settings.project, id: settings.id, claim: settings.claim }),
    server,
    cwd: NodePath.dirname(root),
    through: settings.through,
    said: (link, words) => {
      if (link === "connected" && settings.claim) {
        const { way } = settings;
        settings = {
          ...settings,
          claim: false,
          ...(way === undefined ? {} : { way: { ...way, code: undefined } }),
        };
        writeSettings(root, settings);
      }
      // Why there is no link may change while there is none: the last reason is the one to tell.
      if (link + words === linked) return;
      linked = link + words;
      NodeFS.writeFileSync(linkFile(root), JSON.stringify({ state: link, words, held }));
    },
  });
  forget();
};

const ALONE_WAIT_MS = 5_000;

/**
 * Whether this is the only keeper of this computer's program. Windows starts what is in its Run key
 * some time after sign-in, so a line pasted before that would leave two of them; the name of a pipe is
 * one process's at a time and goes with it. The wait is for one that `install` has just stopped.
 */
const alone = async (root: string): Promise<boolean> => {
  if (SYSTEM !== "windows") return true;
  const name = `\\\\.\\pipe\\zerops-mate-${readSettings(root).id}`;
  for (const since = Date.now(); Date.now() - since < ALONE_WAIT_MS;) {
    const got = await new Promise<boolean>((resolve) => {
      const server = NodeNet.createServer((caller) => caller.destroy());
      server.once("error", () => resolve(false));
      server.listen(name, () => resolve(true));
    });
    if (got) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
};

/** Runs the program again whenever it ends, until it ends for good. */
const supervise = async (root: string): Promise<void> => {
  if (!(await alone(root))) return;
  writePid(root, "supervise");
  let child: NodeChildProcess.ChildProcess | undefined;
  // Whoever stops the keeper stops what it keeps, or that would run on beside the next one.
  process.on("SIGTERM", () => {
    child?.kill();
    NodeProcess.exit(0);
  });
  const start = () => {
    child = NodeChildProcess.spawn(NodeProcess.execPath, [PROGRAM, "run", root], {
      cwd: NodePath.dirname(root),
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () => NodeProcess.exit(1));
    child.on("close", (code) => {
      if (code === LEFT_FOR_GOOD) NodeProcess.exit(0);
      setTimeout(start, 3_000);
    });
  };
  start();
};

const SETUP_WAIT_MS = 45_000;

const linkOf = (root: string): { state: string; words: string; held: boolean } | undefined =>
  NodeFS.existsSync(linkFile(root))
    ? JSON.parse(NodeFS.readFileSync(linkFile(root), "utf8"))
    : undefined;

/**
 * Puts the settings in place, starts the program and waits until the Mate has this computer. One that
 * runs something already is left at it: starting it again would end that, and it finds the Mate itself.
 */
const setup = async (word: string): Promise<void> => {
  const given = JSON.parse(Buffer.from(word, "base64url").toString("utf8")) as Pick<
    Settings,
    "project" | "host" | "through"
  > & { readonly way?: Pick<Way, "address" | "mate"> };
  const root = NodePath.dirname(PROGRAM);
  const before = NodeFS.existsSync(settingsFile(root)) ? readSettings(root) : undefined;
  const workspace = NodePath.join(NodeOS.homedir(), "ZeropsMate", given.project);
  const working =
    before?.host === given.host &&
    before.way?.mate === given.way?.mate &&
    programRuns(root) &&
    anyRuns(NodePath.join(root, "runs")) &&
    // Another computer has its place at the Mate: only a new start claims it back.
    linkOf(root)?.state !== "elsewhere";
  // Another Mate, though of the same project, gets another key: one that is lost opens one pair.
  const way: Way | undefined =
    given.way === undefined
      ? undefined
      : {
          ...given.way,
          identity: before?.way?.mate === given.way.mate ? before.way.identity : makeIdentity(),
          // Not an argument: every program of the person's sees those.
          code: NodeFS.readFileSync(0, "utf8").trim(),
          proxy: proxyOf(NodeProcess.env),
        };
  let kept = true;
  if (!working) {
    NodeFS.mkdirSync(workspace, { recursive: true });
    writeSettings(root, {
      apps: false,
      ...before,
      ...given,
      ...(way === undefined ? { way: undefined } : { way, through: throughWay(root) }),
      id:
        way === undefined
          ? (before?.id ?? NodeCrypto.randomBytes(12).toString("hex"))
          : computerId(digestOf(way.identity)),
      claim: true,
      workspace,
      path: NodeProcess.env["PATH"] ?? NodeProcess.env["Path"] ?? "",
    });
    NodeFS.rmSync(linkFile(root), { force: true });
    kept = install(serviceOf(root, given.project));
  }
  for (const since = Date.now(); Date.now() - since < SETUP_WAIT_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const link = linkOf(root);
    if (link?.state !== "connected") continue;
    console.log(`\nConnected. The ${APP_NAME} is running.`);
    console.log(
      link.held
        ? `Your Mate works in ${workspace} and can't open your other files.`
        : `Your Mate works in ${workspace}. This computer can't keep it there, so it can open your other files too.`,
    );
    if (!kept || (SYSTEM !== "windows" && way === undefined)) {
      console.log("After a restart, connect this computer again from Your computers in Mate.");
    }
    console.log("You can close this window and go back to Mate.");
    return;
  }
  const why = linkOf(root)?.words ?? "";
  console.error(
    `\nThe ${APP_NAME} is set up, but your Mate does not answer it yet.${why === "" ? "" : ` ${why}`} It keeps trying. If Your computers in Mate does not show this computer in a minute, paste the line again.`,
  );
  NodeProcess.exit(1);
};

const [, , word, argument = ""] = NodeProcess.argv;
switch (word) {
  case "setup":
    await setup(argument);
    break;
  case "run":
    await run(argument);
    break;
  case "supervise":
    // Windows' own starter names the folder with a dot at its end.
    await supervise(NodePath.resolve(argument));
    break;
  case "way": {
    const { way, project } = readSettings(argument);
    NodeProcess.exit(way === undefined ? 64 : await dial(way, project));
    break;
  }
  case "files":
    await serveFiles(argument);
    break;
  default:
    console.error(
      "This is the Zerops Mate Connector. Connect this computer from Your computers in Mate.",
    );
    NodeProcess.exit(64);
}
