// @effect-diagnostics nodeBuiltinImport:off
/**
 * Lets the person's computers into the project's private network, each with a key of its own
 * (`computer/entry.ts`): the words their lines carry, who asks, the way in once Zerops lists the key,
 * and the keys the person took back taken off Zerops. Only a person's own session can add a key
 * there; the Mate's key reads the list and removes.
 *
 * @module ZeropsComputerEntry
 */
import * as NodeFS from "node:fs";
import * as NodeUtil from "node:util";

import type {
  ZeropsComputerActed,
  ZeropsComputerAsk,
  ZeropsComputersState,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpClient } from "effect/http";

import { ServerConfig } from "../config.ts";
import { readComputerRecords } from "./computer/attach.ts";
import { forgetComputer } from "./computer/client.ts";
import {
  addressesOf,
  encodeAddresses,
  savedAddresses,
  type Answer,
  type Asking,
  decidedKeys,
  decidedOn,
  endedAt,
  endKey,
  isLetIn,
  letKeyIn,
  makeAsks,
  TAKEN_MS,
  type Way,
  wayIn,
} from "./computer/entry.ts";
import { canonical } from "./computer/host/door.ts";
import { type ComputerPaths, computerPaths } from "./computer/record.ts";
import { watchDoor } from "./computer/watch.ts";
import type { DoorClosing } from "./computer/wire.ts";
import { watchFolder, type WatchFiles } from "./fileWatch.ts";
import { readJson, zeropsGet } from "./zeropsApiRead.ts";
import { zeropsDelete } from "./zeropsApiWrite.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { type MateOwner, ZeropsMateOwner } from "./ZeropsMateOwner.ts";

/** Several computers that ask at once are answered from one read of Zerops. */
const LIST_KEPT_MS = 2_000;
/** A list that said nothing, or a key that stays there, is looked at again by then. */
const LOOK_AGAIN = "1 minute";
/**
 * When Zerops' list is read after something was decided. Then hourly, for as long as a key was ever
 * decided about: the browser adds a key by itself, and one that slept before that may do it any time later.
 */
const LOOKS = ["5 seconds", "1 minute"] as const;
const LOOK_LATER = "1 hour";

/** As long as the watcher waits for a proof before it tells HQ (mate-loader, `lateProof`), less the burst. */
const PROVE_MS = 28_000;
const PROVE_AGAIN = "5 seconds";
/** One connector opens several connections at once. */
const BURST = "2 seconds";

const NOT_ASKING = "It no longer asks. Paste a new line on that computer.";
const NO_OWNER_YET = "The Mate doesn't know yet whose it is. Try again in a moment.";
const NO_OWNER = "This Mate has no owner, so nobody's computer can be connected to it.";
const NOT_KEPT = "The Mate could not write it down, so nothing changed. Try again.";

export interface EntryOptions {
  readonly paths: ComputerPaths;
  /** Zerops' list of the project's keys, as it answers it; nothing where it did not. */
  readonly list: Effect.Effect<unknown>;
  /** Asks Zerops to drop the key; whether it is gone, its list says. */
  readonly remove: (key: string) => Effect.Effect<void>;
  readonly owner: Effect.Effect<MateOwner>;
  /** Ends a computer that came with a key taken back. */
  readonly forget: (id: string) => Effect.Effect<void>;
  readonly watch: WatchFiles;
  /** The watcher of who comes into the Mate's server; `mine` tells it an address is the person's own computer's. */
  readonly watcher: (
    closing: (event: DoorClosing) => void,
  ) => Pick<ReturnType<typeof watchDoor>, "mine" | "stop">;
  readonly now?: () => number;
}

export class ZeropsComputerEntry extends Context.Service<
  ZeropsComputerEntry,
  {
    /** What the page shows of it; nothing outside a Zerops project. */
    readonly shown: Effect.Effect<ZeropsComputersState["entry"]>;
    /** Somebody asks, or no longer does. */
    readonly changes: Stream.Stream<void>;
    readonly answer: (asking: Asking) => Effect.Effect<Answer>;
    /** The person lets this key in. Only after this the page gives it to Zerops. */
    readonly letIn: (key: string) => Effect.Effect<ZeropsComputerActed>;
    /** The person takes a key back, or never let it in. */
    readonly refuse: (key: string) => Effect.Effect<void>;
    /** The way of a key that is in, as Zerops says now. */
    readonly wayOf: (key: string) => Effect.Effect<Way | "unreadable" | undefined>;
  }
>()("t3/zerops/ZeropsComputerEntry") {}

export const make = (options: EntryOptions) =>
  Effect.gen(function* () {
    const { paths } = options;
    const now = options.now ?? Date.now;
    const asks = makeAsks(now);
    const changed = yield* PubSub.sliding<void>(1);
    const reading = yield* Semaphore.make(1);
    /** A yes and a removal never cross: a key let in again is not taken off by an end from before. */
    const deciding = yield* Semaphore.make(1);
    let listed: { readonly at: number; readonly body: unknown } | undefined;
    /** The last list that was one: what the page shows never waits for Zerops. */
    let lastList: unknown;
    // A removal clears the page's list. The watcher still needs the other computers' addresses.
    let lastReadable: unknown;
    /** Keys taken off Zerops since that list. */
    const takenOff = new Set<string>();
    const warned = new Set<string>();
    const letIn = (decisions: ReturnType<typeof decidedKeys>) =>
      new Set(
        decisions.flatMap(({ key, decided }) =>
          isLetIn(decided) && !takenOff.has(key) ? [key] : [],
        ),
      );
    const saveAddresses = Effect.suspend(() => {
      const file = paths.addresses;
      try {
        const decisions = decidedKeys(paths);
        const keys = letIn(decisions);
        const exists = NodeFS.existsSync(file);
        if (lastReadable === undefined && keys.size > 0) {
          // Whose address is whose is not known yet: a key ended since the file was written takes all of them.
          const written = exists ? Math.floor(NodeFS.statSync(file).mtimeMs) : Infinity;
          if (!decisions.some(({ key }) => (endedAt(paths, key) ?? -1) >= written)) {
            return Effect.void;
          }
        }
        if (!exists && decisions.length === 0) return Effect.void;
        const previous = savedAddresses(file);
        const addresses = { ...addressesOf(lastReadable, keys), vouched: true };
        if (NodeUtil.isDeepStrictEqual(previous, addresses)) return Effect.void;
        const next = encodeAddresses(addresses);
        try {
          NodeFS.writeFileSync(`${file}.new`, next, { mode: 0o600 });
          NodeFS.renameSync(`${file}.new`, file);
        } catch (error) {
          if (
            (error as NodeJS.ErrnoException).code === "ENOSPC" &&
            previous?.addresses.some((address) => !addresses.addresses.includes(address))
          ) {
            NodeFS.truncateSync(file);
          }
          throw error;
        }
        return Effect.void;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "unknown";
        if (warned.has(code)) return Effect.void;
        warned.add(code);
        return Effect.logWarning(`zerops computers: could not update ${file} (${code})`);
      }
    });

    /** For the page: what cannot be read just now is no yes to show. */
    const decided = () => {
      try {
        return decidedKeys(paths);
      } catch {
        return [];
      }
    };
    /** Who asks. A key taken back asks again only with a line pasted since. */
    const asking = (): ReadonlyArray<ZeropsComputerAsk> =>
      asks.asking().flatMap(({ ask, at }) => {
        const end = endedAt(paths, ask.key);
        return end === undefined || at > end ? [ask] : [];
      });
    const shown = (): ReadonlyArray<ZeropsComputerAsk> => {
      const kept = keysKept();
      const { computers, unreadable } = readComputerRecords(paths);
      const askNow = asking();
      // One that only offers its key stands in its own row, until a line there asks with it.
      for (const { offers } of computers) {
        if (offers !== undefined && !askNow.some(({ key }) => key === offers)) kept.add(offers);
      }
      const isIn = (key: string) => typeof wayIn(lastList, key) === "object";
      return [
        ...askNow.filter(({ key }) => !(isLetIn(decidedOn(paths, key)) && isIn(key))),
        // One let in stands here until it is a computer of this Mate's.
        ...decided().flatMap(({ key, decided }) =>
          // A record that cannot be read may be the one of this key.
          isLetIn(decided) && isIn(key) && !kept.has(key) && !unreadable
            ? [{ key, name: decided.name, system: decided.system, in: true as const }]
            : [],
        ),
      ];
    };
    let said: ReadonlyArray<ZeropsComputerAsk> = [];
    /** Tells the page where what it shows is another. */
    const say = Effect.suspend(() => {
      const next = shown();
      if (NodeUtil.isDeepStrictEqual(said, next)) return Effect.void;
      said = next;
      return Effect.asVoid(PubSub.publish(changed, undefined));
    });

    const read = (keptMs: number) =>
      reading
        .withPermits(1)(
          Effect.gen(function* () {
            const at = yield* Clock.currentTimeMillis;
            if (listed === undefined || at - listed.at >= keptMs) {
              const body = yield* options.list;
              listed = { at, body };
              if (wayIn(body, "") !== "unreadable") {
                lastList = body;
                lastReadable = body;
                takenOff.clear();
              }
            }
            yield* saveAddresses;
            return listed.body;
          }),
        )
        .pipe(Effect.tap(() => say));
    /** The keys computers of this Mate's came with; the ones they only offer stand in their rows. */
    const keysKept = () =>
      new Set(readComputerRecords(paths).computers.flatMap(({ key }) => key ?? []));

    const told = (heard: "waits" | "unknown" | "used"): Answer =>
      heard === "waits" ? { answer: "waits", asks: true } : { answer: heard };
    const answer = (asked: Asking): Effect.Effect<Answer> =>
      Effect.gen(function* () {
        const { key, word } = asked;
        const decided = decidedOn(paths, key);
        if (decided === "ended") {
          // Until the person lets it in anew, all it can do is ask, and only with another line than before.
          const heard = asks.ask(asked);
          yield* say;
          const stands = asking().some((ask) => ask.key === key);
          // To a connector that runs it is over; to the line in its terminal it was turned away.
          if (word === undefined) return { answer: stands ? "waits" : "forgotten" };
          return heard === "waits" && !stands ? { answer: "refused" } : told(heard);
        }
        if (decided === "unreadable") return { answer: "waits" };
        if (decided === undefined) {
          // Nobody let it in: Zerops' list is no yes, and a stranger's word costs Zerops no read.
          const heard = asks.ask(asked);
          yield* say;
          return told(heard);
        }
        const way = wayIn(yield* read(LIST_KEPT_MS), key);
        // Taken back, or let in anew, while Zerops was asked.
        const since = decidedOn(paths, key);
        if (since === "ended") return yield* answer(asked);
        if (way === "unreadable") return { answer: "waits" };
        if (way !== undefined) return { answer: "way", way };
        const heard = asks.ask(asked);
        yield* say;
        // The page is on its way to Zerops with it.
        return isLetIn(since) && now() - since.at < TAKEN_MS ? { answer: "waits" } : told(heard);
      });

    /** One look at Zerops' list; says whether it is worth another one soon. */
    const look = Effect.gen(function* () {
      yield* saveAddresses;
      if (decidedKeys(paths).length === 0) return false;
      let body = yield* read(0);
      const kept = keysKept();
      let again = false;
      for (const { key } of decidedKeys(paths)) {
        if (wayIn(body, "") === "unreadable") return true;
        // Read anew: a removal before this one may have taken a while, and the person pressed meanwhile.
        const decided = decidedOn(paths, key);
        if (decided === "unreadable") again = true;
        const listedNow = wayIn(body, key) !== undefined;
        // A press that never reached Zerops lets nobody in later.
        if (isLetIn(decided) && !listedNow && !kept.has(key) && now() - decided.at >= TAKEN_MS) {
          endKey(paths, key, now());
        }
        if (decided !== "ended" || !listedNow) continue;
        again = true;
        body = yield* deciding.withPermits(1)(
          Effect.gen(function* () {
            if (decidedOn(paths, key) !== "ended") return body;
            yield* options.remove(key);
            takenOff.add(key);
            // The next yes to this key is not to show by the list from before.
            lastList = undefined;
            return yield* read(0);
          }),
        );
      }
      return again;
    });
    const sweep = Effect.scoped(
      Effect.gen(function* () {
        const changes = yield* options.watch;
        let looks = 0;
        while (true) {
          const again = yield* look;
          yield* say;
          if (decidedKeys(paths).length === 0) {
            yield* changes.next;
            continue;
          }
          const wait = again ? LOOK_AGAIN : (LOOKS[looks] ?? LOOK_LATER);
          const woken = yield* Effect.raceFirst(
            Effect.as(changes.next, true),
            Effect.as(Effect.sleep(wait), false),
          );
          looks = woken ? 0 : looks + 1;
        }
      }),
    ).pipe(
      Effect.catchCause((why) =>
        Effect.logWarning("zerops computers: a look at the project's keys failed", why),
      ),
      Effect.andThen(Effect.sleep(LOOK_AGAIN)),
      Effect.forever,
    );
    yield* Effect.forkScoped(sweep);

    /**
     * A computer that dials and gives up, or falls asleep meanwhile, leaves no link to say whose it was. Only a list
     * read after it came says it: an address of a deleted key goes to the next one.
     */
    const proveOwn = Effect.gen(function* () {
      const came = yield* Queue.unbounded<string>();
      const { mine } = yield* Effect.acquireRelease(
        Effect.sync(() =>
          options.watcher(({ address, computer }) => {
            if (computer && address) Queue.offerUnsafe(came, address);
          }),
        ),
        ({ stop }) => Effect.sync(stop),
      );
      const prove = Effect.fnUntraced(function* (addresses: ReadonlySet<string>) {
        const until = (yield* Clock.currentTimeMillis) + PROVE_MS;
        while ((yield* Clock.currentTimeMillis) < until) {
          const body = yield* read(0);
          if (wayIn(body, "") !== "unreadable") {
            const own = new Set(
              addressesOf(body, letIn(decidedKeys(paths))).addresses.map(canonical),
            );
            for (const address of addresses) if (own.has(canonical(address))) mine(address);
            return;
          }
          yield* Effect.sleep(PROVE_AGAIN);
        }
      });
      while (true) {
        const first = yield* Queue.take(came);
        yield* Effect.sleep(BURST);
        const addresses = new Set([first, ...(yield* Queue.clear(came))]);
        yield* Effect.forkScoped(
          prove(addresses).pipe(
            Effect.catchCause((why) =>
              Effect.logWarning("zerops computers: whose connection it was is not known", why),
            ),
          ),
        );
      }
    });
    yield* Effect.forkScoped(proveOwn);

    return {
      shown: Effect.sync(() => ({ word: asks.word(), asks: shown() })),
      changes: Stream.fromPubSub(changed),
      answer,
      letIn: Effect.fnUntraced(function* (key: string) {
        const pressedAt = now();
        return yield* deciding.withPermits(1)(
          Effect.gen(function* () {
            const owner = yield* options.owner;
            // Its computer is nobody's then, and no hand-over would ever end it.
            if (owner === undefined) return { refused: NO_OWNER_YET };
            // Only what its person asked for may use a computer: nobody's, no work ever could.
            if (owner === null) return { refused: NO_OWNER };
            const before = decidedOn(paths, key);
            // Taken back while this press waited: the later word holds.
            const end = endedAt(paths, key);
            if (end !== undefined && end >= pressedAt) return { refused: NOT_ASKING };
            // One that asks, one that offers it beside its VPN, or a yes given already: never any key.
            const known =
              asking().find((ask) => ask.key === key) ??
              readComputerRecords(paths).computers.find(
                (one) => one.key === key || one.offers === key,
              )?.computer ??
              (isLetIn(before) ? before : undefined);
            if (known === undefined) return { refused: NOT_ASKING };
            const { name, system } = known;
            const kept = yield* Effect.sync(() => {
              try {
                letKeyIn(paths, key, { name, system, person: owner, at: now() });
                return true;
              } catch {
                return false;
              }
            });
            if (kept) yield* saveAddresses;
            yield* say;
            return kept ? undefined : { refused: NOT_KEPT };
          }),
        );
      }),
      refuse: (key) =>
        Effect.gen(function* () {
          const decided = decidedOn(paths, key);
          if (decided === undefined && !asking().some((ask) => ask.key === key)) return;
          yield* Effect.sync(() => endKey(paths, key, now()));
          yield* saveAddresses;
          yield* say;
          // It came just as it was taken back.
          for (const { id, key: with_ } of readComputerRecords(paths).computers) {
            if (with_ === key) yield* options.forget(id);
          }
        }),
      wayOf: (key) =>
        Effect.gen(function* () {
          if (!isLetIn(decidedOn(paths, key))) return undefined;
          return wayIn(yield* read(0), key);
        }),
    } satisfies ZeropsComputerEntry["Service"];
  });

export const layer = Layer.effect(
  ZeropsComputerEntry,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const zerops = config.zerops;
    if (zerops === undefined) {
      return {
        shown: Effect.undefined,
        changes: Stream.empty,
        answer: () => Effect.succeed<Answer>({ answer: "unknown" }),
        letIn: () => Effect.undefined,
        refuse: () => Effect.void,
        wayOf: () => Effect.undefined,
      } satisfies ZeropsComputerEntry["Service"];
    }
    const mateKey = yield* ZeropsMateKey;
    const { owner } = yield* ZeropsMateOwner;
    const http = yield* HttpClient.HttpClient;
    const url = `${zerops.apiBaseUrl}/project/${encodeURIComponent(zerops.projectId)}/vpn`;
    const paths = computerPaths(config.baseDir);
    const list = Effect.gen(function* () {
      const call = { op: "the project's VPN keys read", bound: "5 seconds" } as const;
      const { response } = yield* requestWithMateKey(mateKey, (token) =>
        zeropsGet({ url: `${url}/list`, token, ...call }),
      );
      return response?.status === 200 ? yield* readJson(response, call) : undefined;
    }).pipe(
      Effect.catch((error) =>
        Effect.as(Effect.logWarning(`zerops computers: ${error.reason}`), undefined),
      ),
      Effect.provideService(HttpClient.HttpClient, http),
    );
    return yield* make({
      paths,
      owner,
      forget: (id) => Effect.asVoid(Effect.promise(() => forgetComputer(paths, id))),
      watch: watchFolder(paths.keys),
      watcher: (closing) => watchDoor(undefined, closing),
      list,
      remove: (key) =>
        Effect.gen(function* () {
          const op = "a forgotten computer's VPN key delete";
          const { response } = yield* requestWithMateKey(mateKey, (token) =>
            zeropsDelete({ url, token, body: { publicKey: key }, op }),
          );
          if (response?.status !== 200) return;
          yield* Effect.logInfo("zerops computers: a forgotten computer's key left Zerops");
        }).pipe(
          Effect.catch((error) => Effect.logWarning(`zerops computers: ${error.reason}`)),
          Effect.provideService(HttpClient.HttpClient, http),
        ),
    });
  }),
);
