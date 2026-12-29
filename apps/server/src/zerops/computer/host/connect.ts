// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
/**
 * The line a person pastes in this computer's terminal says what their Mate may do here, and Return in
 * that terminal is their yes: the one place where more is allowed. The program that listens to the Mate
 * has no way to it. A line that had to wait to be let in asks last, so its Return is always the person's
 * newest word. On a computer that is connected, less than before needs no question, and a line that names
 * nothing changes nothing.
 *
 * @module computer/host/connect
 */
import * as NodeFS from "node:fs";
import * as NodeProcess from "node:process";
import * as NodeTty from "node:tty";

import type { ZeropsComputerLevel, ZeropsComputerSystem } from "@t3tools/contracts";

import type { Chosen } from "./level.ts";
import { mateAddress } from "./way.ts";

export interface Connecting {
  readonly project: string;
  readonly host: string;
  /** `apps` is programs and apps; none leaves a computer that is connected already as it is. */
  readonly choice: "lend" | "files" | "programs" | "apps" | undefined;
  /** The Mate as the person knows it; none in a line that connects a computer again. */
  readonly who: string | undefined;
  /** Where the Mate is asked to let this computer in, and the line's word; none in a line from before them. */
  readonly asks?: { readonly mate: string; readonly word: string };
}

const CHOICES = ["lend", "files", "programs", "apps"] as const;
const WHO = /^[\p{L}\p{N}][\p{L}\p{N} ().,_-]{0,79}$/u;

/** `<address>/<word>`, known by its shape: any place after the host may be left out before it. */
const readAsks = (said: string): Connecting["asks"] => {
  const [, address, word = ""] = /^(https?:\/\/[\w.:/-]+)\/([\w-]{16,64})$/.exec(said) ?? [];
  const mate = address === undefined ? undefined : mateAddress(address);
  return mate === undefined ? undefined : { mate, word };
};

/** The words after `connect`; nothing where one is not what the page writes. */
export const readConnecting = (words: ReadonlyArray<string>): Connecting | undefined => {
  const [project = "", host = "", ...rest] = words;
  const asks = rest.map(readAsks).find((one) => one !== undefined);
  const [said = "", who = ""] = rest.filter((one) => !/^https?:/.test(one));
  if (asks === undefined && rest.some((one) => /^https?:/.test(one))) return undefined;
  // Both go into paths, and the host into a command.
  if (!/^[\w-]{1,64}$/.test(project) || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(host)) return undefined;
  const choice = CHOICES.find((one) => one === said);
  if (choice === undefined && said !== "") return undefined;
  // Named in full: a short name is nobody's outside a project's own network.
  return {
    project,
    host: `${host}.zerops`,
    choice,
    who: WHO.test(who) ? who : undefined,
    ...(asks === undefined ? {} : { asks }),
  };
};

/** What this computer allows before the line; nothing on one that is not connected. */
export interface Allows {
  readonly level: ZeropsComputerLevel;
  readonly apps: boolean;
}

/** What the line chooses, and whether that is more than the person allowed here before. One that still `waits` is replaced. */
export const chosenBy = (
  choice: Connecting["choice"],
  now: Allows | undefined,
  waits: boolean,
): { readonly chosen?: Omit<Chosen, "yes">; readonly asks: boolean } => {
  if (choice === undefined && now !== undefined) return { asks: false };
  const level = choice === "files" || choice === "lend" ? choice : "programs";
  const apps = choice === "apps";
  if (!waits && now?.level === level && now.apps === apps) return { asks: false };
  return {
    chosen: { level, apps },
    asks: level !== "files" && (now?.level !== level || (apps && !now.apps)),
  };
};

/** What the key is called on that computer's own keyboard. */
export const keyOf = (system: ZeropsComputerSystem): string =>
  system === "mac" ? "Return" : "Enter";

const CALLED = { mac: "Mac", windows: "PC", linux: "computer" } as const;

/** The whole of what Return does, in the words of the page the person came from. */
export const questionFor = (input: {
  readonly who: string;
  readonly system: ZeropsComputerSystem;
  readonly account: string;
  readonly workspace: string;
  /** What the Mate may do there from then on. */
  readonly may: Allows;
  /** It connects the computer, which now is not. */
  readonly connects: boolean;
  /** Something of the Mate's runs there now, and Return ends it. */
  readonly ends: boolean;
}): string => {
  const { who, workspace, may } = input;
  const called = CALLED[input.system];
  const does = {
    files: `${who} will only exchange files with this ${called}, in ${workspace}. It can't run anything here.`,
    lend: `${who} will get a closed space on this ${called} and the use of its processor, graphics card and internet connection, also while you're away. It can't open or see anything outside that space: not your files, apps, windows, clipboard, passwords or home network. The space is ${workspace}, and what is in that folder now is in it too.`,
    programs: `${who} will be able to use this ${called}'s programs, files and accounts as ${input.account}, also while you're away.`,
    before: `${who} will work here as before, in ${workspace}, with this ${called}'s programs as ${input.account}. That's where it works, not a lock on your other files.`,
  }[may.level];
  return [
    `\n${does}`,
    ...(may.apps ? ["It will also see and use apps: macOS asks you for that itself."] : []),
    ...(input.ends ? ["What it runs here now ends."] : []),
    `Press ${keyOf(input.system)} to ${input.connects ? `connect this ${called}` : "allow it"}, or Ctrl+C to leave everything as it is.`,
  ].join("\n");
};

/** What came in before the question was there is no answer to it. */
const QUIET_MS = 300;

/**
 * Asks, and says whether the person at this terminal pressed Return and nothing else; a script or a pipe
 * never did, and neither did a Return pressed before the question was there.
 */
export const pressedReturn = async (
  system: ZeropsComputerSystem,
  ask: () => void,
): Promise<boolean> => {
  if (system === "windows") return pressedEnter(ask);
  const { O_RDONLY, O_NONBLOCK } = NodeFS.constants;
  try {
    const early = NodeFS.openSync("/dev/tty", O_RDONLY | O_NONBLOCK);
    try {
      while (NodeFS.readSync(early, Buffer.alloc(1024)) > 0);
    } finally {
      NodeFS.closeSync(early);
    }
  } catch {
    // Nothing more waits, or there is no terminal.
  }
  ask();
  try {
    const terminal = NodeFS.openSync("/dev/tty", "r");
    try {
      return readLine(terminal) === "";
    } finally {
      NodeFS.closeSync(terminal);
    }
  } catch {
    return false;
  }
};

/** Windows has no way to read only what waits already: it is read until nothing more comes. */
const pressedEnter = async (ask: () => void): Promise<boolean> => {
  if (!NodeTty.isatty(0)) {
    ask();
    return false;
  }
  const { stdin } = NodeProcess;
  const next = (withinMs?: number) =>
    new Promise<string | undefined>((resolve) => {
      const done = (line?: string) => {
        clearTimeout(late);
        stdin.off("data", heard);
        stdin.off("end", done);
        resolve(line);
      };
      const heard = (bytes: Buffer) => done(bytes.toString());
      const late = withinMs === undefined ? undefined : setTimeout(done, withinMs);
      stdin.on("data", heard);
      stdin.once("end", done);
    });
  try {
    // Paused by a question before this one, it would stay so.
    stdin.resume();
    while ((await next(QUIET_MS)) !== undefined);
    ask();
    return /^\r?\n$/.test((await next()) ?? "");
  } finally {
    stdin.pause();
  }
};

/** One line; nothing where the terminal ended before it did. */
const readLine = (from: number): string | undefined => {
  const byte = Buffer.alloc(1);
  let line = "";
  while (NodeFS.readSync(from, byte, 0, 1, null) === 1) {
    if (byte[0] === 0x0a) return line.replace(/\r$/, "");
    line += byte.toString("latin1");
  }
  return undefined;
};
