import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Result from "effect/Result";
import * as TestClock from "effect/testing/TestClock";

import { layerTest, ServerConfig } from "../../config.ts";
import { resolveZeropsEnvironment } from "../ZeropsEnvironment.ts";
import { layer as gitCredentialLayer, ZeropsGitCredential } from "../ZeropsGitCredential.ts";
import {
  extractApiKeyFromStore,
  make,
  MATE_POOL_ORGANISATION,
  onFirstKey,
  requestWithMateKey,
  resolveMateKey,
  snapshotOnlyReader,
  untilNotOnlyHanded,
} from "../ZeropsMateKey.ts";
import {
  layer as observeCredentialLayer,
  makeObserveCredentialFile,
  ZeropsObserveCredentialFile,
} from "../ZeropsObserveCredentialFile.ts";

/** Hand-built so the fixture stays outside the repo's JSON.stringify ban. */
const storeDoc = (key: string): string => `{"ZCP_API_KEY":"${key}"}`;

/** A watch that never fires on its own. */
const noWatch = () => ({ dispose: () => {} });

// witness: apps/server/src/zerops/ZeropsMateKey.ts | if (input.lastGoodStoreKey !== undefined) { → if (input.lastGoodStoreKey === undefined) {
it("CR1: The Mate's own Zerops key is the env store's `ZCP_API_KEY` when the store carries one, the boot snapshot when it carries none, and when the store cannot be read the last key read from it, else the snapshot", () => {
  const fromStore = resolveMateKey({
    storeRead: Result.succeed("store-key"),
    lastGoodStoreKey: undefined,
    snapshot: "snapshot-key",
  });
  expect(fromStore.key).toBe("store-key");
  expect(fromStore.lastGoodStoreKey).toBe("store-key");

  const storeWithoutKey = resolveMateKey({
    storeRead: Result.succeed(undefined),
    lastGoodStoreKey: undefined,
    snapshot: "snapshot-key",
  });
  expect(storeWithoutKey.key).toBe("snapshot-key");

  const unreadableAfterGood = resolveMateKey({
    storeRead: Result.fail("read error"),
    lastGoodStoreKey: "last-good",
    snapshot: "snapshot-key",
  });
  expect(unreadableAfterGood.key).toBe("last-good");
  expect(unreadableAfterGood.lastGoodStoreKey).toBe("last-good");

  const unreadableNeverGood = resolveMateKey({
    storeRead: Result.fail("read error"),
    lastGoodStoreKey: undefined,
    snapshot: "snapshot-key",
  });
  expect(unreadableNeverGood.key).toBe("snapshot-key");
});

// witness: apps/server/src/zerops/ZeropsMateKey.ts | return trimmed.length > 0 ? trimmed : undefined; → return trimmed;
it("CR2: An env store whose `ZCP_API_KEY` is blank, not a string or missing, or which is not a flat object, carries no key, and a key's surrounding whitespace is not part of it", () => {
  for (const [doc, expected] of [
    [{ ZCP_API_KEY: "live-key" }, "live-key"],
    [{ ZCP_API_KEY: "  live-key  " }, "live-key"],
    [{ ZCP_API_KEY: "   " }, undefined],
    [{ OTHER: "x" }, undefined],
    [{ ZCP_API_KEY: 1 }, undefined],
    [[1, 2], undefined],
    [null, undefined],
    ["ZCP_API_KEY", undefined],
  ] as const) {
    expect(extractApiKeyFromStore(doc)).toBe(expected);
  }
});

// witness: apps/server/src/zerops/ZeropsMateKey.ts | if (cached !== undefined && cached.changes === changes) return cached; → if (cached !== undefined) return cached;
it.effect(
  "CR3: The Mate's key is read again when the env store changes, and never because time passed",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-key-" });
      const storePath = path.join(dir, "env.json");
      yield* fs.writeFileString(storePath, storeDoc("old-key"));
      const watched: Array<{ readonly target: string; readonly onChange: () => void }> = [];
      const reader = yield* make({
        fs,
        snapshot: "snapshot-key",
        storePath,
        watch: (target, onChange) => {
          watched.push({ target, onChange });
          return { dispose: () => {} };
        },
      });
      expect(watched.map((watch) => watch.target)).toEqual([storePath]);
      expect(yield* reader.read).toBe("old-key");
      yield* fs.writeFileString(storePath, storeDoc("new-key"));
      yield* TestClock.adjust(Duration.hours(1));
      expect(yield* reader.read).toBe("old-key");
      watched[0]!.onChange();
      expect(yield* reader.read).toBe("new-key");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateKey.ts | if (response1.status !== 401 && response1.status !== 403) { → if (response1.status !== 403) {
it.effect(
  "CR4: An own-key request refused with 401 or 403 is sent once more with the key read again, and a key still refused is not tried a third time",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      for (const status of [401, 403]) {
        const okDir = yield* fs.makeTempDirectoryScoped({ prefix: `mate-key-retry-ok-${status}-` });
        const okStore = path.join(okDir, "env.json");
        yield* fs.writeFileString(okStore, storeDoc("old-key"));
        const okReader = yield* make({
          fs,
          snapshot: undefined,
          storePath: okStore,
          watch: noWatch,
        });
        const seen: Array<string> = [];
        const retried = yield* requestWithMateKey(okReader, (token) =>
          Effect.gen(function* () {
            seen.push(token);
            if (token === "old-key") {
              // The platform rotated the key between the first attempt leaving and its refusal arriving.
              yield* fs.writeFileString(okStore, storeDoc("new-key"));
              return { status };
            }
            return { status: 200 };
          }),
        );
        expect(seen).toEqual(["old-key", "new-key"]);
        expect(retried.token).toBe("new-key");
        expect(retried.response).toEqual({ status: 200 });

        const failDir = yield* fs.makeTempDirectoryScoped({
          prefix: `mate-key-retry-fail-${status}-`,
        });
        const failStore = path.join(failDir, "env.json");
        yield* fs.writeFileString(failStore, storeDoc("old-key"));
        const failReader = yield* make({
          fs,
          snapshot: undefined,
          storePath: failStore,
          watch: noWatch,
        });
        let calls = 0;
        const refused = yield* requestWithMateKey(failReader, (token) =>
          Effect.gen(function* () {
            calls++;
            if (token === "old-key") {
              yield* fs.writeFileString(failStore, storeDoc("new-key"));
            }
            return { status };
          }),
        );
        expect(calls).toBe(2);
        expect(refused.token).toBe("new-key");
        expect(refused.response).toEqual({ status });
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateKey.ts | if (token1 === undefined) return { token: undefined, response: undefined }; → if (token1 === "") return { token: undefined, response: undefined };
it.effect("CR5: With no key at all, no own-key request is sent", () =>
  Effect.gen(function* () {
    let calls = 0;
    const result = yield* requestWithMateKey(snapshotOnlyReader(undefined), (token) => {
      calls++;
      return Effect.succeed({ status: 200, token });
    });
    expect(result).toEqual({ token: undefined, response: undefined });
    expect(calls).toBe(0);
  }),
);

// witness: apps/server/src/zerops/ZeropsObserveCredentialFile.ts | mode: 0o600, → mode: 0o644,
it.effect(
  "CR6: The Observe credential is kept whole in a file only its user can read (0600), in a directory only its user can enter (0700), replaced in one rename that leaves no staged file",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "mate-observe-credential-" });
      const directory = path.join(root, ".zcp", "hq");
      const at = path.join(directory, "observe-credential");
      const file = yield* makeObserveCredentialFile(at);
      assert.isTrue(yield* file.write("zobs.org.first"));
      assert.isTrue(yield* file.write("zobs.org.second"));
      assert.strictEqual(yield* fs.readFileString(at), "zobs.org.second");
      assert.strictEqual((yield* fs.stat(at)).mode & 0o777, 0o600);
      assert.strictEqual((yield* fs.stat(directory)).mode & 0o777, 0o700);
      assert.deepStrictEqual(yield* fs.readDirectory(directory), ["observe-credential"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsObserveCredentialFile.ts | (credential === null ? fs.remove(at, { force: true }) : keep(credential)).pipe( → (credential === null ? fs.remove(at) : keep(credential)).pipe(
it.effect(
  "CR7: Revoking the Observe credential reports success once the file is gone, an absent file included, and a write or removal that fails reports failure and leaves what was there",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const revokedRoot = yield* fs.makeTempDirectoryScoped({ prefix: "mate-observe-credential-" });
      const revokedAt = path.join(revokedRoot, ".zcp", "hq", "observe-credential");
      const revoked = yield* makeObserveCredentialFile(revokedAt);
      assert.isTrue(yield* revoked.write(null));
      assert.isTrue(yield* revoked.write("zobs.org.first"));
      assert.isTrue(yield* revoked.write(null));
      assert.isFalse(yield* fs.exists(revokedAt));

      const occupiedRoot = yield* fs.makeTempDirectoryScoped({
        prefix: "mate-observe-credential-",
      });
      const occupiedDirectory = path.join(occupiedRoot, ".zcp", "hq");
      const occupiedAt = path.join(occupiedDirectory, "observe-credential");
      const occupied = yield* makeObserveCredentialFile(occupiedAt);
      yield* fs.makeDirectory(occupiedDirectory, { recursive: true });
      yield* fs.makeDirectory(occupiedAt);
      yield* fs.writeFileString(`${occupiedAt}/occupied`, "keep");
      assert.isFalse(yield* occupied.write("zobs.org.first"));
      assert.isFalse(yield* occupied.write(null));
      assert.strictEqual(yield* fs.readFileString(`${occupiedAt}/occupied`), "keep");
      assert.deepStrictEqual(yield* fs.readDirectory(occupiedDirectory), ["observe-credential"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsObserveCredentialFile.ts | const writes = yield* Semaphore.make(1); → const writes = yield* Semaphore.make(2);
it.effect(
  "CR8: A revocation that arrives while the Observe credential is being written waits for the write, so the credential ends removed",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "mate-observe-credential-" });
      const at = path.join(root, ".zcp", "hq", "observe-credential");
      const writing = yield* Deferred.make<void>();
      const finish = yield* Deferred.make<void>();
      // A removal of the credential that began during the held rename lands before it, as it
      // would have on disk: the case does not depend on which of the two I/O calls Node ends first.
      let removing = false;
      const removed = yield* Deferred.make<void>();
      const file = yield* makeObserveCredentialFile(at).pipe(
        Effect.provideService(FileSystem.FileSystem, {
          ...fs,
          remove: (target, options) =>
            target === at
              ? Effect.sync(() => {
                  removing = true;
                }).pipe(
                  Effect.andThen(fs.remove(target, options)),
                  Effect.ensuring(Deferred.succeed(removed, undefined)),
                )
              : fs.remove(target, options),
          rename: (from, to) =>
            Deferred.succeed(writing, undefined).pipe(
              Effect.andThen(Deferred.await(finish)),
              Effect.andThen(
                Effect.suspend(() => (removing ? Deferred.await(removed) : Effect.void)),
              ),
              Effect.andThen(fs.rename(from, to)),
            ),
        }),
      );
      const first = yield* file.write("zobs.org.first").pipe(Effect.forkChild);
      yield* Deferred.await(writing);
      // Started at once, so the revocation has arrived before the write is let finish.
      const revoke = yield* file.write(null).pipe(Effect.forkChild({ startImmediately: true }));
      yield* Deferred.succeed(finish, undefined);
      assert.isTrue(yield* Fiber.join(first));
      assert.isTrue(yield* Fiber.join(revoke));
      assert.isFalse(yield* fs.exists(at));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsObserveCredentialFile.ts | path.join(config.homeDir, ".zcp", "hq", "observe-credential"), → path.join(config.secretsDir, "observe-credential"),
it.effect(
  "CR9: Outside a Zerops container Observe delivery is refused, and inside one the credential goes to `.zcp/hq/observe-credential` under the Mate's home, never among the Mate's secrets",
  () =>
    Effect.gen(function* () {
      yield* Effect.gen(function* () {
        const file = yield* ZeropsObserveCredentialFile;
        assert.isFalse(yield* file.write("zobs.org.first"));
        assert.isFalse(yield* file.write(null));
      }).pipe(
        Effect.provide(
          observeCredentialLayer.pipe(
            Layer.provide(layerTest("/tmp", { prefix: "observe-config-" })),
          ),
        ),
        Effect.scoped,
      );

      yield* Effect.gen(function* () {
        const config = yield* ServerConfig;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const file = yield* ZeropsObserveCredentialFile;
        const home = path.join(config.homeDir, ".zcp", "hq", "observe-credential");
        assert.isTrue(yield* file.write("zobs.org.profile"));
        assert.isTrue(yield* fs.exists(home));
        assert.strictEqual(yield* fs.readFileString(home), "zobs.org.profile");
        assert.isFalse(yield* fs.exists(path.join(config.secretsDir, "observe-credential")));
      }).pipe(
        Effect.provide(
          observeCredentialLayer.pipe(
            Layer.provideMerge(
              Layer.effect(
                ServerConfig,
                Effect.gen(function* () {
                  const config = yield* ServerConfig;
                  return {
                    ...config,
                    zerops: resolveZeropsEnvironment({ projectId: "project", apiHost: undefined }),
                  };
                }),
              ).pipe(Layer.provide(layerTest("/tmp", { prefix: "observe-home-" }))),
            ),
          ),
        ),
        Effect.scoped,
      );
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsGitCredential.ts | write: (credential) => Ref.set(held, Option.fromNullOr(credential)), → write: (credential) => (credential === null ? Effect.void : Ref.set(held, Option.some(credential))),
it.effect(
  "CR12: HQ's Git credential is held in the server's memory only and never written to disk, and HQ's revocation drops it; breaks: the credential lands in a file the agent's shell can read",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "mate-git-credential-" });
      const files = fs.readDirectory(home, { recursive: true });
      // The server's home and secrets live in `home`, where a keeper on disk would put its file.
      yield* Effect.gen(function* () {
        const before = yield* files;
        const keeper = yield* ZeropsGitCredential;
        assert.isFalse(yield* keeper.held);
        yield* keeper.write("ORG.secret-1");
        yield* keeper.write("ORG.secret-2");
        assert.isTrue(yield* keeper.held);
        assert.deepStrictEqual(yield* files, before);
        yield* keeper.write(null);
        assert.isFalse(yield* keeper.held);
        assert.deepStrictEqual(yield* files, before);
      }).pipe(
        Effect.provide(
          gitCredentialLayer.pipe(
            Layer.provideMerge(
              Layer.effect(
                ServerConfig,
                Effect.gen(function* () {
                  const config = yield* ServerConfig;
                  return {
                    ...config,
                    zerops: resolveZeropsEnvironment({ projectId: "project", apiHost: undefined }),
                  };
                }),
              ).pipe(Layer.provide(layerTest(home, home))),
            ),
          ),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateKey.ts | untilSource(reader, (source) => source === "store" || source === "snapshot"), → untilSource(reader, (source) => source !== undefined),
it.effect(
  "CR13: zcp's key steps run once, with the key, at the first key the container holds: at once when it starts with one, else at the store change that brings it, never at a change that brings none nor at a key HQ handed the server; breaks: a pooled Mate claimed by its owner never configures, or configures before zcp finds a key",
  () =>
    Effect.gen(function* () {
      // The store as it reads after each change: the reader moves on only when the wait asks.
      const runWith = (stores: ReadonlyArray<string | undefined>, handedAt?: number) =>
        Effect.gen(function* () {
          let at = 0;
          const ranWith: Array<string | undefined> = [];
          const reader = {
            lastSource: Effect.sync(() =>
              at === handedAt ? "handed" : stores[at] === undefined ? undefined : "store",
            ),
            revision: Effect.sync(() => at),
            changedSince: () => Effect.sync(() => void at++),
          };
          yield* onFirstKey(
            reader,
            Effect.sync(() => void ranWith.push(stores[at])),
          );
          return { ranWith, changes: at };
        });
      expect(yield* runWith(["boot-key", "later-key"])).toEqual({
        ranWith: ["boot-key"],
        changes: 0,
      });
      expect(yield* runWith([undefined, undefined, "claimed-key", "later-key"])).toEqual({
        ranWith: ["claimed-key"],
        changes: 2,
      });
      expect(yield* runWith([undefined, undefined, "claimed-key"], 1)).toEqual({
        ranWith: ["claimed-key"],
        changes: 2,
      });
    }),
);

/** A store document naming the organisation the project is in. */
const orgStoreDoc = (key: string, org: string): string =>
  `{"ZCP_API_KEY":"${key}","ZEROPS_ClientId":"${org}"}`;

// witness: apps/server/src/zerops/ZeropsMateKey.ts | const pool = resolved.key !== undefined && poolKeys.has(resolved.key); → const pool = false;
it.effect(
  "CR14: A key the env store carried while it named the Mate pool's organisation is no key: an unclaimed pool item, and the item its claim moved out of the pool until its owner's key arrives, dial HQ with none; breaks: a claimed pool Mate links on the pool key Zerops revokes at the claim's end and its birth hangs",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-key-" });
      const storePath = path.join(dir, "env.json");
      yield* fs.writeFileString(storePath, orgStoreDoc("pool-key", MATE_POOL_ORGANISATION));
      const watched: Array<() => void> = [];
      const reader = yield* make({
        fs,
        snapshot: "pool-key",
        storePath,
        watch: (_target, onChange) => {
          watched.push(onChange);
          return { dispose: () => {} };
        },
      });
      expect(yield* reader.read).toBeUndefined();
      expect(yield* reader.pooled).toBe(true);
      yield* fs.writeFileString(storePath, orgStoreDoc("pool-key", "owner-org"));
      watched[0]!();
      expect(yield* reader.read).toBeUndefined();
      expect(yield* reader.pooled).toBe(false);
      yield* fs.writeFileString(storePath, orgStoreDoc("owner-key", "owner-org"));
      watched[0]!();
      expect(yield* reader.read).toBe("owner-key");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateKey.ts | if (entry.key !== undefined || handed !== undefined) return Effect.succeed(false); → if (entry.key !== undefined) return Effect.succeed(false);
it.effect(
  "CR-HANDED: A Mate that holds no key takes the one HQ hands it, once: it wakes who waits for a key, a second one and any handed to a Mate with its own are refused, the store's key goes before it from its first write, and a run waits for that write at most its bound; breaks: a new Mate waits seconds for its variable, or a handed key replaces the one its project holds",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "mate-key-" });
      const storePath = path.join(dir, "env.json");
      yield* fs.writeFileString(storePath, orgStoreDoc("pool-key", MATE_POOL_ORGANISATION));
      const watched: Array<() => void> = [];
      const reader = yield* make({
        fs,
        snapshot: undefined,
        storePath,
        watch: (_target, onChange) => {
          watched.push(onChange);
          return { dispose: () => {} };
        },
      });
      const mark = yield* reader.revision;
      const woken = yield* reader
        .changedSince(mark)
        .pipe(Effect.forkChild({ startImmediately: true }));
      const taken = yield* Effect.all([reader.take("handed-key"), reader.take("second-key")], {
        concurrency: "unbounded",
      });
      expect(taken.toSorted()).toEqual([false, true]);
      yield* Fiber.join(woken);
      const held = yield* reader.read;
      expect(held).toBe(taken[0] ? "handed-key" : "second-key");
      expect(yield* reader.lastSource).toBe("handed");
      expect(yield* reader.take("third-key")).toBe(false);

      const bounded = yield* untilNotOnlyHanded(reader, "15 seconds").pipe(
        Effect.forkChild({ startImmediately: true }),
      );
      yield* TestClock.adjust("14 seconds");
      expect(bounded.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(bounded);

      const waiting = yield* untilNotOnlyHanded(reader, "15 seconds").pipe(
        Effect.forkChild({ startImmediately: true }),
      );
      yield* fs.writeFileString(storePath, orgStoreDoc("owner-key", "owner-org"));
      watched[0]!();
      yield* Fiber.join(waiting);
      expect([yield* reader.read, yield* reader.lastSource]).toEqual(["owner-key", "store"]);
      expect(yield* reader.take("late-key")).toBe(false);
      expect(yield* reader.read).toBe("owner-key");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
