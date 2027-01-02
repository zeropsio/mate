// @effect-diagnostics nodeBuiltinImport:off
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import { ZeropsUserId } from "@t3tools/contracts";
import { computerKeyWord } from "@t3tools/shared/computerKey";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import { TestClock } from "effect/testing";

import { make } from "../ZeropsComputerEntry.ts";
import type { MateOwner } from "../ZeropsMateOwner.ts";
import {
  arrived,
  computersOfPeople,
  leaveWithPerson,
  readComputerRecords,
  writeComputerRecord,
} from "./attach.ts";
import { endComputer, forgetComputer } from "./client.ts";
import { type Asking, decidedOn, endKey, letKeyIn, readAsking } from "./entry.ts";
import { type ComputerRecord, computerPaths } from "./record.ts";
import type { DoorClosing } from "./wire.ts";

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

const EVA = ZeropsUserId.make("eva");
const RECORD: ComputerRecord = { id: "0123456789abcdef", computer, person: EVA, key: MINE };

/** Zerops of the test's own: `keys` is what it lists, and it answers while it is `up`. */
const zerops = () => {
  const keys = new Set<string>();
  const peers = new Map<string, { ipv4: string; ipv6: string }>();
  const world = {
    keys,
    peers,
    up: true,
    reads: 0,
    owner: EVA as MateOwner,
    silentAfterRemoval: false,
    /** What the watcher tells of who comes in, and the addresses it heard are the person's own. */
    comes: (() => {}) as (closing: DoorClosing) => void,
    proved: new Array<string>(),
  };
  return world;
};

/** A Mate's entry over that Zerops; one more over the same `paths` is the Mate after a restart. */
const entryOver = (
  world = zerops(),
  before?: ReturnType<typeof computerPaths>,
  removing: Effect.Effect<void> = Effect.void,
) =>
  Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "entry-"))),
      (made) => Effect.sync(() => NodeFS.rmSync(made, { recursive: true, force: true })),
    );
    const paths = before ?? computerPaths(dir);
    NodeFS.mkdirSync(paths.dir, { recursive: true });
    const { keys } = world;
    const changes = yield* Queue.unbounded<void>();
    // The one clock of all, a machine's own time of day behind it.
    const clock = yield* Clock.Clock;
    const service = yield* make({
      paths,
      now: () => clock.currentTimeMillisUnsafe(),
      owner: Effect.sync(() => world.owner),
      list: Effect.sync(() => {
        world.reads += 1;
        if (!world.up) return undefined;
        return {
          project: { publicKey: keyOf(9) },
          peers: [...keys].map((publicKey) => {
            const peer = world.peers.get(publicKey);
            return {
              publicKey,
              ipv4: { assignedIpAddress: peer?.ipv4 },
              ipv6: peer && { assignedIpAddress: peer.ipv6 },
              setup: "a whole config",
            };
          }),
        };
      }),
      remove: (key) =>
        Effect.andThen(
          removing,
          Effect.sync(() => {
            if (world.up && keys.delete(key) && world.silentAfterRemoval) world.up = false;
          }),
        ),
      forget: (id) => Effect.sync(() => endComputer(paths, id)),
      watch: Effect.succeed({ next: Queue.take(changes) }),
      watcher: (closing) => {
        world.comes = closing;
        return { mine: (address) => void world.proved.push(address), stop: () => {} };
      },
    });
    const word = Effect.map(service.shown, (shown) => shown?.word);
    const ask = (key: string, said: string | undefined, name = "Studio") =>
      service.answer({ key, word: said, name, system: "linux" });
    const changed = Queue.offer(changes, undefined);
    /** The page's press: the Mate hears it, then Zerops gets the key. */
    const press = (key: string) =>
      Effect.gen(function* () {
        const said = yield* service.letIn(key);
        if (said?.refused === undefined) keys.add(key);
        yield* changed;
        return said;
      });
    yield* Effect.yieldNow;
    return {
      service,
      paths,
      keys,
      word,
      ask,
      press,
      changed,
      asks: Effect.map(service.shown, (now) => now?.asks),
    };
  });

const ASKS = { key: MINE, name: "Studio", system: "linux" } as const;
const COMING = { ...ASKS, in: true } as const;
const WAY = {
  answer: "way",
  way: { project: { publicKey: keyOf(9) }, peer: { publicKey: MINE, ipv4: {} } },
} as const;

const withAddresses = () => {
  const world = zerops();
  world.peers.set(MINE, { ipv4: "10.0.0.5/32", ipv6: "fda0::5/128" });
  world.peers.set(THEIRS, { ipv4: "10.0.0.6", ipv6: "fda0::6" });
  return world;
};

const saved = (paths: ReturnType<typeof computerPaths>) =>
  NodeFS.existsSync(paths.addresses)
    ? JSON.parse(NodeFS.readFileSync(paths.addresses, "utf8"))
    : undefined;

const addresses = (paths: ReturnType<typeof computerPaths>) => {
  const file = saved(paths);
  return file && { addresses: file.addresses };
};

// witness: apps/server/src/zerops/computer/entry.ts | [peer["ipv4"], peer["ipv6"]] → [peer["ipv4"]]
it.effect(
  "YC-ADDRESSES: When the Mate answers with the way, both addresses of the listed computer are on disk without prefix lengths",
  () =>
    Effect.gen(function* () {
      const { service, paths, keys, word, ask } = yield* entryOver(withAddresses());
      expect(addresses(paths)).toBeUndefined();
      yield* ask(MINE, yield* word);
      yield* service.letIn(MINE);
      keys.add(MINE);
      expect((yield* ask(MINE, undefined)).answer).toBe("way");
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
      expect(saved(paths)).toEqual({
        addresses: ["10.0.0.5", "fda0::5"],
        vouched: true,
        byKey: { [MINE]: ["10.0.0.5", "fda0::5"] },
      });
      expect(NodeFS.statSync(paths.addresses).mode & 0o777).toBe(0o600);
    }),
);

const from = (address: string): DoorClosing => ({
  number: 7,
  kind: "visit",
  at: 0,
  way: "ssh",
  address,
  computer: true,
});

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (own.has(canonical(address))) mine(address); → if (own.has(address)) mine("");
it.effect(
  "YC-OWNTRY: A connection of a computer let in is proved the person's own though no link came of it, and a burst of them costs one read; breaks: their own laptop stands as Somebody in who came in and closes itself",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { ask, press, word } = yield* entryOver(world);
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* TestClock.adjust("10 seconds");
      const before = world.reads;
      world.comes(from("10.0.0.5"));
      world.comes(from("FDA0:0:0:0:0:0:0:5"));
      world.comes({ ...from("10.0.0.5"), computer: false });
      yield* TestClock.adjust("3 seconds");
      expect(world.proved).toEqual(["10.0.0.5", "FDA0:0:0:0:0:0:0:5"]);
      expect(world.reads).toBe(before + 1);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | const body = yield* read(0); → const body = lastReadable;
it.effect(
  "YC-MOVEDADDRESS: An address Zerops gave to another key since proves nobody, nor does one of a key taken back; breaks: a stranger on a deleted key's address comes in unseen",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { ask, keys, paths, press, word } = yield* entryOver(world);
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* TestClock.adjust("10 seconds");
      keys.delete(MINE);
      keys.add(THEIRS);
      world.peers.set(THEIRS, { ipv4: "10.0.0.5", ipv6: "fda0::5" });
      world.comes(from("10.0.0.5"));
      yield* TestClock.adjust("3 seconds");
      keys.delete(THEIRS);
      keys.add(MINE);
      endKey(paths, MINE);
      world.comes(from("10.0.0.5"));
      yield* TestClock.adjust("3 seconds");
      expect(world.proved).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | yield* Effect.sleep(PROVE_AGAIN); → return;
it.effect(
  "YC-PROVELATE: While Zerops says nothing its list is asked for again for as long as the watcher waits, and no longer; breaks: one lost answer makes the person's own computer a stranger",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { ask, press, word } = yield* entryOver(world);
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* TestClock.adjust("10 seconds");
      world.up = false;
      world.comes(from("10.0.0.5"));
      yield* TestClock.adjust("8 seconds");
      expect(world.proved).toEqual([]);
      world.up = true;
      yield* TestClock.adjust("5 seconds");
      expect(world.proved).toEqual(["10.0.0.5"]);
      world.up = false;
      world.comes(from("10.0.0.5"));
      yield* TestClock.adjust("40 seconds");
      world.up = true;
      yield* TestClock.adjust("10 seconds");
      expect(world.proved).toEqual(["10.0.0.5"]);
    }),
);

// witness: apps/server/src/zerops/computer/entry.ts | allowed && !unique.has(canonical) → allowed
it.effect(
  "YC-UNIQUE: Only a listed key let in here contributes addresses, and each must belong to just one peer",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { service, paths, keys, word, ask } = yield* entryOver(world);
      yield* ask(MINE, yield* word);
      yield* service.letIn(MINE);
      keys.add(THEIRS);
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: [] });
      world.peers.set(THEIRS, { ipv4: "10.0.0.5", ipv6: "fda0::6" });
      keys.add(MINE);
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["fda0::5"] });
      world.peers.set(THEIRS, { ipv4: "10.0.0.6", ipv6: "FDA0:0:0:0:0:0:0:5" });
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5"] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (kept) yield* saveAddresses; → if (!kept) yield* saveAddresses;
it.effect(
  "YC-ADDRESSDECISION: While Zerops is silent each decision updates just that computer's addresses from the last readable list",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { service, paths, keys, word, ask, changed } = yield* entryOver(world);
      keys.add(THEIRS);
      keys.add(MINE);
      yield* ask(MINE, yield* word);
      yield* service.letIn(MINE);
      yield* service.wayOf(MINE);
      world.up = false;
      yield* ask(THEIRS, yield* word);
      yield* service.letIn(THEIRS);
      expect(addresses(paths)).toEqual({
        addresses: ["10.0.0.5", "10.0.0.6", "fda0::5", "fda0::6"],
      });
      yield* service.refuse(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.6", "fda0::6"] });
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.6", "fda0::6"] });
      endKey(paths, THEIRS);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(addresses(paths)).toEqual({ addresses: [] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (lastReadable === undefined && keys.size > 0) { → if (lastReadable === undefined && keys.size > 9) {
it.effect(
  "YC-ADDRESSRESTART: A restart keeps the file until Zerops answers or the last key is taken back",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const first = yield* entryOver(world);
      yield* first.ask(MINE, yield* first.word);
      yield* first.press(MINE);
      yield* first.service.wayOf(MINE);
      world.up = false;
      const { paths, service } = yield* entryOver(world, first.paths);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
      yield* service.refuse(MINE);
      expect(addresses(paths)).toEqual({ addresses: [] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | (endedAt(paths, key) ?? -1) >= written → written < 0
it.effect(
  "YC-ADDRESSUNKNOWN: After a restart, one of two keys taken back while Zerops is silent leaves no address until its next list; breaks: the watcher skips a computer nobody lets in any more",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const first = yield* entryOver(world);
      for (const key of [MINE, THEIRS]) {
        yield* first.ask(key, yield* first.word);
        yield* first.press(key);
      }
      yield* first.service.wayOf(MINE);
      const both = { addresses: ["10.0.0.5", "10.0.0.6", "fda0::5", "fda0::6"] };
      expect(addresses(first.paths)).toEqual(both);
      world.up = false;
      const { paths, service, changed } = yield* entryOver(world, first.paths);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(addresses(paths)).toEqual(both);
      endKey(paths, MINE);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(addresses(paths)).toEqual({ addresses: [] });
      world.up = true;
      yield* service.wayOf(THEIRS);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.6", "fda0::6"] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | takenOff.add(key); → void key;
it.effect(
  "YC-ADDRESSTAKENOFF: A key taken off Zerops and let in again has no address before Zerops lists it once more",
  () =>
    Effect.gen(function* () {
      const world = withAddresses();
      const { service, paths, word, ask, press, changed } = yield* entryOver(world);
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
      world.silentAfterRemoval = true;
      yield* service.refuse(MINE);
      yield* changed;
      yield* TestClock.adjust("1 second");
      yield* ask(MINE, yield* word);
      yield* service.letIn(MINE);
      expect(addresses(paths)).toEqual({ addresses: [] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (NodeUtil.isDeepStrictEqual(previous, addresses)) return Effect.void; →
it.effect(
  "YC-ADDRESSWRITE: The same list leaves the file in place and restores it if it is missing",
  () =>
    Effect.gen(function* () {
      const { service, paths, word, ask, press } = yield* entryOver(withAddresses());
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
      const before = NodeFS.statSync(paths.addresses).ino;
      yield* service.wayOf(MINE);
      expect(NodeFS.statSync(paths.addresses).ino).toBe(before);
      NodeFS.rmSync(paths.addresses);
      yield* service.wayOf(MINE);
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | const file = paths.addresses; → if (warned.size > 0) return Effect.void; const file = paths.addresses;
it.effect(
  "YC-ADDRESSRETRY: A failed file write leaves the press and answer intact and the next look writes the addresses",
  () =>
    Effect.gen(function* () {
      const { service, paths, word, ask, keys, changed } = yield* entryOver(withAddresses());
      const next = `${paths.addresses}.new`;
      NodeFS.mkdirSync(next);
      yield* ask(MINE, yield* word);
      expect(yield* service.letIn(MINE)).toBeUndefined();
      keys.add(MINE);
      expect((yield* ask(MINE, undefined)).answer).toBe("way");
      NodeFS.rmdirSync(next);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(addresses(paths)).toEqual({ addresses: ["10.0.0.5", "fda0::5"] });
    }),
);

// witness: apps/server/src/zerops/computer/entry.ts | return found.asked.ask.key === key ? "waits" : "used"; → return "waits";
it.effect(
  "YC-ONEKEY: A line lets in the one computer that asked with it first, once the person let it in and Zerops lists its key; breaks: whoever saw the line asks in place of the person's computer after they compared the words",
  () =>
    Effect.gen(function* () {
      const { word, ask, asks, press } = yield* entryOver();
      const line = yield* word;
      expect(yield* ask(MINE, line)).toEqual({ answer: "waits", asks: true });
      expect(yield* ask(THEIRS, line, "Studio")).toEqual({ answer: "used" });
      expect(yield* asks).toEqual([ASKS]);
      // The line shown from now on is for another computer.
      expect(yield* word).not.toBe(line);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* ask(MINE, line)).toEqual(WAY);
      // Let in, and not here yet.
      expect(yield* asks).toEqual([COMING]);
    }),
);

// witness: apps/server/src/zerops/computer/entry.ts | words = words.filter(({ madeAt }) => now() - madeAt < TAKEN_MS); → void words;
it.effect(
  "YC-SHORTLIFE: A line from an hour ago lets nobody ask, and the page has shown a new one since; breaks: a line left in a chat puts a stranger before the person months later",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const { asks, word, ask } = yield* entryOver(world);
      const line = yield* word;
      yield* TestClock.adjust("1 hour");
      expect(yield* word).not.toBe(line);
      expect(yield* ask(MINE, line)).toEqual({ answer: "unknown" });
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "unknown" });
      expect(yield* asks).toEqual([]);
      // Nor does a stranger's word cost Zerops anything.
      expect(world.reads).toBe(0);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | return end === undefined || at > end ? [ask] : []; → return [ask];
it.effect(
  "YC-NOTMINE: One the person turned away is told so and asks no more, until a new line is pasted there: then it asks with the same key, and only a new yes lets it in; breaks: it stands before them again until they press the wrong button, or can never be connected again",
  () =>
    Effect.gen(function* () {
      const { service, word, ask, asks, press } = yield* entryOver();
      const line = yield* word;
      yield* ask(MINE, line);
      yield* service.refuse(MINE);
      // A page that shows the old ask still lets nobody in.
      yield* TestClock.adjust("1 second");
      expect(yield* service.letIn(MINE)).toMatchObject({ refused: expect.any(String) });
      expect(yield* ask(MINE, line)).toEqual({ answer: "refused" });
      expect(yield* asks).toEqual([]);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "forgotten" });
      const next = yield* word;
      expect(yield* ask(MINE, next)).toEqual({ answer: "waits", asks: true });
      expect(yield* asks).toEqual([ASKS]);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "waits" });
      expect(yield* service.wayOf(MINE)).toBe(undefined);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* ask(MINE, next)).toEqual(WAY);
      yield* service.refuse(MINE);
      // A Mate in a new container remembers no removal: the line hears it has to be let in all the same.
      const anew = yield* entryOver();
      expect(yield* anew.ask(MINE, yield* anew.word)).toEqual({ answer: "waits", asks: true });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (decided === undefined) { → if (decided === undefined && wayIn(yield* read(0), key) === undefined) {
it.effect(
  "YC-ONLYYES: Zerops listing a key lets nobody in and no press on a key that never asked does; a press the Mate did not keep is no yes; breaks: a key somebody added to the project by other means gets a Mate's computer in",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const { service, paths, keys, word, ask, asks } = yield* entryOver(world);
      keys.add(MINE);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "unknown" });
      const line = yield* word;
      expect(yield* ask(MINE, line)).toEqual({ answer: "waits", asks: true });
      expect(yield* service.wayOf(MINE)).toBe(undefined);
      expect(yield* service.letIn(THEIRS)).toMatchObject({ refused: expect.any(String) });
      yield* service.refuse(THEIRS);
      expect(decidedOn(paths, THEIRS)).toBe(undefined);
      // Nobody's yet: no hand-over would ever end what is let in now.
      world.owner = undefined;
      expect(yield* service.letIn(MINE)).toMatchObject({ refused: expect.any(String) });
      // A Mate without an owner: it would be nobody's for good, and no work may use it.
      world.owner = null;
      expect(yield* service.letIn(MINE)).toMatchObject({
        refused: expect.stringMatching(/no owner/),
      });
      expect(decidedOn(paths, MINE)).toBe(undefined);
      world.owner = EVA;
      // Where it cannot be written, it did not happen.
      NodeFS.writeFileSync(paths.keys, "");
      expect(yield* service.letIn(MINE)).toMatchObject({ refused: expect.any(String) });
      NodeFS.rmSync(paths.keys);
      expect(yield* asks).toEqual([ASKS]);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | !(isLetIn(decidedOn(paths, key)) && isIn(key))) → decidedOn(paths, key) === undefined)
it.effect(
  "YC-HALFWAY: One let in whose key never reached Zerops still asks, is let in by pressing again, and after half an hour its yes is over; breaks: a press Zerops did not take shows it as let in, or opens the project a week later",
  () =>
    Effect.gen(function* () {
      const { service, paths, keys, word, ask, asks, press, changed } = yield* entryOver();
      const line = yield* word;
      yield* ask(MINE, line);
      expect(yield* service.letIn(MINE)).toBe(undefined);
      yield* changed;
      yield* TestClock.adjust("10 seconds");
      expect(yield* asks).toEqual([ASKS]);
      expect(yield* ask(MINE, line)).toEqual({ answer: "waits" });
      expect(yield* service.wayOf(MINE)).toBe(undefined);
      yield* press(MINE);
      expect(yield* service.wayOf(MINE)).toEqual(WAY.way);
      keys.clear();
      yield* TestClock.adjust("3 hours");
      expect(decidedOn(paths, MINE)).toBe("ended");
      expect(yield* asks).toEqual([]);
      // The browser slept with the key in its hand.
      keys.add(MINE);
      yield* TestClock.adjust("1 hour");
      expect(keys.has(MINE)).toBe(false);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | isLetIn(decided) && isIn(key) && !kept.has(key) → isLetIn(decided) && isIn(key) && asking().some((ask) => ask.key === key)
it.effect(
  "YC-COMING: One let in that never came stays before the person, however long and over a restart of the Mate, and Remove takes its key off Zerops; breaks: its window was closed right after the press, and its key into the project stays where nobody sees it",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const first = yield* entryOver(world);
      yield* first.ask(MINE, yield* first.word);
      // Its window is closed now: it never asks again.
      yield* first.press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* first.asks).toEqual([COMING]);
      yield* TestClock.adjust("3 hours");
      const { service, paths, keys, ask, asks, changed } = yield* entryOver(world, first.paths);
      expect(yield* asks).toEqual([COMING]);
      // Its line's word went with the old process, not its yes.
      expect(yield* ask(MINE, "w".repeat(22))).toEqual(WAY);
      // Here, it stands among the Mate's computers alone.
      writeComputerRecord(paths, RECORD);
      expect(yield* asks).toEqual([]);
      NodeFS.rmSync(paths.record(RECORD.id));
      expect(yield* asks).toEqual([COMING]);
      // It came just as Remove was pressed.
      writeComputerRecord(paths, RECORD);
      yield* service.refuse(MINE);
      expect(readComputerRecords(paths).computers).toEqual([]);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(keys.has(MINE)).toBe(false);
      expect(yield* asks).toEqual([]);
      // Its connector, if it runs, learns that it is over.
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "forgotten" });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (offers !== undefined && !askNow.some(({ key }) => key === offers)) kept.add(offers); → if (offers !== undefined) kept.add(offers);
it.effect(
  "YC-LASTSTEP: One the Mate knows, let in for a line pasted there, stands as not here yet until its person said yes there, and one that only switches never does; breaks: the page falls silent after Same code, connect, and nobody goes back to press Return",
  () =>
    Effect.gen(function* () {
      const { paths, ask, press, word, asks } = yield* entryOver();
      const { key: _, ...overVpn } = RECORD;
      writeComputerRecord(paths, { ...overVpn, offers: MINE });
      writeComputerRecord(paths, { ...overVpn, id: "fedcba9876543210", offers: THEIRS });
      yield* press(THEIRS);
      yield* ask(MINE, yield* word);
      expect(yield* asks).toEqual([ASKS]);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* asks).toEqual([COMING]);
      writeComputerRecord(paths, RECORD);
      expect(yield* asks).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | decidedOn(paths, key) !== "ended" → decided !== "ended"
it.effect(
  "YC-LASTWORD: What the person pressed last about a key holds: let in after Not mine it comes in, also while Zerops is taking the key off, and turned away before Zerops has it, it leaves when it gets there; breaks: Switch on a computer turned away once never works again, or a key taken back stays in",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const taking = yield* Deferred.make<void>();
      const { service, paths, keys, ask, press, changed } = yield* entryOver(
        world,
        undefined,
        Deferred.await(taking),
      );
      // Over a VPN they offer their keys: the page can let them in, and they ask with no word.
      const { key: _, ...overVpn } = RECORD;
      writeComputerRecord(paths, { ...overVpn, offers: MINE });
      writeComputerRecord(paths, { ...overVpn, id: "fedcba9876543210", offers: THEIRS });
      yield* press(MINE);
      yield* press(THEIRS);
      yield* TestClock.adjust("5 seconds");
      yield* service.refuse(MINE);
      yield* service.refuse(THEIRS);
      // Not mine is about the key alone: it goes on over its VPN, and Switch stands there still.
      expect(readComputerRecords(paths).computers).toHaveLength(2);
      yield* changed;
      yield* TestClock.adjust("1 second");
      // One removal is on its way to Zerops and the other is next: a yes waits for the first alone.
      const again = [yield* Effect.forkChild(press(MINE)), yield* Effect.forkChild(press(THEIRS))];
      yield* TestClock.adjust("1 second");
      expect([decidedOn(paths, MINE), decidedOn(paths, THEIRS)]).toEqual(["ended", "ended"]);
      yield* Deferred.succeed(taking, undefined);
      for (const one of again) yield* Fiber.join(one);
      yield* TestClock.adjust("2 minutes");
      expect([keys.has(MINE), keys.has(THEIRS)]).toEqual([true, true]);
      expect(yield* ask(MINE, undefined)).toEqual(WAY);
      // In another window, between the Mate's answer and Zerops.
      keys.delete(MINE);
      yield* service.letIn(MINE);
      yield* service.refuse(MINE);
      yield* changed;
      yield* TestClock.adjust("2 seconds");
      keys.add(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(keys.has(MINE)).toBe(false);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (end !== undefined && end >= pressedAt) return { refused: NOT_ASKING }; →
it.effect(
  "YC-LATERNO: Not mine pressed while a yes to the same key still waits for Zerops holds; breaks: the computer they turned away last comes in",
  () =>
    Effect.gen(function* () {
      const taking = yield* Deferred.make<void>();
      const { service, paths, keys, word, ask, press, changed } = yield* entryOver(
        undefined,
        undefined,
        Deferred.await(taking),
      );
      const { key: _, ...overVpn } = RECORD;
      writeComputerRecord(paths, { ...overVpn, offers: MINE });
      keys.add(THEIRS);
      endKey(paths, THEIRS, 0);
      yield* changed;
      yield* TestClock.adjust("1 second");
      const line = yield* word;
      yield* ask(MINE, line);
      const yes = yield* Effect.forkChild(press(MINE));
      yield* TestClock.adjust("1 second");
      yield* service.refuse(MINE);
      yield* Deferred.succeed(taking, undefined);
      expect(yield* Fiber.join(yes)).toMatchObject({ refused: expect.any(String) });
      expect([decidedOn(paths, MINE), keys.has(MINE)]).toEqual(["ended", false]);
      expect(yield* ask(MINE, line)).toEqual({ answer: "refused" });
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | lastList = undefined; → void lastList;
it.effect(
  "YC-NOTYETBACK: One let in again after its key was taken off Zerops is not shown as let in before Zerops has the key once more; breaks: the page says a computer is in while the press on it failed",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const { service, keys, word, ask, asks, press, changed } = yield* entryOver(world);
      world.silentAfterRemoval = true;
      yield* ask(MINE, yield* word);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* asks).toEqual([COMING]);
      yield* service.refuse(MINE);
      yield* changed;
      yield* TestClock.adjust("1 second");
      expect(keys.has(MINE)).toBe(false);
      yield* ask(MINE, yield* word);
      yield* service.letIn(MINE);
      expect(yield* asks).toEqual([ASKS]);
    }),
);

// witness: apps/server/src/zerops/ZeropsComputerEntry.ts | if (way === "unreadable") return { answer: "waits" }; → if (way === "unreadable") return { answer: "unknown" };
it.effect(
  "YC-NOLIST: While Zerops does not answer, nobody turns into one let in or taken off, and one let in is told to wait; breaks: an outage tells a connected computer to be connected again",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const { keys, word, ask, asks, press } = yield* entryOver(world);
      const line = yield* word;
      yield* ask(MINE, line);
      world.up = false;
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      expect(yield* asks).toEqual([ASKS]);
      expect(yield* ask(MINE, line)).toEqual({ answer: "waits" });
      world.up = true;
      yield* TestClock.adjust("1 minute");
      expect(yield* asks).toEqual([COMING]);
      world.up = false;
      yield* TestClock.adjust("2 hours");
      expect(yield* asks).toEqual([COMING]);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "waits" });
      // Taken off at Zerops by hand: it is let in no more, and hears it.
      world.up = true;
      keys.clear();
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "waits" });
      yield* TestClock.adjust("5 seconds");
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "unknown" });
    }),
);

// witness: apps/server/src/zerops/computer/client.ts | if (key !== undefined) endKey(paths, key, at); → if (key === "") endKey(paths, key, at);
it.effect(
  "YC-KEYGONE: A computer forgotten from the page and from the Mate's terminal at once is gone, its key leaves Zerops, tried again until it has, and never takes a new yes with it; breaks: a computer the person took away still enters their project, or one connected anew is thrown out",
  () =>
    Effect.gen(function* () {
      const world = zerops();
      const { paths, keys, word, ask, press, changed } = yield* entryOver(world);
      writeComputerRecord(paths, RECORD);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      world.up = false;
      const at = yield* Clock.currentTimeMillis;
      const forget = () => forgetComputer(paths, RECORD.id, at);
      yield* Effect.promise(() => Promise.all([forget(), forget()]));
      expect(readComputerRecords(paths).computers).toEqual([]);
      yield* changed;
      yield* TestClock.adjust("10 seconds");
      expect(keys.has(MINE)).toBe(true);
      world.up = true;
      yield* TestClock.adjust("2 minutes");
      expect(keys.has(MINE)).toBe(false);
      expect(yield* ask(MINE, undefined)).toEqual({ answer: "forgotten" });
      // Forgotten once more while Zerops is silent, and connected again before the key left it.
      yield* TestClock.adjust("1 minute");
      const line = yield* word;
      yield* ask(MINE, line);
      yield* press(MINE);
      yield* TestClock.adjust("5 seconds");
      world.up = false;
      writeComputerRecord(paths, RECORD);
      endKey(paths, MINE, yield* Clock.currentTimeMillis);
      yield* changed;
      yield* TestClock.adjust("10 seconds");
      world.up = true;
      expect(yield* ask(MINE, line)).toEqual({ answer: "refused" });
      const next = yield* word;
      expect(yield* ask(MINE, next)).toEqual({ answer: "waits", asks: true });
      expect(keys.has(MINE)).toBe(true);
      yield* press(MINE);
      yield* TestClock.adjust("2 hours");
      expect([keys.has(MINE), yield* ask(MINE, next)]).toEqual([true, WAY]);
    }),
);

// witness: apps/server/src/zerops/computer/attach.ts | isLetIn(decided) ? [{ id: key, person: decided.person }] : [], → [],
it("YC-YESLEAVES: A key let in is its person's, before any computer came with it, and ends when they are no longer the Mate's; breaks: a hand-over before the first connection leaves the last owner's key in the project", async () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yes-"));
  const paths = computerPaths(dir);
  try {
    letKeyIn(paths, MINE, { name: "Studio", system: "linux", person: EVA, at: 0 });
    letKeyIn(paths, THEIRS, { name: "Studio", system: "linux", person: EVA, at: 0 });
    writeComputerRecord(paths, { ...RECORD, key: THEIRS });
    const all = computersOfPeople(paths);
    expect(all.map(({ id, person }) => [id, person])).toEqual([
      [RECORD.id, EVA],
      [MINE, EVA],
      [THEIRS, EVA],
    ]);
    for (const one of all) await leaveWithPerson(paths, one);
    expect(computersOfPeople(paths)).toEqual([]);
    expect([decidedOn(paths, MINE), decidedOn(paths, THEIRS)]).toEqual(["ended", "ended"]);
    // A yes cut short is none.
    NodeFS.writeFileSync(
      `${paths.keys}/${Buffer.from(MINE, "base64").toString("base64url")}`,
      '{"na',
    );
    expect(decidedOn(paths, MINE)).toBe("ended");
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/attach.ts | entry.waiting ? { offers: entry.key } : { key: entry.key } → entry.waiting ? {} : { key: entry.key }
it("YC-KEYKEPT: The Mate notes the key a computer comes with, or offers beside its VPN, also with no page open, and keeps it while a computer says none; breaks: Forget leaves the key at Zerops", () => {
  const hello = { project: "P1", id: "0123456789abcdef", claim: true };
  const own = arrived(hello, computer, undefined, "jan", { key: MINE });
  expect(own?.key).toBe(MINE);
  const offers = arrived(hello, computer, undefined, "jan", { key: MINE, waiting: true });
  expect([offers?.key, offers?.offers]).toEqual([undefined, MINE]);
  const back = { ...hello, claim: false };
  expect(arrived(back, computer, offers, "jan", { key: THEIRS, waiting: true })?.offers).toBe(
    THEIRS,
  );
  expect(arrived(back, computer, offers, "jan", { key: MINE })).not.toHaveProperty("offers");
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
