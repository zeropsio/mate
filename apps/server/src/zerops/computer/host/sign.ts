// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off
/**
 * The sign on this computer that a Mate can use it, with Stop: in the Mac's menu bar, beside the
 * clock on Windows, and as the command `mate-connector` on Linux, where desktops share no such place.
 * There is one for all projects. Each project's program writes what its line says (`sign.json`) and does
 * what the person pressed (`pressed.json`); whichever of them has the lock shows the sign, which itself
 * only draws the words it is given and says what was pressed.
 *
 * @module computer/host/sign
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import type { ZeropsComputerLevel, ZeropsComputerSystem } from "@t3tools/contracts";

import type { EnteredWord } from "../wire.ts";
import { whoCame } from "./door.ts";
import { toolsIn } from "./macTools.ts";
import { connectedIn, programRuns, runningPid } from "./service.ts";
import { WINDOWS_SIGN } from "./signWindows.ts";

/** What a person can press there. `goOn` names the Stop it ends, as the page's does. */
export type PressedHere =
  | { readonly act: "stop" }
  | { readonly act: "end-runs" }
  | { readonly act: "go-on"; readonly stopped: number }
  | { readonly act: "let-in"; readonly at: number };

/** One Mate's part of the sign, in words ready to show. */
export interface SignPart {
  readonly who: string;
  readonly title: string;
  readonly line: string;
  readonly presses: ReadonlyArray<{ readonly label: string; readonly pressed: PressedHere }>;
}

export interface SignFacts {
  readonly who: string;
  readonly system: ZeropsComputerSystem;
  readonly level: ZeropsComputerLevel;
  readonly apps: boolean;
  readonly stopped: number | undefined;
  /** What runs here, by its label, and the app that is open. */
  readonly runs: ReadonlyArray<string>;
  readonly app: string | undefined;
  /** Why its Mate does not reach it now, where the person can do something about it. */
  readonly away?: string | undefined;
  /** Somebody was on the Mate's server: this computer waits for its person. */
  readonly entered?: EnteredWord | undefined;
}

const HERE = { mac: "this Mac", windows: "this PC", linux: "this computer" } as const;
/** What a Stop leaves going, as the page says it. */
const STAYS = {
  mac: " Apps it opened stay open.",
  windows: " What it left in the background may still run.",
  linux: "",
} as const;
const LONGEST = 60;
const short = (words: string): string => {
  const one = words.replace(/\s+/g, " ").trim();
  return one.length > LONGEST ? `${one.slice(0, LONGEST - 1)}…` : one;
};
const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
export const clock = (at: number): string => {
  const time = new Date(at);
  return [time.getHours(), time.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
};

export const signPart = ({
  who,
  system,
  level,
  apps,
  stopped,
  runs,
  app,
  away,
  entered,
}: SignFacts): SignPart => {
  // The project tells two Mates of one name apart; once is enough.
  const name = who.replace(/ \(project .*\)$/u, "");
  if (entered !== undefined) {
    return {
      who,
      title: `${sentence(who)}: closed at ${clock(entered.at)}`,
      line: whoCame(entered, clock(entered.at)),
      presses: [
        { label: `Let ${name} back in`, pressed: { act: "let-in", at: entered.at } },
        ...(runs.length === 0
          ? []
          : [{ label: "Stop what still runs", pressed: { act: "end-runs" } as const }]),
      ],
    };
  }
  if (stopped !== undefined) {
    return {
      who,
      title: `${sentence(who)}: stopped at ${clock(stopped)}`,
      line:
        runs.length > 0
          ? "What it started here is still ending."
          : `Nothing new starts here. What it changed or sent stays.${STAYS[system]}`,
      presses: [{ label: `Let ${name} go on`, pressed: { act: "go-on", stopped } }],
    };
  }
  const doing = [...(app === undefined ? [] : [`Using ${app}`]), ...runs];
  const title = {
    before: `${who} can run programs on ${HERE[system]}, from its own folder`,
    files: `${who} can only exchange files with ${HERE[system]}`,
    programs: `${who} can use ${HERE[system]}'s programs, files and accounts`,
  }[level];
  return {
    who,
    title: sentence(level === "programs" && apps ? `${title}, and its apps` : title),
    line:
      doing.length === 0
        ? (away ?? "Nothing running.")
        : doing.length === 1
          ? `Now: ${short(doing[0]!)}`
          : `${doing.length} things running`,
    presses: [
      ...(doing.length === 0
        ? []
        : [{ label: "Stop what runs now", pressed: { act: "end-runs" } as const }]),
      { label: `Stop ${name} here`, pressed: { act: "stop" } },
    ],
  };
};

const partFile = (root: string) => NodePath.join(root, "sign.json");
const pressedFile = (root: string) => NodePath.join(root, "pressed.json");
/** Whole or not at all: another process reads it meanwhile. */
const put = (file: string, value: unknown) => {
  const next = `${file}.${process.pid}`;
  NodeFS.writeFileSync(next, JSON.stringify(value), { mode: 0o600 });
  NodeFS.renameSync(next, file);
};
const read = <A>(file: string): A | undefined => {
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8")) as A;
  } catch {
    return undefined;
  }
};

export const writePart = (root: string, part: SignPart): void => put(partFile(root), part);
export const press = (root: string, pressed: PressedHere): void => put(pressedFile(root), pressed);

const isPressed = (value: unknown): value is PressedHere => {
  const { act, stopped, at } = (value ?? {}) as { act?: unknown; stopped?: unknown; at?: unknown };
  if (act === "let-in") return typeof at === "number";
  return act === "stop" || act === "end-runs" || (act === "go-on" && typeof stopped === "number");
};
/** What was pressed since the last look, once. */
export const takePressed = (root: string): PressedHere | undefined => {
  const file = pressedFile(root);
  if (!NodeFS.existsSync(file)) return undefined;
  const pressed = read(file);
  NodeFS.rmSync(file, { force: true });
  return isPressed(pressed) ? pressed : undefined;
};

/** The Mates whose program runs on this computer now, by their folders. */
export const partsIn = (
  folder: string,
  own?: string,
): ReadonlyArray<SignPart & { readonly root: string }> =>
  connectedIn(folder).flatMap((project) => {
    const root = NodePath.join(folder, project);
    const part = root === own || programRuns(root) ? read<SignPart>(partFile(root)) : undefined;
    return part === undefined ? [] : [{ ...part, root }];
  });

const SAID_WAIT_MS = 5_000;

/**
 * The command on this computer: says what each Mate may do here and has running, and stops one or
 * lets it go on. `who` is needed only where there are several.
 */
export const here = async (folder: string, words: ReadonlyArray<string>): Promise<number> => {
  const [act = "", ...rest] = words;
  const who = rest.join(" ").toLowerCase();
  const all = partsIn(folder);
  const id = (part: (typeof all)[number]) => NodePath.basename(part.root);
  /** What names this one alone in a terminal: its project where two are called the same or a shell reads the name. */
  const named = (part: (typeof all)[number]) =>
    /[^\p{L}\p{N} ()._-]/u.test(part.who) ||
    all.some((one) => one !== part && one.who.toLowerCase() === part.who.toLowerCase())
      ? id(part)
      : `'${part.who}'`;
  if (act !== "" && act !== "stop" && act !== "go-on") {
    console.error("mate-connector                shows what your Mate may do here and has running");
    console.error("mate-connector stop [Mate]    stops it here");
    console.error("mate-connector go-on [Mate]   lets it go on");
    return 64;
  }
  const meant = all.filter(
    (part) => who === "" || part.who.toLowerCase() === who || id(part).toLowerCase() === who,
  );
  if (meant.length === 0) {
    console.error(
      all.length === 0
        ? "No Mate's connector runs on this computer now."
        : `There is no such Mate here. There is: ${all.map((part) => part.who).join(", ")}.`,
    );
    return 1;
  }
  // Stop takes from all; what gives back is said for one.
  const waiting = meant.filter(({ presses }) => presses.some((one) => one.pressed.act === "go-on"));
  if (act === "go-on" && waiting.length > 1) {
    console.error("More than one is stopped here. Say which one goes on:");
    for (const part of waiting) console.error(`  mate-connector go-on ${named(part)}`);
    return 64;
  }
  let left = 0;
  for (const part of act === "go-on" && waiting.length === 1 ? waiting : meant) {
    const pressed = part.presses.find((one) => one.pressed.act === act)?.pressed;
    if (pressed !== undefined) press(part.root, pressed);
    let now: SignPart = part;
    for (const since = Date.now(); pressed !== undefined && now.title === part.title;) {
      if (Date.now() - since > SAID_WAIT_MS) {
        left = 1;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      now = read<SignPart>(partFile(part.root)) ?? part;
    }
    console.log(`${now.title}\n  ${now.line}`);
    if (now.presses.some((one) => one.pressed.act === "go-on")) {
      console.log(
        `  To let it go on: mate-connector go-on${all.length > 1 ? ` ${named(part)}` : ""}`,
      );
    }
  }
  if (left > 0) console.error("The connector did not answer, so this may not have changed.");
  return left;
};

/** Takes the sign for this program, unless another one that lives has it. */
export const takeSign = (folder: string): boolean => {
  const file = NodePath.join(folder, "sign.lock");
  const mine = `${file}.${process.pid}`;
  NodeFS.writeFileSync(mine, `${process.pid} ${Date.now()}`);
  try {
    const stood = NodeFS.existsSync(file);
    const holder = runningPid(file);
    // Its number may be another program's by now: only a Mate's own program here holds it.
    const lives =
      holder !== undefined &&
      connectedIn(folder).some(
        (project) => runningPid(NodePath.join(folder, project, "run.pid")) === holder,
      );
    // Where none stood, one there now is another's, taken this moment.
    if (stood && !lives) NodeFS.rmSync(file, { force: true });
    // Fails where another took it: a link never writes over what stands there.
    NodeFS.linkSync(mine, file);
    return true;
  } catch {
    return false;
  } finally {
    NodeFS.rmSync(mine, { force: true });
  }
};

/** For the drawing: each line says back what it does, so words that changed meanwhile mix nothing up. */
const drawn = ({ title, line, presses, root }: ReturnType<typeof partsIn>[number]) => ({
  title,
  line,
  presses: presses.map(({ label, pressed }) => ({
    label,
    says: JSON.stringify({ project: NodePath.basename(root), pressed }),
  })),
});

const LOOK_EVERY_MS = 1_000;
/** A sign that cannot show itself, as where nobody is signed in, is tried again after this. */
const AGAIN_MS = 60_000;

const drawer = (system: ZeropsComputerSystem, root: string) =>
  system === "mac"
    ? { file: NodePath.join(toolsIn(root), "sign"), args: [] }
    : {
        file: "powershell.exe",
        args: [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          NodePath.join(root, "sign.ps1"),
        ],
      };

/** Keeps the sign up while this program has it. `opens` is where Mate is on the web. */
export const keepSign = (input: {
  readonly system: ZeropsComputerSystem;
  readonly root: string;
  readonly opens: string;
}): void => {
  const { system, root, opens } = input;
  if (system === "linux") return;
  const folder = NodePath.dirname(root);
  let mine = false;
  let shown = "";
  let startAt = 0;
  let sign: NodeChildProcess.ChildProcessByStdio<NodeStream.Writable, NodeStream.Readable, null>;
  let lives = false;
  const start = () => {
    if (system === "windows") NodeFS.writeFileSync(NodePath.join(root, "sign.ps1"), WINDOWS_SIGN);
    const { file, args } = drawer(system, root);
    startAt = Date.now() + AGAIN_MS;
    shown = "";
    sign = NodeChildProcess.spawn(file, args, {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    lives = true;
    sign.on("error", () => (lives = false));
    sign.on("close", () => (lives = false));
    sign.stdin.on("error", () => {});
    let rest = "";
    sign.stdout.on("data", (bytes: Buffer) => {
      const lines = (rest + bytes.toString("utf8")).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) pressedAt(line.trim());
    });
  };
  const pressedAt = (said: string) => {
    try {
      const { project, pressed } = JSON.parse(said) as { project: string; pressed: PressedHere };
      if (connectedIn(folder).includes(project)) press(NodePath.join(folder, project), pressed);
    } catch (error) {
      console.error(error);
    }
  };
  setInterval(() => {
    try {
      mine ||= takeSign(folder);
      if (!mine) return;
      if (!lives && Date.now() >= startAt) start();
      const now = JSON.stringify({ mates: partsIn(folder, root).map(drawn), opens });
      if (!lives || now === shown) return;
      shown = now;
      sign.stdin.write(`${now}\n`);
    } catch (error) {
      console.error(error);
    }
  }, LOOK_EVERY_MS).unref();
};
