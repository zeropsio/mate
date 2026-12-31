// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
/**
 * The line a person pastes in this computer's terminal says what their Mate may do here and for how long, and Return in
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

import type { ZeropsComputerSystem } from "@t3tools/contracts";
import { wayWords } from "@t3tools/shared/computerDoorWords";

import type { Rights } from "./before.ts";
import { LOAN_MOST_MS, type LoanKind, whenOf } from "./loan.ts";
import { mateAddress } from "./way.ts";

export interface Connecting {
  readonly project: string;
  readonly host: string;
  /** `apps` is programs and apps; none leaves a computer that is connected already as it is. */
  readonly choice: "files" | "programs" | "apps" | undefined;
  /** For how long; none in a line from before it was asked. */
  readonly lends?: LoanKind;
  /** Whether it stays open when somebody comes into the Mate's server; none where no door is in force. */
  readonly keepOpen?: boolean;
  readonly came?: Came;
  /** The Mate as the person knows it; none in a line that connects a computer again. */
  readonly who: string | undefined;
  /** Where the Mate is asked to let this computer in, and the line's word; none in a line from before them. */
  readonly asks?: { readonly mate: string; readonly word: string };
}

/** Who came into the Mate's server until the line was copied, newest first. */
export interface Came {
  readonly times: ReadonlyArray<{
    readonly at: number;
    readonly way: string;
    readonly team: boolean;
  }>;
  readonly more: boolean;
}

const CHOICES = ["files", "programs", "apps"] as const;
/**
 * `for=<this-work|always>[,<asks|open>[,came:<seconds>.<way>[.team]:…[:more]]]`, known by its shape too, so
 * that any place before it may be left out.
 */
const FOR =
  /^for=(this-work|always)(?:,(asks|open)(?:,came((?::\d{9,11}\.[a-z]{1,12}(?:\.team)?){1,3})(:more)?)?)?$/;
const readFor = (said: string): Pick<Connecting, "lends" | "keepOpen" | "came"> | undefined => {
  const [, howLong, door, came, more] = FOR.exec(said) ?? [];
  if (howLong === undefined || (door === "open" && howLong !== "always")) return undefined;
  const times = (came ?? "").split(":").slice(1);
  return {
    lends: howLong === "always" ? "always" : "work",
    ...(door === undefined ? {} : { keepOpen: door === "open" }),
    ...(times.length === 0
      ? {}
      : {
          came: {
            times: times.map((one) => {
              const [at, way = "", team] = one.split(".");
              return { at: Number(at) * 1000, way, team: team !== undefined };
            }),
            more: more !== undefined,
          },
        }),
  };
};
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
  const howLong = rest.find((one) => one.startsWith("for="));
  const lent = howLong === undefined ? {} : readFor(howLong);
  if (lent === undefined) return undefined;
  const [said = "", who = ""] = rest.filter((one) => !/^(https?:|for=)/.test(one));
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
    ...lent,
    ...(asks === undefined ? {} : { asks }),
  };
};

/** What this computer allows before the line; nothing on one that is not connected. */
export type Allows = Pick<Rights, "level" | "apps">;

/** What the line chooses, and whether that is more than the person allowed here before. */
export const chosenBy = (
  choice: Connecting["choice"],
  now: Allows | undefined,
): { readonly chosen?: Allows; readonly asks: boolean } => {
  if (choice === undefined && now !== undefined) return { asks: false };
  const level = choice === "files" ? "files" : "programs";
  const apps = choice === "apps";
  if (now?.level === level && now.apps === apps) return { asks: false };
  return {
    chosen: { level, apps },
    asks: level === "programs" && (now?.level !== "programs" || (apps && !now.apps)),
  };
};

/** What the key is called on that computer's own keyboard. */
export const keyOf = (system: ZeropsComputerSystem): string =>
  system === "mac" ? "Return" : "Enter";

const CALLED = { mac: "Mac", windows: "PC", linux: "computer" } as const;

/** What a loan is, told in the terminal before its Return. */
const lendWords = (kind: LoanKind, at: number, called: string): string =>
  kind === "always"
    ? `For how long: always, until you stop it on this ${called} or in Mate.`
    : `For how long: this work. It ends 2 hours after its last work here, ${whenOf(at + LOAN_MOST_MS, at)} at the latest.`;

/** When it closes, and who came into the Mate's server until now, told before its Return. */
const doorWords = (
  who: string,
  {
    keepOpen,
    came,
    at,
  }: { readonly keepOpen: boolean; readonly came?: Came | undefined; readonly at: number },
): ReadonlyArray<string> => {
  const name = who.replace(/ \(project .*\)$/u, "");
  const comes = `somebody else comes into ${name}'s server or changes it`;
  const browser = `when a new browser starts to give ${name} work`;
  return [
    keepOpen
      ? `It stays open, even when ${comes}. It still closes and asks you ${browser}.`
      : `It closes and asks you when ${comes}, and ${browser}.`,
    ...(came === undefined
      ? []
      : [
          `Somebody already came into ${name}'s server, and may have changed it:`,
          ...came.times.map(
            (one) =>
              `  ${whenOf(one.at, at)}, ${one.team ? "from Mate's team" : wayWords(one.way)}`,
          ),
          ...(came.more ? ["  and before that: Mate lists them all."] : []),
        ]),
  ];
};

/** What a line that says no such thing asks first. */
export const howLongFor = (who: string, system: ZeropsComputerSystem, at: number): string =>
  [
    `\nFor how long may ${who} use this ${CALLED[system]}?`,
    `  1  For this work: until 2 hours after its last work here, ${whenOf(at + LOAN_MOST_MS, at)} at the latest`,
    "  2  Always, until you stop it",
    `Type 1 or 2 and press ${keyOf(system)}, or Ctrl+C to leave everything as it is.`,
  ].join("\n");
export const howLongOf = (typed: string | undefined): LoanKind | undefined =>
  typed?.trim() === "1" ? "work" : typed?.trim() === "2" ? "always" : undefined;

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
  /** For how long Return lends it, from when; nothing where that stays as it is, which is `lent`. */
  readonly lends?: { readonly kind: LoanKind; readonly at: number } | undefined;
  readonly lent: string;
  /** Nothing where the line says nothing of it. */
  readonly door?: Parameters<typeof doorWords>[1] | undefined;
  /** Told before all else: what became different since the person read it last. */
  readonly first?: string;
  /** Something of the Mate's runs there now, and Return ends it. */
  readonly ends: boolean;
}): string => {
  const { who, workspace, may } = input;
  const called = CALLED[input.system];
  const does = {
    files: `${who} will only exchange files with this ${called}, in ${workspace}. It can't run anything here.`,
    programs: `${who} will be able to use this ${called}'s programs, files and accounts as ${input.account}, also while you're away.`,
    before: `${who} will work here as before, in ${workspace}, with this ${called}'s programs as ${input.account}. That's where it works, not a lock on your other files.`,
  }[may.level];
  return [
    ...(input.first === undefined ? [] : [`\n${input.first}`]),
    `\n${does}`,
    ...(may.apps ? ["It will also see and use apps: macOS asks you for that itself."] : []),
    input.lends === undefined
      ? `For how long, as now: ${input.lent}`
      : lendWords(input.lends.kind, input.lends.at, called),
    ...(input.door === undefined ? [] : doorWords(who, input.door)),
    ...(input.ends ? ["What it runs here now ends."] : []),
    `Press ${keyOf(input.system)} to ${input.connects ? `connect this ${called}` : "allow it"}, or Ctrl+C to leave everything as it is.`,
  ].join("\n");
};

/** What came in before the question was there is no answer to it. */
const QUIET_MS = 300;

/** Asks, and says whether the person at this terminal pressed Return and nothing else. */
export const pressedReturn = async (
  system: ZeropsComputerSystem,
  ask: () => void,
): Promise<boolean> => (await typedAt(system, ask)) === "";

/**
 * Asks, and gives what the person at this terminal typed before Return. A script or a pipe never did, and
 * what was typed before the question was there is no answer.
 */
export const typedAt = async (
  system: ZeropsComputerSystem,
  ask: () => void,
): Promise<string | undefined> => {
  if (system === "windows") return typedOnWindows(ask);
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
      return readLine(terminal);
    } finally {
      NodeFS.closeSync(terminal);
    }
  } catch {
    return undefined;
  }
};

/** Windows has no way to read only what waits already: it is read until nothing more comes. */
const typedOnWindows = async (ask: () => void): Promise<string | undefined> => {
  if (!NodeTty.isatty(0)) {
    ask();
    return undefined;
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
    return /^([^\r\n]*)\r?\n$/.exec((await next()) ?? "")?.[1];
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
