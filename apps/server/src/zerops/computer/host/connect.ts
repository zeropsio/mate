// @effect-diagnostics nodeBuiltinImport:off
/**
 * The line a person pastes in this computer's terminal says what their Mate may do here, and Return in
 * that terminal is their yes: the one place where more is allowed. The program that listens to the Mate
 * has no way to it. Less than before needs no question, and a line that names nothing changes nothing.
 *
 * @module computer/host/connect
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeTty from "node:tty";

import type { ZeropsComputerLevel, ZeropsComputerSystem } from "@t3tools/contracts";

import type { Chosen } from "./level.ts";
import { mateAddress } from "./way.ts";

export interface Connecting {
  readonly project: string;
  readonly host: string;
  /** `apps` is programs and apps; none leaves a computer that is connected already as it is. */
  readonly choice: "files" | "programs" | "apps" | undefined;
  /** The Mate as the person knows it. */
  readonly who: string;
  /** Where the Mate is asked to let this computer in, and the line's word; none in a line from before them. */
  readonly asks?: { readonly mate: string; readonly word: string };
}

const CHOICES = ["files", "programs", "apps"] as const;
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
    who: WHO.test(who) ? who : "This project's Mate",
    ...(asks === undefined ? {} : { asks }),
  };
};

/** What this computer allows before the line; nothing on one that is not connected. */
export interface Allows {
  readonly level: ZeropsComputerLevel;
  readonly apps: boolean;
}

/** What the line chooses, and whether that is more than the person allowed here before. */
export const chosenBy = (
  choice: Connecting["choice"],
  now: Allows | undefined,
): { readonly chosen?: Omit<Chosen, "yes">; readonly asks: boolean } => {
  if (choice === undefined && now !== undefined) return { asks: false };
  if (choice === "files") return { chosen: { level: "files", apps: false }, asks: false };
  const apps = choice === "apps";
  return {
    chosen: { level: "programs", apps },
    asks: now?.level !== "programs" || (apps && !now.apps),
  };
};

const lastWordFile = (root: string) => NodePath.join(root, "last-word");

/**
 * What the person said last about this computer holds: a line once they answered it, Files only and Forget.
 * Whoever says something new leaves a mark of its own here and learns whether it is still the last one. A
 * mark that is missing or cannot be read is another's.
 */
export const lastWord = (root: string): (() => boolean) => {
  const mark = NodeCrypto.randomUUID();
  NodeFS.writeFileSync(lastWordFile(root), mark, { mode: 0o600 });
  return () => {
    let there: string | undefined;
    try {
      there = NodeFS.readFileSync(lastWordFile(root), "utf8");
    } catch {
      // Another's, whoever that is.
    }
    return there === mark;
  };
};

/** What the key is called on that computer's own keyboard. */
export const keyOf = (system: ZeropsComputerSystem): string =>
  system === "mac" ? "Return" : "Enter";

const CALLED = { mac: "Mac", windows: "PC", linux: "computer" } as const;

/** What the person says yes to, in the words of the page they came from. */
export const questionFor = (input: {
  readonly who: string;
  readonly system: ZeropsComputerSystem;
  readonly account: string;
  readonly apps: boolean;
  /** Whether the line allows more than before. */
  readonly more: boolean;
  /** Something of the Mate's runs there now, and the line ends it. */
  readonly ends: boolean;
}): string =>
  [
    ...(input.more
      ? [
          `\n${input.who} will be able to use this ${CALLED[input.system]}'s programs, files and accounts as ${input.account}, also while you're away.`,
          ...(input.apps ? ["It will also see and use apps: macOS asks you for that itself."] : []),
          ...(input.ends ? ["What it runs here now ends."] : []),
        ]
      : [`\nWhat ${input.who} runs here now ends.`]),
    `Press ${keyOf(input.system)} to ${input.more ? "allow it" : "go on"}, or Ctrl+C to leave everything as it is.`,
  ].join("\n");

/** Whether the person at this terminal pressed Return and nothing else; a script or a pipe never did. */
export const pressedReturn = (system: ZeropsComputerSystem): boolean => {
  const { O_RDONLY, O_NONBLOCK } = NodeFS.constants;
  try {
    if (system === "windows") return NodeTty.isatty(0) && readLine(0) === "";
    // A Return pasted with the line is no answer to a question nobody has read yet.
    const early = NodeFS.openSync("/dev/tty", O_RDONLY | O_NONBLOCK);
    try {
      while (NodeFS.readSync(early, Buffer.alloc(1024)) > 0);
    } catch {
      // Nothing more waits.
    } finally {
      NodeFS.closeSync(early);
    }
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
