/**
 * ZeropsMateKey — where this Mate's own Zerops key comes from, re-read live.
 *
 * `ZeropsEnvironment.apiToken` is a boot snapshot: `cli/config.ts` reads
 * `ZCP_API_KEY` once, at process start. The key lives on the `zcp` service as
 * a sensitive variable and can change while the Mate runs, when it is
 * re-minted or regenerated (`zeropsio/zcp:docs/spec-mate.md` §3.3, "The
 * project key"). The platform's live env store
 * (`ZeropsEnvironment.envStorePath`, `LoadLiveEnvStorePath` in zcp) reflects
 * the change within seconds. A Mate that only ever read its boot snapshot
 * would keep answering with the value that was true when it started, until a
 * container restart.
 *
 * There is no second on-disk fallback file for this key: `zcp init`'s own
 * `mate.env` (`../zcp/internal/mate/mate.go` `EnvFilePath`) carries only the
 * non-secret `T3CODE_ZEROPS_*` identifiers — "Only non-secret identifiers
 * ever go in — never a token" (`mate.go:95-97`) — so `ZCP_API_KEY` is never
 * written there. The precedence is therefore the live store, then the boot
 * snapshot, then a key HQ handed over (`hqKeyHttp.ts`).
 *
 * HQ hands a new Mate the key it also wrote to the service's variable, seconds
 * before the store carries it. The reader takes one only while it resolves
 * none, keeps it in memory alone and drops it once the store or the snapshot
 * gives a key. A server that restarts before that holds no key and waits for
 * the store's write. zcp reads the store itself, so what zcp needs a key for
 * waits for the container's own ({@link onFirstKey}, {@link untilNotOnlyHanded}).
 *
 * A `ZeropsMateKeyReader` keeps the key it resolved until the store changes:
 * it watches the store file and re-reads it at the next read after a change
 * (or after a refusal invalidates it), never on a timer. It is safe to share:
 * every own-key read in this process — the door, the membership watch, the
 * signers gate — is handed the SAME reader and sees the same key, invalidated
 * together.
 *
 * @module ZeropsMateKey
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";

import * as ServerConfig from "../config.ts";
import { type WatcherHandle, watchWithFallback } from "./ZeropsAgentAuthWatcher.ts";
import * as ZeropsKeyRefusal from "./ZeropsKeyRefusal.ts";

/** Which source a resolved key most recently came from. */
export type ZeropsMateKeySource = "store" | "snapshot" | "handed";

/** The env store key this Mate's own key is published under. */
const MATE_KEY_STORE_FIELD = "ZCP_API_KEY";

/** The env store key naming the organisation the container's project is in now. */
const ORGANISATION_STORE_FIELD = "ZEROPS_ClientId";

/**
 * Zerops' organisation holding the Mate pool's unclaimed items (mate-dev facts ZEROPS-271): a claim
 * moves the project out of it into the claimer's organisation, under the same project id.
 */
export const MATE_POOL_ORGANISATION = "2DPFW9LDTre1FaUJDBA9fg";

/** The organisation a parsed env-store document names, `undefined` where it names none. */
const organisationOf = (parsed: unknown): string | undefined => {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  const value = (parsed as Record<string, unknown>)[ORGANISATION_STORE_FIELD];
  return typeof value === "string" ? value : undefined;
};

/**
 * Reads `ZCP_API_KEY` out of a parsed env-store document. `undefined` for
 * anything that is not a flat object, or where the field is missing, not a
 * string, or blank — never a thrown error, so a caller can treat "no key
 * here" and "not a store at all" alike.
 */
export const extractApiKeyFromStore = (parsed: unknown): string | undefined => {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const value = (parsed as Record<string, unknown>)[MATE_KEY_STORE_FIELD];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const decodeUnknownJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * Resolves the key precedence for one snapshot in time, given whether the
 * store could be read at all:
 *
 * - store read and carried a key → that key (and it becomes the new
 *   `lastGoodStoreKey`).
 * - store read but carried no key → the boot snapshot (a store that simply
 *   does not have the field is not a failure to keep the old value over).
 * - store unreadable (missing, malformed, not an object) → the last
 *   store-sourced key this reader has ever seen, else the boot snapshot.
 */
export const resolveMateKey = (input: {
  readonly storeRead: Result.Result<string | undefined, unknown>;
  readonly lastGoodStoreKey: string | undefined;
  readonly snapshot: string | undefined;
}): {
  readonly key: string | undefined;
  readonly lastGoodStoreKey: string | undefined;
  readonly source: ZeropsMateKeySource | undefined;
} => {
  if (Result.isSuccess(input.storeRead)) {
    const key = input.storeRead.success;
    if (key !== undefined) return { key, lastGoodStoreKey: key, source: "store" };
    return {
      key: input.snapshot,
      lastGoodStoreKey: input.lastGoodStoreKey,
      source: input.snapshot !== undefined ? "snapshot" : undefined,
    };
  }
  // Unreadable store: a key this reader has already vouched for beats
  // falling to the (possibly stale-project) boot snapshot, and is still
  // reported as store-sourced — it came from the store, just not this read.
  if (input.lastGoodStoreKey !== undefined) {
    return {
      key: input.lastGoodStoreKey,
      lastGoodStoreKey: input.lastGoodStoreKey,
      source: "store",
    };
  }
  return {
    key: input.snapshot,
    lastGoodStoreKey: input.lastGoodStoreKey,
    source: input.snapshot !== undefined ? "snapshot" : undefined,
  };
};

export interface ZeropsMateKeyReader {
  /** Live readers report refusals; snapshot-only fixtures have no platform or HQ link. */
  readonly refusal?: ZeropsKeyRefusal.ZeropsKeyRefusal;
  /**
   * The key to use for the Mate's own reads right now — the one last resolved
   * while the store has not changed since, freshly resolved otherwise. Never
   * logged; never appears in a span or an error payload.
   */
  readonly read: Effect.Effect<string | undefined>;
  /** Which source the key {@link read} would answer right now came from. */
  readonly lastSource: Effect.Effect<ZeropsMateKeySource | undefined>;
  /** Forces the next {@link read} to re-resolve, as a change of the store does. */
  readonly invalidate: Effect.Effect<void>;
  /** Whether the store names the Mate pool's organisation: an unclaimed pool item. */
  readonly pooled: Effect.Effect<boolean>;
  /** The organisation the store says the container's project is in now; none where it says none. */
  readonly organisation: Effect.Effect<string | undefined>;
  /** Takes the key HQ handed over, unless the Mate holds one already; answers whether it took it. */
  readonly take: (key: string) => Effect.Effect<boolean>;
  /**
   * How often the store has changed or a key was taken so far (never {@link invalidate}): a mark
   * for {@link changedSince}.
   */
  readonly revision: Effect.Effect<number>;
  /**
   * Completes once the store has changed, or a key was taken, after {@link revision} answered
   * `mark`: the owner may have set the key or a variable it is judged by. Never, where there is no
   * store.
   */
  readonly changedSince: (mark: number) => Effect.Effect<void>;
}

interface CacheEntry {
  readonly key: string | undefined;
  readonly pooled: boolean;
  readonly organisation: string | undefined;
  readonly source: ZeropsMateKeySource | undefined;
  /** How many changes the store had seen when this entry's read began. */
  readonly changes: number;
}

/**
 * Builds a reader over a real (or test) filesystem. `snapshot` is the boot
 * value (`ZeropsEnvironment.apiToken`) to fall back to; `storePath` is
 * `ZeropsEnvironment.envStorePath`, watched through `watch` for as long as
 * the scope lives.
 */
export const make = (input: {
  readonly fs: FileSystem.FileSystem;
  readonly snapshot: string | undefined;
  readonly storePath: string;
  readonly watch: (target: string, onChange: () => void) => WatcherHandle;
}): Effect.Effect<ZeropsMateKeyReader, never, Scope.Scope> =>
  Effect.gen(function* () {
    const { storePath } = input;
    const cache = yield* Ref.make<CacheEntry | undefined>(undefined);
    // Counted synchronously in the watcher's callback: a read that began before a change cannot
    // keep what it read past it.
    let changes = 0;
    // The store's own changes, apart from `invalidate`'s; each counted before it is told.
    let storeChanges = 0;
    const storeChanged = yield* PubSub.unbounded<void>();
    const changed = () => {
      changes++;
      storeChanges++;
      PubSub.publishUnsafe(storeChanged, undefined);
    };
    const handle = input.watch(storePath, changed);
    yield* Effect.addFinalizer(() => Effect.sync(() => handle.dispose()));
    const lastGoodStoreKey = yield* Ref.make<string | undefined>(undefined);
    // The keys the store carried while it named the pool's organisation: the pool item's own key,
    // an integration token of the pool organisation that Zerops revokes when the item is claimed.
    // It never dials HQ: the Mate waits for its owner's key, as with no key at all.
    // TODO: pool items will stop carrying ZCP_API_KEY; then delete this check.
    const poolKeys = new Set<string>();
    let handed: string | undefined;

    const readStoreResult = input.fs.readFileString(storePath).pipe(
      Effect.flatMap(decodeUnknownJson),
      Effect.map((parsed) => ({
        key: extractApiKeyFromStore(parsed),
        organisation: organisationOf(parsed),
      })),
      Effect.result,
    );

    const resolveNow = Effect.gen(function* () {
      const seen = changes;
      const stored = yield* readStoreResult;
      const pooled =
        Result.isSuccess(stored) && stored.success.organisation === MATE_POOL_ORGANISATION;
      if (pooled && stored.success.key !== undefined) poolKeys.add(stored.success.key);
      if (pooled && input.snapshot !== undefined) poolKeys.add(input.snapshot);
      const lastGood = yield* Ref.get(lastGoodStoreKey);
      const resolved = resolveMateKey({
        storeRead: Result.map(stored, (read) => read.key),
        lastGoodStoreKey: lastGood,
        snapshot: input.snapshot,
      });
      if (resolved.lastGoodStoreKey !== lastGood) {
        yield* Ref.set(lastGoodStoreKey, resolved.lastGoodStoreKey);
      }
      const pool = resolved.key !== undefined && poolKeys.has(resolved.key);
      const own = pool ? undefined : resolved.key;
      if (own !== undefined) handed = undefined;
      const entry: CacheEntry = {
        key: own ?? handed,
        source: own !== undefined ? resolved.source : handed !== undefined ? "handed" : undefined,
        pooled,
        organisation: Result.isSuccess(stored) ? stored.success.organisation : undefined,
        changes: seen,
      };
      yield* Ref.set(cache, entry);
      return entry;
    });

    const currentOrResolve = Effect.gen(function* () {
      const cached = yield* Ref.get(cache);
      if (cached !== undefined && cached.changes === changes) return cached;
      return yield* resolveNow;
    });

    const read = currentOrResolve.pipe(Effect.map((entry) => entry.key));
    const lastSource = currentOrResolve.pipe(Effect.map((entry) => entry.source));
    const pooled = currentOrResolve.pipe(Effect.map((entry) => entry.pooled));
    const organisation = currentOrResolve.pipe(Effect.map((entry) => entry.organisation));

    const invalidate = Effect.sync(() => {
      changes++;
    });

    // The check and the taking are one synchronous step, so of two hand-overs one is refused.
    const take = (key: string): Effect.Effect<boolean> =>
      Effect.flatMap(currentOrResolve, (entry) => {
        if (entry.key !== undefined || handed !== undefined) return Effect.succeed(false);
        handed = key;
        changed();
        return Effect.succeed(true);
      });

    const revision = Effect.sync(() => storeChanges);
    // Subscribed before the count is looked at, so a change between the two is still heard.
    const changedSince = (mark: number) =>
      Effect.scoped(
        Effect.gen(function* () {
          const told = yield* PubSub.subscribe(storeChanged);
          while (storeChanges <= mark) yield* PubSub.take(told);
        }),
      );

    const refusal = yield* ZeropsKeyRefusal.make(Effect.andThen(invalidate, read));
    return {
      read,
      lastSource,
      pooled,
      organisation,
      invalidate,
      take,
      revision,
      changedSince,
      refusal,
    };
  });

/**
 * A reader with no live store of its own: `read` always answers `snapshot`,
 * `lastSource` always answers `"snapshot"` (or `undefined` for no key at
 * all), and `invalidate` is a no-op. Used explicitly where there is no live
 * platform to read from — fixtures mode — never as a hidden default for a
 * production consumer.
 */
export const snapshotOnlyReader = (snapshot: string | undefined): ZeropsMateKeyReader => ({
  read: Effect.succeed(snapshot),
  lastSource: Effect.succeed(snapshot !== undefined ? "snapshot" : undefined),
  pooled: Effect.succeed(false),
  organisation: Effect.succeed(undefined),
  invalidate: Effect.void,
  take: () => Effect.succeed(false),
  revision: Effect.succeed(0),
  changedSince: () => Effect.never,
});

const untilSource = (
  reader: Pick<ZeropsMateKeyReader, "lastSource" | "revision" | "changedSince">,
  met: (source: ZeropsMateKeySource | undefined) => boolean,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    while (true) {
      // Marked before the read, so a store change between the two still wakes the wait.
      const mark = yield* reader.revision;
      if (met(yield* reader.lastSource)) return;
      yield* reader.changedSince(mark);
    }
  });

/** How long a run and what it asks zcp wait for a key HQ handed over to reach the store too. */
const CONTAINER_KEY_WAIT = Duration.seconds(15);

/**
 * Waits, at most {@link CONTAINER_KEY_WAIT}, while the Mate holds only the key HQ handed it: the
 * store, where zcp finds the key, gets the same one seconds later.
 */
export const untilNotOnlyHanded = (
  reader: Pick<ZeropsMateKeyReader, "lastSource" | "revision" | "changedSince">,
): Effect.Effect<void> =>
  untilSource(reader, (source) => source !== "handed").pipe(
    Effect.timeoutOption(CONTAINER_KEY_WAIT),
    Effect.asVoid,
  );

/** Waits until the container holds a key itself, where zcp finds it. */
export const untilContainerKey = (
  reader: Pick<ZeropsMateKeyReader, "lastSource" | "revision" | "changedSince">,
): Effect.Effect<void> =>
  untilSource(reader, (source) => source === "store" || source === "snapshot");

/**
 * Runs `run` once, at the first key this server run finds in its container: at once when it starts with one, else
 * at the change of the store that brings one — never on a timer. A Mate made without its key (a
 * pooled one, its key written when its owner claims it) is configured when the key arrives; one
 * whose key came before this server started is configured too, since the key may have arrived
 * after zcp's own start-up steps ran without it.
 */
export const onFirstKey = <E, R>(
  reader: Pick<ZeropsMateKeyReader, "lastSource" | "revision" | "changedSince">,
  run: Effect.Effect<void, E, R>,
): Effect.Effect<void, E, R> => Effect.andThen(untilContainerKey(reader), run);

/**
 * Runs one own-key request, and on `401`/`403` invalidates the reader,
 * re-resolves, and retries exactly once with the new key — never more than
 * once, so a key that is simply wrong does not loop. `token: undefined`
 * (nothing to try) short-circuits without calling `request`. Each request's
 * refusal belongs to the admission HQ had named as that request started.
 */
export const requestWithMateKey = <A extends { readonly status: number }, E, R>(
  reader: ZeropsMateKeyReader,
  request: (token: string) => Effect.Effect<A, E, R>,
): Effect.Effect<{ readonly token: string | undefined; readonly response: A | undefined }, E, R> =>
  Effect.gen(function* () {
    const token1 = yield* reader.read;
    if (token1 === undefined) return { token: undefined, response: undefined };

    const admission1 = yield* reader.refusal?.admission ?? Effect.undefined;
    const response1 = yield* request(token1);
    if (response1.status !== 401 && response1.status !== 403) {
      return { token: token1, response: response1 };
    }

    const token2 = yield* reader.refusal
      ? reader.refusal.check(token1, response1.status, admission1)
      : Effect.andThen(reader.invalidate, reader.read);
    if (token2 === undefined || token2 === token1) {
      return { token: token1, response: response1 };
    }

    const admission2 = yield* reader.refusal?.admission ?? Effect.undefined;
    const response2 = yield* request(token2);
    if (response2.status === 401 && reader.refusal !== undefined) {
      yield* reader.refusal.check(token2, response2.status, admission2);
    }
    return { token: token2, response: response2 };
  });

/**
 * The process-wide reader every own-key consumer shares: the door, the
 * membership watch and the signers gate all pull this one Tag, so a key
 * rotated once is picked up once, and its cache and invalidation are shared
 * rather than duplicated per consumer.
 */
export class ZeropsMateKey extends Context.Service<ZeropsMateKey, ZeropsMateKeyReader>()(
  "t3/zerops/ZeropsMateKey",
) {}

/**
 * Built once from this container's own config and filesystem. Live only:
 * fixtures mode provides {@link snapshotOnlyReader} directly instead of this
 * layer, since there is no platform underneath it to read a store from.
 */
export const layer = Layer.effect(
  ZeropsMateKey,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    // Outside a Zerops container there is no platform store to read.
    if (config.zerops === undefined) return ZeropsMateKey.of(snapshotOnlyReader(undefined));
    return ZeropsMateKey.of(
      yield* make({
        fs,
        snapshot: config.zerops.apiToken,
        storePath: config.zerops.envStorePath,
        // The store's directory stands in while the file does not exist yet.
        watch: (target, onChange) => watchWithFallback(target, path.dirname(target), onChange),
      }),
    );
  }),
);
