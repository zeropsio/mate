// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off globalTimers:off
/**
 * The program on the person's computer: one file, run by a Node.js of its own, the same on a Mac, a
 * Windows PC and a Linux machine. It comes from our own address, and so does its next version
 * (`update.ts`); one connected before levels gets its first such one from its Mate (`PUT /program`).
 *
 * `connect <project> <host> <level> <who> <address>/<word>` has their Mate let this computer into the
 * project's network, asks the person last for what the line allows, and then puts it in place and starts
 * it (`setup <settings>` is the same as an older Mate sends it, asking nothing); `run <root>` is it, or
 * on a Mac what keeps one for each project (`keeper.ts`); `supervise <root>` keeps it running where the system does not;
 * `files <folder> <reach>` is its hand in the Mate's folder; `check` says that this file starts, and
 * `ready <root>` that it has all it needs to take over there.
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

import type { ZeropsComputerLevel, ZeropsComputerSystem } from "@t3tools/contracts";
import { listedName } from "@t3tools/shared/macAccess";

import type { Way } from "../entry.ts";
import {
  END,
  ERR,
  ENDED_HERE_WORDS,
  FILES_ONLY_WORDS,
  forward,
  type HandsAnswer,
  type HandsAsked,
  type HostMade,
  type HostState,
  MORE_THERE_WORDS,
  OVER_WORDS,
  piece,
  type Press,
  socketOf,
  STOPPED_WORDS,
  WINDOW,
} from "../wire.ts";
import { allowedIn, makeAllowed } from "./allowed.ts";
import { type Apps, makeApps, somebodyAtIt } from "./apps.ts";
import { makeGoAhead } from "./goAhead.ts";
import { lowered, makeBeside } from "./beside.ts";
import {
  canConfine,
  confine,
  type Command,
  type Confinement,
  CONTAINER_SOCKETS,
  NO_DEBUGGER,
} from "./confine.ts";
import {
  type Allows,
  chosenBy,
  type Connecting,
  keyOf,
  howLongFor,
  howLongOf,
  pressedReturn,
  questionFor,
  readConnecting,
  typedAt,
} from "./connect.ts";
import { inside, type Reach, serveFiles } from "./files.ts";
import { keep } from "./keeper.ts";
import {
  choiceWaits,
  chosenLost,
  type Chosen,
  leaveChosen,
  levelIn,
  loanIn,
  makeLevel,
  noteRan,
  ranIn,
  saidYes,
  takeChosen,
} from "./level.ts";
import { keepLink } from "./link.ts";
import { RELEASE } from "./release.ts";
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
  macAsked,
  macAsksAgain,
  nameStarter,
  newAppWaits,
  placeCommand,
  programRuns,
  startedByApp,
  type Service,
  uninstall,
  whenItStops,
  writePid,
} from "./service.ts";
import { readSettings, type Settings, settingsFile, writeSettings } from "./settings.ts";
import {
  here,
  keepSign,
  lentWords,
  type PressedHere,
  saysLoan,
  signPart,
  takePressed,
  writePart,
} from "./sign.ts";
import { makeStop, stoppedIn } from "./stop.ts";
import { endLoan, lend, type Loan, type LoanKind, loanWords, makeLoan } from "./loan.ts";
import {
  addressOf,
  CHECK_WORDS,
  digestOf,
  nextProgram,
  readyWell,
  startsWell,
  trustSystem,
} from "./update.ts";
import {
  type AskedAs,
  askOnce,
  hasWay,
  heldBack,
  LET_IN_AGAIN,
  makeWay,
  mateAddress,
  waitForWay,
} from "./way.ts";
import { streamWindow } from "./window.ts";

const SYSTEM: ZeropsComputerSystem =
  NodeProcess.platform === "darwin"
    ? "mac"
    : NodeProcess.platform === "win32"
      ? "windows"
      : "linux";
/** How often it looks for what the person pressed on the computer itself. */
const HERE_EVERY_MS = 1_000;
const MADE_EVERY_MS = 4_000;
const IN_USE_EVERY_MS = 3_000;
/** How often a new build of the app, or a new PATH, looks whether what it waits for has ended. */
const WAITING_EVERY_MS = 60_000;
/** How often it looks for its next version, and how long each one is kept at least. */
const NEXT_EVERY_MS = 3_600_000;
/** A Mate that offers another program has it look sooner. */
const OFFERED_EVERY_MS = 600_000;
/** A computer that cannot reach its Mate inside asks outside whether it was forgotten, this often at most. */
const FORGOTTEN_EVERY_MS = 600_000;
/** An answer is on its way for a moment after its stream closed: the program ends after it. */
const LAST_WORD_MS = 300;
/** How the Mate is told that the person stopped it here, or does not let it do this. */
const STOPPED = 409;
/** How far the hand in the Mate's folder reaches. */
const REACH: Readonly<Record<ZeropsComputerLevel, Reach>> = {
  before: "held",
  files: "plain",
  programs: "full",
};
/** The next version, until nothing runs that its start would end. */
const NEXT = "program-next.mjs";
/** Asks a new start of the program would cut before their answer. */
const CUT_BY_A_START = new Set([
  "copy",
  "get",
  "list",
  "open",
  "device",
  "press",
  "files-only",
  "way",
]);
const PROGRAM = NodePath.resolve(NodeProcess.argv[1] ?? "");

const linkFile = (root: string) => NodePath.join(root, "link.json");
/** A write the disk refuses ends nothing: the program goes on by what it knows. */
const tryWrite = (write: () => void) => {
  try {
    write();
  } catch (error) {
    console.error(error);
  }
};
const serviceOf = (root: string, project: string, program = PROGRAM): Service => ({
  system: SYSTEM,
  project,
  node: NodeProcess.execPath,
  program,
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

const placeOf = (root: string, settings: Settings, level: ZeropsComputerLevel): Confinement => {
  // A socket's path has about a hundred characters, so the temporary folder's name is short.
  const temp = NodePath.join(
    SYSTEM === "windows" ? NodeOS.tmpdir() : "/tmp",
    `zerops-mate-${settings.id.slice(0, 8)}`,
  );
  NodeFS.mkdirSync(temp, { recursive: true, mode: 0o700 });
  // Only a held run has a home of its own; the person's exchange folder stays theirs to read.
  NodeFS.mkdirSync(NodePath.join(settings.workspace, ...(level === "before" ? [".home"] : [])), {
    recursive: true,
  });
  return {
    system: SYSTEM,
    home: NodeFS.realpathSync(NodeOS.homedir()),
    workspace: NodeFS.realpathSync(settings.workspace),
    temp: NodeFS.realpathSync(temp),
    // The program and the Node.js it runs on, which stand beside the person's own files.
    reads: [PROGRAM, NodePath.dirname(NodePath.dirname(NodeFS.realpathSync(NodeProcess.execPath)))],
    own: NodePath.join(toolsIn(root), "Zerops Mate"),
    hidden: SYSTEM === "linux" ? CONTAINER_SOCKETS.filter((path) => NodeFS.existsSync(path)) : [],
  };
};

/** The program's own surroundings, with the search path of the person's terminal. */
const ownEnv = (settings: Settings): Record<string, string> => ({
  // A service on a Mac starts without one, and then programs take text for ASCII.
  ...(SYSTEM === "windows" ? {} : { LANG: "en_US.UTF-8" }),
  ...Object.fromEntries(
    Object.entries(NodeProcess.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0].toLowerCase() !== "path",
    ),
  ),
  [SYSTEM === "windows" ? "Path" : "PATH"]: [
    settings.path,
    NodePath.dirname(NodeProcess.execPath),
  ].join(NodePath.delimiter),
});

/** What a held run finds around it: the person's programs, and a home and a temporary folder of its own. */
const runEnv = (settings: Settings, place: Confinement): Record<string, string> => {
  const own = NodePath.join(place.workspace, ".home");
  const { PATH: path = "" } = ownEnv(settings);
  if (SYSTEM === "windows") {
    return { ...ownEnv(settings), TEMP: place.temp, TMP: place.temp };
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
  const allowed = makeAllowed(root);
  let settings = readSettings(root);
  // Ends here when it moved: the one the keeper started goes on.
  if (joinKeeper(serviceOf(root, settings.project))) NodeProcess.exit(LEFT_FOR_GOOD);
  /** Keeps what changed; a line pasted meanwhile may have changed the rest. */
  const change = (next: Partial<Settings>) => {
    settings = { ...settings, ...next };
    writeSettings(root, { ...readSettings(root), ...next });
  };
  const listedAs = startedByApp(root) ? APP_NAME : undefined;
  writePid(root, "run");
  nameStarter(serviceOf(root, settings.project));
  const level = makeLevel(root);
  const { asksMac, lost } = takeChosen(root, level, allowed);
  const place = placeOf(root, settings, level.now());
  const stopSharing = SYSTEM === "mac" && placeTools(root);
  const held = canConfine(place, NodeProcess.execPath, settingsFile(root));
  const digest = digestOf(NodeFS.readFileSync(PROGRAM));
  /** What a Mate offered in place of this program: heard, so that an older one is content, never run. */
  let offered: string | undefined;
  /** The next version is here and waits for what runs to end; `handed` by the Mate, which knows its hour. */
  let next = false;
  let handed = false;
  /** Under `programs` nothing is held: there the person lent the Mate their account. */
  const hold = (command: Command): Command =>
    confine(place, command, held && level.now() !== "programs");
  const env = () => (level.now() === "programs" ? ownEnv(settings) : runEnv(settings, place));
  const about = describe();
  const way = makeWay({ root, system: SYSTEM, from: settings.from });
  /** Something of the Mate's runs here or is on its way. */
  let goes = () => false;
  const loan = makeLoan(root, { works: () => goes(), lost });
  const stop = makeStop(root, loan);
  const goAhead = makeGoAhead();
  const screen = screenOf(settings.project);
  let made: ReadonlyArray<HostMade> = [];
  let inUse = false;
  const watching = new Set<() => void>();
  /** The tabs' pictures of the app's window. */
  const pictures = new Set<NodeHttp2.ServerHttp2Stream>();
  /** The Mate's own looks at it. */
  const looks = new Set<NodeHttp2.ServerHttp2Stream>();
  const appInUse = NodePath.join(root, APP_IN_USE);
  NodeFS.rmSync(appInUse, { force: true });
  const changed = () => {
    if (apps?.state().app === undefined) {
      tryWrite(() => NodeFS.rmSync(appInUse, { force: true }));
      for (const picture of pictures) picture.close();
    } else tryWrite(() => NodeFS.writeFileSync(appInUse, ""));
    if (apps?.state().apps !== "on") for (const look of looks) look.close();
    for (const tell of watching) tell();
  };

  // The hand in the Mate's folder, started again when it ends: with the reach that is allowed then.
  let hand: NodeHttp2.ClientHttp2Session | undefined;
  let endHand = () => {};
  const startHand = () => {
    const now = level.now();
    const own = {
      file: NodeProcess.execPath,
      args: [NO_DEBUGGER, PROGRAM, "files", place.workspace, REACH[now]],
    };
    const { file, args } = now === "programs" ? own : hold(own);
    const child = NodeChildProcess.spawn(file, [...args], {
      cwd: place.workspace,
      env: env(),
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    child.on("error", () => {});
    let session: NodeHttp2.ClientHttp2Session | undefined;
    let ended = false;
    endHand = () => {
      ended = true;
      session?.destroy();
      if (hand === session) hand = undefined;
      child.kill("SIGKILL");
    };
    void socketOf(child.stdout, child.stdin).then((pipes) => {
      if (ended) return pipes.destroy();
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
    held: (command) => lowered(SYSTEM, hold(command)),
    started: (pid) => beside.started(pid),
    changed: () => {
      changed();
      if (watching.size > 0) void lookForMade();
    },
  });
  const beside = makeBeside({
    system: SYSTEM,
    groups: runs.groups,
    somebody: () => somebodyAtIt(screen),
  });
  const apps: Apps | undefined =
    SYSTEM === "mac"
      ? makeApps({
          root,
          workspace: place.workspace,
          path: settings.path,
          listedAs: listedName(listedAs),
          version: about.version,
          allowed: allowed.now(),
          screen,
          goAhead,
          closed: stop.why,
          keep: allowed.set,
          changed,
          granted: () => macAsked(root),
        })
      : undefined;

  goes = () => stop.lends() || runs.running().length > 0;

  /** What the person allows here, as the page says it. */
  const levelNow = () => {
    const now = level.now();
    const yes = level.yes();
    const files = now === "files";
    return {
      level: now,
      ...(yes === undefined ? {} : { allowed: yes }),
      ...(level.unkept() ? { levelUnkept: true } : {}),
      ...(files && runs.running().length > 0 ? { levelEnding: true } : {}),
      ...(files && ranIn(root) ? { ran: true } : {}),
    };
  };
  const state = (): HostState => {
    const seen = apps?.state();
    const stopped = stop.held();
    return {
      computer: {
        ...about,
        ...(stopped === undefined ? {} : { stopped }),
        ...(stop.here() ? { stoppedHere: true as const } : {}),
        loan: loan.now(),
        system: SYSTEM,
        confined: held && level.now() !== "programs",
        apps: seen?.apps ?? "none",
        ...(seen?.settingUp ? { settingUp: true } : {}),
        missing: seen?.missing ?? [],
        ...(allowed.now() && macAsksAgain(root) ? { asksAgain: true } : {}),
        ...(allowed.unkept() ? { appsOffUnkept: true } : {}),
        ...(stopSharing ? { stopSharing } : {}),
        ...(listedAs === undefined ? {} : { listedAs }),
        ...levelNow(),
      },
      runs: runs.running(),
      made,
      inUse,
      ...(apps === undefined ? {} : { hands: true as const }),
      ...(seen?.app === undefined ? {} : { app: seen.app }),
      ...(newAppWaits() || next ? { appWaits: true } : {}),
      // Until it dials by the way it was given, it is here by the computer's VPN.
      ...(way.entry() === undefined
        ? {}
        : { entry: { ...way.entry()!, ...(moved ? { waiting: true as const } : {}) } }),
      program: offered ?? digest,
      ...(RELEASE === undefined ? {} : { release: RELEASE.version }),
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

  /** The person's Stop, wherever they pressed it. */
  const stopAll = async (here = false) => {
    const kept = stop.press(here);
    apps?.halt();
    changed();
    return { left: await runs.stopEach(STOPPED_WORDS), kept };
  };
  const goOn = (named: number): string | undefined => {
    const refused = stop.goOn(named);
    if (refused === undefined && stop.why() === undefined) apps?.goOn();
    changed();
    return refused;
  };
  /** The person lends it once more, for this work from now. */
  let unlent = lost;
  const lendHere = (kind: LoanKind) => {
    try {
      level.passOver();
      if (level.waiting.unkept()) throw new Error("What a line left here can't be taken away.");
      lend(root, { kind, by: NodeOS.userInfo().username, at: Date.now() });
      unlent = false;
    } catch (error) {
      console.error(error);
      unlent = true;
    }
  };
  /** Cuts what the end of a loan ends and says so, and lets the apps start once it is lent again. */
  let lent = "";
  const lookAtLoan = () => {
    if (stop.look() && stop.why() === undefined) apps?.goOn();
    const now = JSON.stringify(loan.now());
    if (now === lent) return;
    lent = now;
    if (loan.open()) unlent = false;
    changed();
  };
  /** What the person pressed on this computer itself. */
  const pressedHere = async (pressed: PressedHere): Promise<void> => {
    if (pressed.act === "stop") await stopAll(true);
    if (pressed.act === "lend" || (pressed.act === "go-on" && pressed.lends)) lendHere("work");
    if (pressed.act === "heard" && loan.now().before) lendHere("always");
    if (pressed.act === "go-on") goOn(pressed.stopped);
    lookAtLoan();
    if (pressed.act === "end-runs") {
      apps?.halt();
      await runs.stopEach(ENDED_HERE_WORDS);
      if (stop.why() === undefined) apps?.goOn();
    }
    changed();
  };
  let part = "";
  let away: string | undefined;
  /** The app it uses, and since when. */
  let using: { readonly app: string; readonly startedAt: number } | undefined;
  const tellSign = () => {
    const { app } = apps?.state() ?? {};
    if (app !== using?.app) using = app === undefined ? undefined : { app, startedAt: Date.now() };
    const now = signPart({
      who: settings.who ?? "your Mate",
      system: SYSTEM,
      level: level.now(),
      apps: allowed.now(),
      stopped: stop.held(),
      loan: loan.now(),
      doing: [
        ...(using === undefined
          ? []
          : [
              {
                label: `Using ${NodePath.basename(using.app, ".app")}`,
                startedAt: using.startedAt,
              },
            ]),
        ...runs.running(),
      ],
      unlent,
      now: Date.now(),
      away,
    });
    if (JSON.stringify(now) === part) return;
    writePart(root, now);
    part = JSON.stringify(now);
  };
  setInterval(() => {
    lookAtLoan();
    tryWrite(tellSign);
    const pressed = takePressed(root);
    if (pressed !== undefined) void pressedHere(pressed).catch(console.error);
  }, HERE_EVERY_MS).unref();
  // A try of the program on one machine puts nothing on that machine's screen.
  if (settings.through === undefined) {
    keepSign({ system: SYSTEM, root, opens: addressOf(undefined) ?? "" });
    tryWrite(() => placeCommand(serviceOf(root, settings.project)));
  }

  const leave = (code: number) => {
    runs.stopAll();
    apps?.stop();
    allowed.settle();
    if (level.unkept()) level.settle();
    NodeProcess.exit(code);
  };
  /** Answers on their way that a new start would cut. */
  const busy = new Set<NodeHttp2.ServerHttp2Stream>();
  const anyOpen = () => runs.running().length > 0 || apps?.state().app !== undefined;
  const works = () => anyOpen() || busy.size > 0;
  /** Puts the next version in place once nothing here would be cut by it. */
  const takeNext = () => {
    if (!next || works()) return;
    // A way came after this version was looked at: it needs its tunnel here now, too.
    if (way.known() && !nextByWay) {
      next = false;
      lookedAt = 0;
      return look();
    }
    // Two versions that take turns on the web never have this computer start over and over.
    if (!handed && Date.now() - NodeFS.statSync(PROGRAM).mtimeMs < NEXT_EVERY_MS) return;
    NodeFS.renameSync(NodePath.join(root, NEXT), PROGRAM);
    leave(0);
  };
  /** Whether a program at `file` may take over: with a way of its own here, only once it has its tunnel too. */
  const mayTake = async (file: string) => {
    nextByWay = way.known();
    return !nextByWay || (await readyWell(NodeProcess.execPath, file, root));
  };
  let nextByWay = false;
  /** Gets the tunnel and this computer's key, so that the page can offer a way of its own to one without. */
  const getReady = async () => {
    if (settings.through !== undefined || way.key() !== undefined) return;
    if (typeof (await way.ready()) !== "string") return;
    if (!next) way.tidy();
    changed();
  };
  let cutLink = () => {};
  let moved = false;
  /** Links again by the way it was just given, once no answer on its way is cut by that. */
  const takeWay = () => {
    if (!moved || busy.size > 0) return;
    moved = false;
    cutLink();
  };
  let askedAt = 0;
  /** The Mate says that Zerops no longer has this computer's key. */
  let keyGone = false;
  /** Asks the Mate from outside, by this computer's key alone, why its network does not let it in. */
  const forgotten = async (): Promise<boolean> => {
    const key = way.key();
    const mate = way.mate();
    if (key === undefined || mate === undefined) return false;
    if (Date.now() - askedAt < FORGOTTEN_EVERY_MS) return false;
    askedAt = Date.now();
    const said = await askOnce(mate, { key, name: about.name, system: SYSTEM });
    if (said === undefined || said === "old") return false;
    keyGone = said.answer === "unknown";
    if (keyGone) away = LET_IN_AGAIN;
    // The project's end of it may have moved.
    if (said.answer === "way") way.take(said.way, mate);
    return said.answer === "forgotten";
  };
  let lookedAt = 0;
  const lookForNext = async () => {
    if (Date.now() - lookedAt < OFFERED_EVERY_MS) return;
    lookedAt = Date.now();
    const bytes = await nextProgram(settings.from, digest);
    if (bytes === undefined) return;
    const file = NodePath.join(root, NEXT);
    // Cut short, it is no version to take, also where one waited there whole before.
    next = false;
    NodeFS.writeFileSync(file, bytes);
    next = startsWell(NodeProcess.execPath, file) && (await mayTake(file));
    takeNext();
    changed();
  };
  const look = () => void getReady().then(lookForNext).catch(console.error);
  trustSystem();
  look();
  setInterval(look, NEXT_EVERY_MS).unref();
  setInterval(() => {
    if (allowed.unkept() || level.unkept() || loan.unkept()) {
      loan.settle();
      allowed.settle();
      level.settle();
      changed();
    }
    tryWrite(takeNext);
    takeWay();
    bringWaiting(serviceOf(root, settings.project));
    // A line pasted while something ran here left a new PATH: started again, the program has it.
    if (!works() && readSettings(root).path !== settings.path) leave(0);
  }, WAITING_EVERY_MS).unref();
  const forget = () => {
    runs.stopAll();
    apps?.stop();
    // First: what the disk leaves of this folder may not hold a yes.
    allowed.set(false);
    level.lower();
    const service = serviceOf(root, settings.project);
    NodeFS.rmSync(place.temp, { recursive: true, force: true });
    NodeFS.rmSync(settingsFile(root), { force: true });
    cutLink();
    // Before the rest of the folder: this computer's key into the project.
    tryWrite(way.forget);
    try {
      // The tunnel ends some seconds after its link, and Windows keeps a program that runs.
      NodeFS.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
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
    const goesOn = stop.admit();
    /** Whether the Mate may run or open something here, read from the disk each time it is asked. */
    const may = () => goesOn() && level.now() !== "files";
    /** The same right where the Mate acts, which is work of its own: to ask alone is none. */
    const acts = (mayNow = may) => {
      const now = mayNow();
      if (now) loan.worked();
      return now;
    };
    const refuse = () =>
      answer(
        stream,
        stop.why() ?? (level.now() === "files" ? FILES_ONLY_WORDS : STOPPED_WORDS),
        STOPPED,
      );
    if (CUT_BY_A_START.has(first) || part === "input") {
      busy.add(stream);
      stream.on("close", () => {
        busy.delete(stream);
        if (next) setTimeout(() => tryWrite(takeNext), LAST_WORD_MS);
        setTimeout(takeWay, LAST_WORD_MS);
      });
    }
    if (first === "copy" || first === "get" || first === "list") {
      if (hand === undefined) return answer(stream, "Not ready.", 503);
      // The person's own page still shows them what was made after a Stop, and is no work of the Mate's.
      if (first === "get" && url.searchParams.has("shown")) {
        if (!loan.open()) return answer(stream, OVER_WORDS, STOPPED);
        stop.lend(stream, true);
      } else {
        if (!acts(goesOn)) return refuse();
        stop.lend(stream);
      }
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
      if (level.now() !== "before" || RELEASE !== undefined) {
        offered = digestOf(bytes);
        answer(stream, true);
        return look();
      }
      const file = NodePath.join(root, NEXT);
      // As above: cut short, it is no version to take.
      next = false;
      NodeFS.writeFileSync(file, bytes);
      next = await mayTake(file);
      handed = next;
      changed();
      answer(stream, true);
      // Started again by the system, or by the copy that keeps it running, as the new one.
      stream.on("close", () => setTimeout(() => tryWrite(takeNext), LAST_WORD_MS));
      return;
    }
    if (route === "PUT /way") {
      const given = await readJson<{ way: Way; mate?: string }>(stream);
      const mate = mateAddress(given.mate);
      if (!(await way.tries(given.way, settings.host))) {
        return answer(stream, {
          refused:
            "This computer could not reach the Mate that way, so it stays connected as before.",
        });
      }
      way.take(given.way, mate);
      moved = true;
      changed();
      return answer(stream, {});
    }
    if (route === "POST /stop") return answer(stream, await stopAll());
    if (route === "POST /files-only") {
      level.lower();
      endHand();
      void apps?.setAllowed(false);
      changed();
      const left = await runs.stopEach(FILES_ONLY_WORDS);
      changed();
      return answer(stream, { left, kept: !level.unkept() });
    }
    if (route === "POST /lend-less") {
      level.passOver();
      const kept = loan.shorten() && !level.waiting.unkept();
      lookAtLoan();
      return answer(stream, { kept });
    }
    if (route === "POST /go-on") {
      const refused = goOn((await readJson<{ stopped: number }>(stream)).stopped);
      return answer(stream, refused === undefined ? {} : { refused });
    }
    if (route === "POST /runs") {
      const asked = await readJson<{ line: string; copy?: string; label?: string }>(stream);
      if (!acts()) return refuse();
      const cwd = folderOf(asked.copy);
      return answer(stream, {
        id: runs.start({ line: asked.line, cwd, label: asked.label }),
        copied: asked.copy === undefined || cwd !== place.workspace,
      });
    }
    if (first === "runs" && !runs.has(id)) return answer(stream, "No such run.", 404);
    if (route === "GET /runs") {
      // Read also after a Stop, whose end is in it.
      if (!loan.open()) return answer(stream, OVER_WORDS, STOPPED);
      loan.worked();
      stop.lend(stream, true);
      stream.respond({ ":status": 200 });
      await runs.follow(id, Number(url.searchParams.get("from") ?? 0), stream);
      stream.end();
      return;
    }
    if (route === "DELETE /runs") return answer(stream, runs.stop(id));
    if (route === "PUT /runs" && part === "input") {
      if (!acts()) return refuse();
      stop.lend(stream);
      const input = runs.input(id);
      if (input !== undefined) stream.pipe(input);
      stream.on("end", () => answer(stream, true));
      return;
    }
    if (route === "POST /apps") {
      const { on, mate } = await readJson<{ on: boolean; mate?: string }>(stream);
      const more = level.now() === "files" || (level.now() === "programs" && !allowed.now());
      if (on && more) return answer(stream, MORE_THERE_WORDS, STOPPED);
      void apps?.setAllowed(on, mate);
      return answer(stream, apps !== undefined);
    }
    if (route === "POST /open" || route === "POST /device") {
      const asked = await readJson<{
        copy?: string;
        app?: string;
        words?: ReadonlyArray<string>;
        pictures?: boolean;
        by?: string;
      }>(stream);
      if (!acts()) return refuse();
      stream.respond({ ":status": 200 });
      if (apps === undefined) {
        stream.write(
          piece(ERR, Buffer.from("Seeing and using apps works on a Mac only, for now.\n")),
        );
        stream.end(piece(END, Buffer.from(JSON.stringify({ code: 69 }))));
        return;
      }
      return first === "open"
        ? apps.open(folderOf(asked.copy), asked.app ?? "", stream, acts, asked.by)
        : apps.device(
            asked.words ?? [],
            folderOf(asked.copy),
            asked.pictures === true,
            stream,
            acts,
            asked.by,
          );
    }
    if (route === "POST /hands") {
      const asked = await readJson<HandsAsked>(stream);
      // Ended also while the Mate is stopped; nothing starts then.
      if (asked.seconds > 0 && !may()) return refuse();
      // Nothing there clicks or types while apps are not allowed, so no word lets it.
      const held =
        (asked.seconds === 0 || apps?.state().apps === "on") && goAhead.asked(asked) === true;
      await apps?.heard();
      return answer(stream, {
        held,
        quietMs: Math.min(apps?.quietMs() ?? 0, asked.ago),
      } satisfies HandsAnswer);
    }
    if (route === "POST /press") {
      const press = await readJson<Press>(stream);
      if (level.now() === "files") return answer(stream, { refused: FILES_ONLY_WORDS });
      return answer(stream, apps === undefined ? {} : await apps.press(press, may));
    }
    if (route === "GET /window") {
      // The Mate's own look at it is work with it.
      const own = url.searchParams.has("own");
      if (own && !acts()) return refuse();
      if (own) apps?.work();
      const no = own ? apps?.refused() : undefined;
      if (no !== undefined) return answer(stream, no, STOPPED);
      if (!loan.open()) return answer(stream, OVER_WORDS, STOPPED);
      const app = apps?.state().apps === "on" ? apps.state().app : undefined;
      if (apps === undefined || app === undefined) return answer(stream, "No app is open.", 404);
      stream.respond({ ":status": 200 });
      stop.lend(stream, !own);
      const kind = own ? looks : pictures;
      kind.add(stream);
      stream.on("close", () => kind.delete(stream));
      const seen = own ? undefined : apps.shows;
      // One from before does not hear Stop Sharing, so there is none to press: single pictures then.
      const streamer = stopSharing ? apps.streamer() : undefined;
      const ended = await streamWindow(app, streamer, own, stream, seen);
      if (ended === "unshared") await apps.setAllowed(false);
      return;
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
      if (stream.closed) return;
      if (stream.headersSent) return stream.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
      answer(stream, error instanceof Error ? error.message : String(error), 500);
    });
  });

  startHand();
  // What a Mate ran here before the person took that back, and outlived the program, ends now.
  if (level.now() === "files") void runs.stopEach(FILES_ONLY_WORDS).then(changed);
  if (asksMac) void apps?.setAllowed(true);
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
    proxy: way.proxy,
    forgotten,
    cuts: (cut) => {
      cutLink = cut;
    },
    kept: () => {
      if (settings.claim) change({ claim: false });
    },
    said: (link, words) => {
      if (link !== "connected") {
        goAhead.away();
        void apps?.heard();
      }
      if (link === "connected") keyGone = moved = false;
      away = link !== "unreachable" ? undefined : keyGone ? LET_IN_AGAIN : heldBack(words)?.short;
      if (`${link} ${words}` === linked) return;
      linked = `${link} ${words}`;
      tryWrite(() => NodeFS.writeFileSync(linkFile(root), JSON.stringify({ state: link, words })));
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
    child = NodeChildProcess.spawn(NodeProcess.execPath, [NO_DEBUGGER, PROGRAM, "run", root], {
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
const SETTLED_MS = 1_500;
const GONE_WORDS =
  "In Mate this computer was taken away meanwhile, so it is not connected. To connect it, copy a new line from Your computers in Mate.";
const workspaceOf = (project: string): string =>
  NodePath.join(NodeOS.homedir(), "ZeropsMate", project);

const linkOf = (root: string): { state: string; words: string } | undefined =>
  NodeFS.existsSync(linkFile(root))
    ? JSON.parse(NodeFS.readFileSync(linkFile(root), "utf8"))
    : undefined;

const worksNow = (root: string): boolean =>
  programRuns(root) && anyRuns(NodePath.join(root, "runs"));

/** Whether the program there has its place at this very Mate; only a new start claims back one another computer has. */
const hasPlace = (root: string, host: string): boolean =>
  NodeFS.existsSync(settingsFile(root)) &&
  readSettings(root).host === host &&
  linkOf(root)?.state !== "elsewhere";

/**
 * Puts the settings in place, starts the program and waits until the Mate has this computer. One at its
 * work that `stays` is left at it, and takes a new PATH once that ends. What was `chosen` is written already.
 */
const setUp = async (
  root: string,
  given: Pick<Settings, "project" | "host" | "through" | "levels" | "loans" | "from" | "who">,
  { stays, chosen }: { readonly stays: boolean; readonly chosen?: Chosen | undefined },
): Promise<void> => {
  const program = NodePath.join(root, "program.mjs");
  const set = () => (NodeFS.existsSync(settingsFile(root)) ? readSettings(root) : undefined);
  const before = set();
  const workspace = workspaceOf(given.project);
  const working = before !== undefined && stays && worksNow(root);
  const path = NodeProcess.env["PATH"] ?? NodeProcess.env["Path"] ?? "";
  let kept = true;
  // Read again right where it is written: the program goes on meanwhile and keeps what the person switches off.
  if (working) {
    if (before.path !== path) writeSettings(root, { ...before, ...set(), path });
  } else {
    // Files of an earlier connection, which this folder's program knows nothing more of.
    if (before === undefined && NodeFS.existsSync(workspace)) noteRan(root);
    NodeFS.mkdirSync(workspace, { recursive: true });
    if (program !== PROGRAM) {
      NodeFS.copyFileSync(PROGRAM, `${program}.new`);
      NodeFS.renameSync(`${program}.new`, program);
    }
    writeSettings(root, {
      ...set(),
      ...given,
      id: before?.id ?? NodeCrypto.randomBytes(12).toString("hex"),
      claim: true,
      workspace,
      path,
    });
    NodeFS.rmSync(linkFile(root), { force: true });
    kept = install(serviceOf(root, given.project, program));
  }
  let heldSince: number | undefined;
  for (const since = Date.now(); Date.now() - since < SETUP_WAIT_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (set() === undefined) return end(GONE_WORDS);
    const link = linkOf(root);
    if (link?.state !== "connected") {
      heldSince = undefined;
      continue;
    }
    // Its Mate first takes the link, then says whether it still has this computer.
    heldSince ??= Date.now();
    if (Date.now() - heldSince < SETTLED_MS) continue;
    console.log(`\nConnected. The ${APP_NAME} is running.`);
    console.log(allowedNow(root, workspace, chosen));
    if (readSettings(root).loans) {
      const loan = loanIn(root);
      console.log(
        loan.over === undefined ? `${lentWords(loan, SYSTEM, Date.now()).join(" ")}.` : NOT_LENT,
      );
    }
    if (!kept) {
      console.log("After a restart, connect this computer again from Your computers in Mate.");
    }
    const stops = whenItStops(serviceOf(root, given.project));
    if (stops !== undefined) console.log(stops);
    if (stoppedIn(root) !== undefined) {
      console.log(
        "You stopped your Mate here, and it stays stopped. Let it go on in Your computers in Mate.",
      );
    }
    if (SYSTEM === "linux") {
      console.log("Here, ~/.local/bin/mate-connector shows what your Mate runs, and stops it.");
    }
    if (working && before.path !== path) {
      console.log("Your Mate runs something here now. Your new PATH is used once that ends.");
    }
    console.log("You can close this window and go back to Mate.");
    return;
  }
  const heard = heldBack(linkOf(root)?.words ?? "");
  if (heard !== undefined) {
    console.error(`\nThe ${APP_NAME} is set up. ${heard.long}`);
    NodeProcess.exit(1);
  }
  console.error(
    `\nThe ${APP_NAME} is set up, but your Mate does not answer it yet. It keeps trying. If Your computers in Mate does not show this computer in a minute, update your Mate if Mate offers that, then copy the line there again and paste it here.`,
  );
  NodeProcess.exit(1);
};

/** What the Mate may do here, told from what the program goes by, not from what was asked for. */
const allowedNow = (root: string, workspace: string, chosen: Chosen | undefined): string => {
  if (chosenLost(root, chosen)) {
    return "This computer couldn't save what you chose, so nothing more is allowed than before. Its disk may be full. Paste the line again.";
  }
  const level = levelIn(root);
  if (level === "files") {
    return `Your Mate can only exchange files with this computer, in ${workspace}. It can't run anything here.${ranIn(root) ? " What a Mate started here before may still go on." : ""}`;
  }
  return level === "programs"
    ? `Your Mate can use this computer's programs, files and accounts, and works in ${workspace}. Take that back any time in Your computers in Mate.`
    : `Your Mate works in ${workspace}, with this computer's programs and graphics card. That's where it works, not a lock on your other files.`;
};

const end = (words: string, code = 1): never => {
  console.error(`\n${words}`);
  NodeProcess.exit(code);
};

/**
 * Takes an earlier connection off a computer whose Mate no longer lets it in, so that it starts clean: what
 * a Return allowed then ends with it, before the same key is let in again. Its key and the tunnel stay, the
 * line asks with them. One at its work, or connected by another VPN, loses nothing.
 */
const takeOff = (root: string, project: string): boolean => {
  if (!hasWay(root) || (programRuns(root) && linkOf(root)?.state === "connected")) return false;
  // First: nothing starts a project without them.
  NodeFS.rmSync(settingsFile(root), { force: true });
  uninstall(serviceOf(root, project));
  const gone = (folder: string, stays: ReadonlyArray<string>) => {
    for (const name of NodeFS.readdirSync(folder)) {
      if (stays.includes(name)) continue;
      const options = { recursive: true, force: true, maxRetries: 8, retryDelay: 200 };
      tryWrite(() => NodeFS.rmSync(NodePath.join(folder, name), options));
    }
  };
  gone(root, ["way", "tunnel"]);
  gone(NodePath.join(root, "way"), ["key"]);
  return true;
};

/** What a line that ends before its Return left behind it. */
const changedBy = (tookOff: boolean): string =>
  tookOff
    ? "This computer's earlier connection to your Mate had ended, so it was taken off here."
    : "Nothing changed.";

/**
 * Waits until the Mate has let this computer into the project's network, or ends with why not. Nothing is
 * taken yet: what comes back takes it, after its person's Return.
 */
const letIn = async (
  root: string,
  project: string,
  from: string | undefined,
  asks: NonNullable<Connecting["asks"]>,
  /** The Mate's host, where this computer was connected before. */
  over: string | undefined,
): Promise<{ readonly take: () => void; readonly tookOff: boolean }> => {
  trustSystem();
  NodeFS.mkdirSync(root, { recursive: true, mode: 0o700 });
  const way = makeWay({ root, system: SYSTEM, from });
  const { name } = describe();
  const key = await way.ready();
  if (typeof key !== "string") return end(key.words);
  const asked: AskedAs = { key, name, system: SYSTEM, word: asks.word };
  let tookOff = false;
  const got = await waitForWay({
    asked,
    ask: () => askOnce(asks.mate, asked),
    say: (words) => console.log(words),
    anew: () => {
      tookOff = takeOff(root, project) || tookOff;
    },
  });
  if ("words" in got) return end(`${got.words} ${changedBy(tookOff)}`);
  if (!(await way.tries(got, tookOff ? undefined : over))) {
    return end(
      "This computer could not reach your Mate from this network, so nothing changed. Paste the line again, or try another network, such as a phone's hotspot.",
    );
  }
  return { take: () => way.take(got, asks.mate), tookOff };
};

/** A question that stands longer asks again: its loan counts from when it was read. */
const READ_MS = 20 * 60_000;
const NOT_LENT =
  "This computer couldn't save what you chose, so nothing is lent here now. Its disk may be full.";

const allowsIn = (root: string): Allows | undefined =>
  NodeFS.existsSync(settingsFile(root))
    ? { level: levelIn(root), apps: allowedIn(root) }
    : undefined;

/**
 * The line from the page. On a computer that is connected it changes only what its Mate may do, and waits
 * for nobody. Any other is let in first and asked last: what Return says is written whole and at once, so
 * the last Return holds, and so is for how long: a computer whose loan is over, or a new one, always hears it. Whether the Mate still lets it in, the connector learns by itself (`forgotten`).
 */
const connect = async (given: Connecting): Promise<void> => {
  const { project, host, asks: line, choice } = given;
  if (choice === "apps" && SYSTEM !== "mac") {
    return end("Seeing and using apps works on a Mac only, for now. Choose programs instead.", 64);
  }
  const root = NodePath.join(NodeOS.homedir(), ".zerops-mate", "computer", project);
  const known = allowsIn(root) !== undefined;
  const who = given.who ?? (known ? readSettings(root).who : undefined) ?? "This project's Mate";
  const connected =
    hasPlace(root, host) && programRuns(root) && linkOf(root)?.state === "connected";
  const from = NodeProcess.env["MATE_FROM"];
  if (!known && line === undefined) {
    return end(
      "This line has no code to connect a new computer with. Update your Mate, then copy the line again from Your computers in Mate.",
    );
  }
  const way =
    connected || line === undefined
      ? undefined
      : await letIn(root, project, addressOf(from) && from, line, known ? host : undefined);
  const account = NodeOS.userInfo().username;
  let answered: string | undefined;
  let ends = false;
  let howLong = given.lends;
  let shownAt = Date.now();
  let stood = loanWords(root);
  const unanswered = () =>
    end(
      `${changedBy(way?.tookOff === true)} This has to be answered with ${keyOf(SYSTEM)} in this computer's own terminal.`,
    );
  while (true) {
    const now = allowsIn(root);
    // Taken away in Mate while the question stood.
    if (known && way?.tookOff !== true && now === undefined) return end(GONE_WORDS);
    const { chosen, asks } = chosenBy(choice, now, choiceWaits(root));
    const may = chosen ?? now;
    if (may === undefined) throw new Error("A line on a new computer always chooses.");
    // A line from before loans leaves one that holds as it is.
    if (howLong === undefined && (now === undefined || loanIn(root).over !== undefined)) {
      const typed = await typedAt(SYSTEM, () => console.log(howLongFor(who, SYSTEM, Date.now())));
      if (typed === undefined) return unanswered();
      howLong = howLongOf(typed);
      continue;
    }
    if (Date.now() - shownAt > READ_MS || loanWords(root) !== stood) {
      shownAt = Date.now();
      stood = loanWords(root);
      answered = undefined;
    }
    const lends: Loan | undefined =
      howLong === undefined ? undefined : { kind: howLong, by: account, at: shownAt };
    // One at its work that knows no loans would not hold to it, so it ends for this one.
    const knows = lends === undefined || !worksNow(root) || saysLoan(root);
    const stays = way === undefined && chosen === undefined && hasPlace(root, host) && knows;
    // One at its work keeps its program. Any other gets this one, which dials by a tunnel of its own.
    if (way === undefined && hasWay(root) && !(stays && worksNow(root))) {
      trustSystem();
      const key = await makeWay({ root, system: SYSTEM, from: addressOf(from) && from }).ready();
      if (typeof key !== "string") return end(key.words);
    }
    ends ||= !stays && worksNow(root);
    const question = questionFor({
      who,
      system: SYSTEM,
      account,
      workspace: workspaceOf(project),
      may,
      connects: way !== undefined,
      lends,
      ends,
    });
    const asksNow = way !== undefined || asks || ends || lends !== undefined;
    // Asked again where Return would now do more than the person read.
    if (asksNow && question !== answered) {
      if (!(await pressedReturn(SYSTEM, () => console.log(question)))) {
        return unanswered();
      }
      answered = question;
      continue;
    }
    // Whole, as the question said it, and first: nothing an earlier line left may outlive it.
    // One that stays at its work keeps what it may do, and no start comes to take a choice.
    const said =
      !stays && answered !== undefined && may.level !== "before"
        ? saidYes({ level: may.level, apps: may.apps }, { by: account, at: Date.now() })
        : chosen;
    try {
      const left = stays || lends === undefined ? said : { ...said, loan: lends };
      if (answered !== undefined || left !== undefined) leaveChosen(root, left);
      // Last, for it holds at once.
      if (lends !== undefined && stays) lend(root, lends);
    } catch (error) {
      console.error(error);
      // The one that runs sees it at once: what held may be more than was just said.
      if (lends !== undefined) tryWrite(() => endLoan(root));
      const words =
        lends === undefined
          ? `This computer couldn't save what you chose. Its disk may be full. ${changedBy(way?.tookOff === true)}`
          : NOT_LENT;
      return end(words);
    }
    way?.take();
    return setUp(
      root,
      // One connected before levels stays as it was until its person chooses.
      {
        project,
        host,
        who,
        from: addressOf(from) && from,
        ...(now === undefined ? { levels: true } : {}),
        ...(lends === undefined ? {} : { loans: true }),
      },
      { stays, chosen: said },
    );
  }
};

const [, , word, argument = "", ...others] = NodeProcess.argv;
switch (word) {
  case "setup": {
    // From a Mate that sends the program itself.
    const root = NodePath.dirname(PROGRAM);
    const given = JSON.parse(Buffer.from(argument, "base64url").toString("utf8"));
    await setUp(root, given, { stays: hasPlace(root, given.host) });
    break;
  }
  case "connect": {
    const given = readConnecting([argument, ...others]);
    if (given === undefined) {
      console.error("\nThe line is not whole. Copy it again from Your computers in Mate.");
      NodeProcess.exit(64);
    }
    await connect(given);
    break;
  }
  case "check":
    console.log(CHECK_WORDS);
    break;
  case "ready": {
    trustSystem();
    const { from } = readSettings(argument);
    const got = await makeWay({ root: argument, system: SYSTEM, from }).ready();
    NodeProcess.exit(typeof got === "string" ? 0 : 1);
    break;
  }
  case "here":
    NodeProcess.exit(await here(argument, others));
    break;
  case "run":
    await run(argument);
    break;
  case "supervise":
    // Windows' own starter names the folder with a dot at its end.
    await supervise(NodePath.resolve(argument));
    break;
  case "files":
    await serveFiles(argument, others[0] === "full" || others[0] === "held" ? others[0] : "plain");
    break;
  default:
    console.error(
      "This is the Zerops Mate Connector. Connect this computer from Your computers in Mate.",
    );
    NodeProcess.exit(64);
}
