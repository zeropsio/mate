// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * How a computer is let into the project's private network with a key of its own. Its program makes
 * the key and asks the Mate with the word from the line the person pasted; the person lets the public
 * half in at Zerops, from the page; and Zerops' own list of keys, never the Mate's memory, says that it
 * happened. A key of a computer that was forgotten is kept here until Zerops no longer has it.
 *
 * @module computer/entry
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";

import type { ZeropsComputerAsk, ZeropsComputerSystem } from "@t3tools/contracts";
import { isComputerKey } from "@t3tools/shared/computerKey";

import type { ComputerPaths } from "./record.ts";

/** How long a line shows one word, and how long a word opens anything. */
const SHOWN_MS = 15 * 60_000;
const TAKEN_MS = 30 * 60_000;
const NAME_MAX = 60;

/** What a computer sends: `word` from the line, none from one that only asks whether it was forgotten. */
export interface Asking extends ZeropsComputerAsk {
  readonly word: string | undefined;
}

/** What the Mate answers a computer that asks. */
export type Answer =
  /** The person has yet to let it in. */
  | { readonly answer: "waits" }
  | { readonly answer: "refused" }
  /** The word is not one of this Mate's, or is too old. */
  | { readonly answer: "unknown" }
  /** Another computer asked with this word already. */
  | { readonly answer: "used" }
  /** This key was forgotten here. */
  | { readonly answer: "forgotten" }
  | { readonly answer: "way"; readonly way: Way };

/** What the connector's way in needs beside its own key, as Zerops says it. */
export interface Way {
  readonly project: unknown;
  readonly peer: unknown;
}

const SYSTEMS: ReadonlyArray<ZeropsComputerSystem> = ["mac", "windows", "linux"];

/** A stranger's body, read: nothing where it is not what a connector sends. */
export const readAsking = (body: unknown): Asking | undefined => {
  if (typeof body !== "object" || body === null) return undefined;
  const { word, key, name, system } = body as Record<string, unknown>;
  const known = SYSTEMS.find((one) => one === system);
  if (typeof key !== "string" || !isComputerKey(key) || known === undefined) return undefined;
  const called = typeof name === "string" ? name.replace(/\p{C}/gu, " ").trim() : "";
  return {
    key,
    system: known,
    name: Array.from(called).slice(0, NAME_MAX).join("") || "A computer",
    word: typeof word === "string" && /^[\w-]{16,64}$/.test(word) ? word : undefined,
  };
};

interface Word {
  readonly word: string;
  readonly madeAt: number;
  /** The one computer it is good for. */
  ask?: ZeropsComputerAsk & { stands: "waits" | "refused" | "in" };
}

/** The words the lines carry and who asked with them; gone with the process, and then the line is copied again. */
export const makeAsks = (now: () => number = Date.now) => {
  let words: Word[] = [];
  const fresh = () => {
    words = words.filter(
      // One let in stands until it came or was taken back: its key is in Zerops, however old its line.
      ({ madeAt, ask }) => ask?.stands === "in" || now() - madeAt < TAKEN_MS,
    );
  };
  return {
    /** The word for a line shown now. */
    word: (): string => {
      fresh();
      const last = words.findLast(
        ({ ask, madeAt }) => ask === undefined && now() - madeAt < SHOWN_MS,
      );
      if (last !== undefined) return last.word;
      const made = { word: NodeCrypto.randomBytes(16).toString("base64url"), madeAt: now() };
      words.push(made);
      return made.word;
    },
    /** Takes the word for this key, or says why it is not this one's. */
    ask: ({ word, key, name, system }: Asking): "waits" | "unknown" | "used" => {
      fresh();
      const found = words.find((one) => one.word === word);
      if (found === undefined) return "unknown";
      if (found.ask === undefined) {
        // Its line pasted twice: it asks once.
        words = words.filter((one) => one.ask?.key !== key);
        found.ask = { key, name, system, stands: "waits" };
      }
      return found.ask.key === key ? "waits" : "used";
    },
    /** How the one with this key stands now, and whether there is one. */
    stands: (key: string, stands: "refused" | "in"): boolean => {
      const asked = words.flatMap(({ ask }) => (ask?.key === key ? [ask] : []));
      for (const ask of asked) ask.stands = stands;
      return asked.length > 0;
    },
    /** Whether it was turned away on this very line; on a later one it comes as new. */
    refused: ({ key, word }: Asking): boolean =>
      words.some(
        (one) => one.word === word && one.ask?.key === key && one.ask.stands === "refused",
      ),
    /** Those the person has yet to decide about, and those they let in. */
    shown: (): ReadonlyArray<ZeropsComputerAsk> => {
      fresh();
      return words.flatMap(({ ask }) => {
        if (ask === undefined || ask.stands === "refused") return [];
        const { stands, ...asked } = ask;
        return [stands === "in" ? { ...asked, in: true as const } : asked];
      });
    },
  };
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The way of `key`, from Zerops' list of the project's keys: `undefined` where the list has no such
 * key, `"unreadable"` where it is no list, which says nothing of the key.
 */
export const wayIn = (body: unknown, key: string): Way | "unreadable" | undefined => {
  if (!isObject(body) || !isObject(body["project"]) || !Array.isArray(body["peers"])) {
    return "unreadable";
  }
  const peer = body["peers"].find((one) => isObject(one) && one["publicKey"] === key);
  if (!isObject(peer)) return undefined;
  const { publicKey, ipv4, ipv6 } = peer;
  return { project: body["project"], peer: { publicKey, ipv4, ipv6 } };
};

/** A key as a file's name. */
const nameOfKey = (key: string) => Buffer.from(key, "base64").toString("base64url");
const LEFT = "left";

/** Whether this key was forgotten here. */
export const keyForgotten = (paths: ComputerPaths, key: string): boolean =>
  NodeFS.existsSync(`${paths.keys}/${nameOfKey(key)}`);

/** Writes down that this key is to leave Zerops: whoever forgets a computer does no more than this. */
export const forgetKey = (paths: ComputerPaths, key: string) => {
  NodeFS.mkdirSync(paths.keys, { recursive: true, mode: 0o700 });
  const file = `${paths.keys}/${nameOfKey(key)}`;
  if (!NodeFS.existsSync(file)) NodeFS.writeFileSync(file, "", { mode: 0o600 });
};

/** The keys that are to leave Zerops and have not yet. */
export const keysToRemove = (paths: ComputerPaths): ReadonlyArray<string> => {
  let names: ReadonlyArray<string>;
  try {
    names = NodeFS.readdirSync(paths.keys);
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    const key = Buffer.from(name, "base64url").toString("base64");
    if (!isComputerKey(key)) return [];
    try {
      return NodeFS.readFileSync(`${paths.keys}/${name}`, "utf8") === LEFT ? [] : [key];
    } catch {
      return [];
    }
  });
};

/** Zerops no longer has this key. It stays known as forgotten, for its computer that was away then. */
export const keyRemoved = (paths: ComputerPaths, key: string) =>
  NodeFS.writeFileSync(`${paths.keys}/${nameOfKey(key)}`, LEFT, { mode: 0o600 });
