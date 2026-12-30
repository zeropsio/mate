// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * How a computer is let into the project's private network with a key of its own. Its program makes
 * the key and asks the Mate with the word from the line the person pasted. What the person decided about
 * the key is kept in one file of this Mate, from before Zerops gets it; whether Zerops has it, only
 * Zerops' own list says. It is in when both say so.
 *
 * @module computer/entry
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";

import { type ZeropsComputerAsk, ZeropsComputerSystem } from "@t3tools/contracts";
import { isComputerKey } from "@t3tools/shared/computerKey";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ComputerPaths } from "./record.ts";

/** How long a line shows one word, and how long a word opens anything. */
const SHOWN_MS = 15 * 60_000;
export const TAKEN_MS = 30 * 60_000;
const NAME_MAX = 60;

/** What a computer sends: `word` from the line, none from one that only asks whether it was forgotten. */
export interface Asking extends ZeropsComputerAsk {
  readonly word: string | undefined;
}

/** What the Mate answers a computer that asks. */
export type Answer =
  /** `asks`: its person has to let it in, whatever was before. Without, it only waits for Zerops. */
  | { readonly answer: "waits"; readonly asks?: true }
  | { readonly answer: "refused" }
  /** The word is not one of this Mate's, or is too old. */
  | { readonly answer: "unknown" }
  /** Another computer asked with this word already. */
  | { readonly answer: "used" }
  /** This key was taken back here, and nobody at its computer asked with a new line since. */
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

export interface Asked {
  readonly ask: ZeropsComputerAsk;
  readonly at: number;
}

interface Word {
  readonly word: string;
  readonly madeAt: number;
  /** The one computer it is good for, and when that asked first. */
  asked?: Asked;
}

/**
 * The words the lines carry and who asked with them; gone with the process, and then the line is copied
 * again. What the person decided about one is never here.
 */
export const makeAsks = (now: () => number = Date.now) => {
  let words: Word[] = [];
  const fresh = () => {
    words = words.filter(({ madeAt }) => now() - madeAt < TAKEN_MS);
  };
  return {
    /** The word for a line shown now. */
    word: (): string => {
      fresh();
      const last = words.findLast(
        ({ asked, madeAt }) => asked === undefined && now() - madeAt < SHOWN_MS,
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
      if (found.asked === undefined) {
        // Its line pasted twice: it asks once.
        words = words.filter((one) => one.asked?.ask.key !== key);
        found.asked = { ask: { key, name, system }, at: now() };
      }
      return found.asked.ask.key === key ? "waits" : "used";
    },
    asking: (): ReadonlyArray<Asked> => {
      fresh();
      return words.flatMap(({ asked }) => asked ?? []);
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

export const addressesOf = (body: unknown, keys: ReadonlySet<string>) => {
  const byKey: Record<string, string[]> = {};
  if (!isObject(body) || !isObject(body["project"]) || !Array.isArray(body["peers"]))
    return { addresses: [], byKey };
  const unique = new Map<string, { address: string; key: string } | undefined>();
  for (const peer of body["peers"]) {
    if (!isObject(peer)) continue;
    const key = peer["publicKey"];
    const allowed = typeof key === "string" && keys.has(key);
    for (const family of [peer["ipv4"], peer["ipv6"]]) {
      if (!isObject(family)) continue;
      const assigned = family["assignedIpAddress"];
      if (typeof assigned !== "string") continue;
      const [address] = assigned.split("/", 1);
      if (!address || address.includes("%") || !NodeNet.isIP(address)) continue;
      const canonical = NodeNet.isIPv6(address)
        ? new NodeNet.SocketAddress({ address, family: "ipv6" }).address
        : address;
      unique.set(canonical, allowed && !unique.has(canonical) ? { address, key } : undefined);
    }
  }
  const addresses: string[] = [];
  for (const pair of unique.values()) {
    if (!pair) continue;
    addresses.push(pair.address);
    (byKey[pair.key] ??= []).push(pair.address);
  }
  return { addresses: addresses.sort(), byKey };
};

const AddressFile = Schema.fromJsonString(
  Schema.Struct({
    addresses: Schema.Array(Schema.String),
    vouched: Schema.optionalKey(Schema.Boolean),
    byKey: Schema.optionalKey(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  }),
);
export const encodeAddresses = Schema.encodeSync(AddressFile);
const decodeAddresses = Schema.decodeUnknownOption(AddressFile);
export const savedAddresses = (file: string) => {
  try {
    return Option.getOrUndefined(decodeAddresses(NodeFS.readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
};

/** The person let a computer in with this key. */
const LetIn = Schema.Struct({
  name: Schema.String,
  system: ZeropsComputerSystem,
  /** Whose computer it is, as in its record: the Mate's owner at the press. `null` only in one from before: no press lets a computer in where HQ names no owner. */
  person: Schema.NullOr(Schema.String),
  at: Schema.Number,
});
export type LetIn = typeof LetIn.Type;
const decodeLetIn = Schema.decodeUnknownOption(Schema.fromJsonString(LetIn));

/**
 * What the person last decided about a key: let in; `"ended"`, and then Zerops is to have it no more; or
 * nothing. `"unreadable"` is a file that cannot be opened just now: neither a yes nor an end.
 */
export type Decided = LetIn | "ended" | "unreadable" | undefined;

const nameOfKey = (key: string) => Buffer.from(key, "base64").toString("base64url");
const fileOf = (paths: ComputerPaths, key: string) => `${paths.keys}/${nameOfKey(key)}`;

export const decidedOn = (paths: ComputerPaths, key: string): Decided => {
  let text: string;
  try {
    text = NodeFS.readFileSync(fileOf(paths, key), "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "unreadable";
  }
  // Cut short or garbled, it is no yes.
  return Option.getOrElse(decodeLetIn(text), () => "ended" as const);
};

/** When this key was taken back last; nothing where it is not. */
export const endedAt = (paths: ComputerPaths, key: string): number | undefined => {
  if (decidedOn(paths, key) !== "ended") return undefined;
  try {
    return Math.round(NodeFS.statSync(fileOf(paths, key)).mtimeMs);
  } catch {
    // Later than anything asked: what cannot be read gives nothing back.
    return Number.POSITIVE_INFINITY;
  }
};

export const isLetIn = (decided: Decided): decided is LetIn => typeof decided === "object";

/** Every key somebody decided about here. */
export const decidedKeys = (
  paths: ComputerPaths,
): ReadonlyArray<{ readonly key: string; readonly decided: Decided }> => {
  let names: ReadonlyArray<string>;
  try {
    names = NodeFS.readdirSync(paths.keys);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names.flatMap((name) => {
    const key = Buffer.from(name, "base64url").toString("base64");
    return isComputerKey(key) && nameOfKey(key) === name
      ? [{ key, decided: decidedOn(paths, key) }]
      : [];
  });
};

/** The person lets this key in: the last word on it, whatever was decided before. */
export const letKeyIn = (paths: ComputerPaths, key: string, yes: LetIn) => {
  NodeFS.mkdirSync(paths.keys, { recursive: true, mode: 0o700 });
  const file = fileOf(paths, key);
  NodeFS.writeFileSync(`${file}.new`, JSON.stringify(yes), { mode: 0o600 });
  NodeFS.renameSync(`${file}.new`, file);
};

/**
 * This key is let in no more and is to leave Zerops, which the server sees to for as long as the file is
 * here. Emptied in place, so that a full disk never keeps a yes; the file's own time is the end's.
 */
export const endKey = (paths: ComputerPaths, key: string, at = Date.now()) => {
  NodeFS.mkdirSync(paths.keys, { recursive: true, mode: 0o700 });
  NodeFS.writeFileSync(fileOf(paths, key), "", { mode: 0o600 });
  NodeFS.utimesSync(fileOf(paths, key), at / 1_000, at / 1_000);
};

/** Ends `person`'s yes to this key; who owns the Mate now may have given their own meanwhile. */
export const endYesOf = (paths: ComputerPaths, key: string, person: string | null | undefined) => {
  const decided = decidedOn(paths, key);
  if (isLetIn(decided) && decided.person === person) endKey(paths, key);
};
