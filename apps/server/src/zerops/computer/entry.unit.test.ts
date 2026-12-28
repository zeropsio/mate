// @effect-diagnostics nodeBuiltinImport:off
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import { computerKeyWord } from "@t3tools/shared/computerKey";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import { TestClock } from "effect/testing";

import { make } from "../ZeropsComputerEntry.ts";
import { arrived, writeComputerRecord } from "./attach.ts";
import { endComputer } from "./client.ts";
import { type Asking, keysToRemove, readAsking } from "./entry.ts";
import { type ComputerRecord, computerPaths } from "./record.ts";

const keyOf = (seed: number) => {
  const bytes = Buffer.alloc(32, seed);
  return bytes.toString("base64");
};
const MINE = keyOf(1);
const THEIRS = keyOf(2);
const computer: ComputerRecord["computer"] = {
  name: "Studio",
  system: "linux",
  version: "Ubuntu 24.04",
  confined: true,
  apps: "none",
  missing: [],
};
const HOUR = 3_600_000;

/** A Mate's entry over a Zerops of the test's own: `keys` is what Zerops lists. */
const entryOver = (options: { readonly removes?: () => boolean } = {}) =>
  Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "entry-"))),
      (made) => Effect.sync(() => NodeFS.rmSync(made, { recursive: true, force: true })),
    );
    const paths = computerPaths(dir);
    NodeFS.mkdirSync(paths.dir, { recursive: true });
    const keys = new Set<string>();
    const changes = yield* Queue.unbounded<void>();
    let now = 0;
    let reads = 0;
    const service = yield* make({
      paths,
      now: () => now,
      list: Effect.sync(() => {
        reads += 1;
        return {
          project: { publicKey: keyOf(9) },
          peers: [...keys].map((publicKey) => ({ publicKey, ipv4: {}, setup: "a whole config" })),
        };
      }),
      remove: (key) =>
        Effect.sync(() => {
          if (options.removes?.() === false) return false;
          keys.delete(key);
          return true;
        }),
      watch: Effect.succeed({ next: Queue.take(changes) }),
    });
    const word = Effect.map(service.shown, (shown) => shown?.word);
    const ask = (key: string, said: string | undefined, name = "Studio") =>
      service.answer({ key, word: said, name, system: "linux" });
    return {
      service,
      paths,
      keys,
      word,
      ask,
      changed: Queue.offer(changes, undefined),
      later: (ms: number) => {
        now += ms;
      },
      reads: () => reads,
    };
  });

// witness: apps/server/src/zerops/computer/entry.ts | return found.ask.key === key ? "waits" : "used"; → found.ask.key = key; return "waits";
it.effect(
  "YC-ONEKEY: A line lets in the one computer that asked with it first, and only once Zerops lists its key; breaks: whoever saw the line asks in place of the person's computer after they compared the words",
  () =>
    Effect.gen(function* () {
      const { service, keys, word, ask } = yield* entryOver();
      const line = yield* word;
      expect(yield* ask(MINE, line)).toEqual({ answer: "waits" });
      expect(yield* ask(THEIRS, line, "Studio")).toEqual({ answer: "used" });
      expect((yield* service.shown)?.asks).toEqual([
        { key: MINE, name: "Studio", system: "linux" },
      ]);
      // The line shown from now on is for another computer.
      expect(yield* word).not.toBe(line);
      keys.add(MINE);
      yield* TestClock.adjust("5 seconds");
      const let_ = yield* ask(MINE, line);
      expect(let_).toEqual({
        answer: "way",
        way: { project: { publicKey: keyOf(9) }, peer: { publicKey: MINE, ipv4: {} } },
      });
      // Let in, and not here yet.
      expect((yield* service.shown)?.asks).toEqual([
        { key: MINE, name: "Studio", system: "linux", in: true },
      ]);
    }),
);

// witness: apps/server/src/zerops/computer/entry.ts | ({ madeAt, ask }) => ask?.stands === "in" || now() - madeAt < TAKEN_MS, → () => true,
it.effect(
  "YC-SHORTLIFE: A line from an hour ago lets nobody ask, and the page has shown a new one since; breaks: a line left in a chat puts a stranger before the person months later",
  () =>
    Effect.gen(function* () {
      const { service, word, ask, later, reads } = yield* entryOver();
      const line = yield* word;
      later(HOUR);
      expect(yield* word).not.toBe(line);
      expect(yield* ask(MINE, line)).toEqual({ answer: "unknown" });
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "unknown" });
      expect((yield* service.shown)?.asks).toEqual([]);
      // Nor does a stranger's word cost Zerops anything.
      expect(reads()).toBe(0);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | asks.refused(asking) ? "refused" : "forgotten" → "forgotten"
it.effect(
  "YC-NOTMINE: One the person turned away is told so and asks no more; breaks: it stands before them again until they press the wrong button",
  () =>
    Effect.gen(function* () {
      const { service, word, ask } = yield* entryOver();
      const line = yield* word;
      yield* ask(MINE, line);
      yield* service.refuse(MINE);
      expect(yield* ask(MINE, line)).toEqual({ answer: "refused" });
      expect((yield* service.shown)?.asks).toEqual([]);
      // A new line is a new try, with a new key.
      expect(yield* ask(MINE, yield* word)).toEqual({ answer: "forgotten" });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (asks.stands(key, "refused")) forgetKey(paths, key); → asks.stands(key, "refused");
it.effect(
  "YC-COMING: One let in that never came stays before the person, however long, and Remove takes its key off Zerops; breaks: its window was closed right after the press, and its key into the project stays where nobody sees it",
  () =>
    Effect.gen(function* () {
      const { service, paths, keys, word, ask, later, changed } = yield* entryOver();
      const shown = Effect.map(service.shown, (now) => now?.asks);
      const line = yield* word;
      yield* ask(MINE, line);
      keys.add(MINE);
      yield* TestClock.adjust("5 seconds");
      yield* ask(MINE, line);
      const coming = { key: MINE, name: "Studio", system: "linux", in: true };
      later(HOUR);
      expect(yield* shown).toEqual([coming]);
      // Here, it stands among the Mate's computers alone.
      const record = { id: "0123456789abcdef", computer, key: MINE };
      writeComputerRecord(paths, record);
      expect(yield* shown).toEqual([]);
      NodeFS.rmSync(paths.record(record.id));
      expect(yield* shown).toEqual([coming]);
      yield* service.refuse(MINE);
      expect(yield* shown).toEqual([]);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(keys.has(MINE)).toBe(false);
      // Its connector, if it runs, learns that it is over.
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "forgotten" });
      // A press names one that asks, never any key.
      yield* service.refuse(THEIRS);
      expect(yield* ask(THEIRS, undefined)).toEqual({ answer: "unknown" });
    }),
);

// witness: apps/server/src/zerops/computer/client.ts | if (key !== undefined) forgetKey(paths, key); → if (key === "") forgetKey(paths, key);
it.effect(
  "YC-KEYGONE: A forgotten computer's key leaves Zerops, tried again until it has, and that computer learns it was forgotten; breaks: a computer the person took away still enters their project",
  () =>
    Effect.gen(function* () {
      let up = false;
      const { paths, keys, ask, changed } = yield* entryOver({ removes: () => up });
      keys.add(MINE);
      const record = { id: "0123456789abcdef", computer, key: MINE };
      writeComputerRecord(paths, record);
      yield* Effect.yieldNow;
      endComputer(paths, record.id);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect([keysToRemove(paths), keys.has(MINE)]).toEqual([[MINE], true]);
      up = true;
      yield* TestClock.adjust("2 minutes");
      expect([keysToRemove(paths), keys.has(MINE)]).toEqual([[], false]);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "forgotten" });
    }),
);

// witness: apps/server/src/zerops/computer/attach.ts | entry === undefined || entry.waiting ? {} : { key: entry.key } → entry === undefined ? {} : { key: entry.key }
it("YC-KEYKEPT: The Mate notes the key a computer comes with, not one it only offers, and keeps it while a computer says none; breaks: Forget leaves the key at Zerops, or takes away one that was never let in", () => {
  const hello = { project: "P1", id: "0123456789abcdef", claim: true };
  const own = arrived(hello, computer, undefined, "jan", { key: MINE });
  expect(own?.key).toBe(MINE);
  expect(arrived(hello, computer, undefined, "jan", { key: MINE, waiting: true })?.key).toBe(
    undefined,
  );
  expect(arrived({ ...hello, claim: false }, computer, own, "jan")?.key).toBe(MINE);
});

// witness: apps/server/src/zerops/computer/entry.ts | name.replace(/\p{C}/gu, " ") → name.replace(/\n/gu, " ")
it("YC-STRANGERSNAME: A name a stranger sends is a short plain one, and a key that is none is not taken; breaks: a name with a new line or an endless one hides who really asks", () => {
  const read = (more: Partial<Record<keyof Asking, unknown>>) =>
    readAsking({ key: MINE, name: "Studio", system: "mac", word: "w".repeat(22), ...more });
  expect(read({ name: "a\u202e\u0007b" })?.name).toBe("a  b");
  expect(read({ name: "x".repeat(500) })?.name).toHaveLength(60);
  expect(read({ name: " " })?.name).toBe("A computer");
  expect([read({ key: `${MINE}\n` }), read({ key: "AAAA" }), read({ system: "beos" })]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

// witness: packages/shared/src/computerKey.ts | const WORD_BYTES = 5; → const WORD_BYTES = 1;
it("YC-WORD: Two keys have two words, each eight letters nobody mixes up; breaks: another computer's key shows the word the person sees in their own terminal", () => {
  expect(computerKeyWord(keyOf(0))).toBe("0000-0000");
  expect(computerKeyWord(keyOf(255))).toBe("ZZZZ-ZZZZ");
  const alike = Buffer.from(keyOf(7), "base64");
  alike[4] = 8;
  expect(computerKeyWord(alike.toString("base64"))).not.toBe(computerKeyWord(keyOf(7)));
  const many = Array.from({ length: 500 }, () =>
    computerKeyWord(NodeCrypto.randomBytes(32).toString("base64")),
  );
  expect(many.every((word) => /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/.test(word))).toBe(
    true,
  );
});
