// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { expect, it } from "@effect/vitest";

import {
  awaitUpdateCommitted,
  beginLoaderAttempt,
  commitUpdateCandidate,
  isDarkCandidate,
} from "../update/UpdateCandidate.ts";
import { restoreAbandonedSnapshotSync, writeCommitMark } from "./mateUpdateDatabase.ts";

const databaseDir = () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "loader-commit-"));
  const db = NodePath.join(dir, "state.sqlite");
  NodeFS.writeFileSync(db, "migrated");
  NodeFS.writeFileSync(`${db}-wal`, "wal of the migrated file");
  NodeFS.writeFileSync(`${db}.snapshot-40-7`, "before");
  return { dir, db };
};

// witness: apps/server/src/zerops/mateUpdateDatabase.ts | markedAttempt = NodeFS.readFileSync(commitMarkFile(dbPath), "utf8").trim(); → markedAttempt = undefined;
it.effect(
  "RH-ABANDONRESTORE: An abandoned attempt puts its snapshot back over the migrated file, its WAL gone, unless its own commit mark stands; another attempt's mark does not hold it; breaks: an abandon after the commit undoes a committed migration, or the old server opens a migrated database",
  () =>
    Effect.gen(function* () {
      const plain = databaseDir();
      expect(restoreAbandonedSnapshotSync(plain.db, "12.ab12cd34.a")).toBe("40-7");
      expect(NodeFS.readFileSync(plain.db, "utf8")).toBe("before");
      expect(NodeFS.existsSync(`${plain.db}-wal`)).toBe(false);

      const committed = databaseDir();
      yield* writeCommitMark(committed.db, "12.ab12cd34.a");
      expect(restoreAbandonedSnapshotSync(committed.db, "12.ab12cd34.a")).toBeUndefined();
      expect(NodeFS.readFileSync(committed.db, "utf8")).toBe("migrated");

      const other = databaseDir();
      yield* writeCommitMark(other.db, "11.ab12cd34.b");
      expect(restoreAbandonedSnapshotSync(other.db, "12.ab12cd34.a")).toBe("40-7");
      for (const { dir } of [plain, committed, other])
        NodeFS.rmSync(dir, { recursive: true, force: true });
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/update/UpdateCandidate.ts | isDarkCandidate() ? Effect.promise(() => openedAt) : Effect.void, → Effect.void,
it.effect(
  "RH-DARKOPEN: A loader's candidate stays dark, what waits for its commit waiting, until the commit opens it; a committed-kind start opens at once; breaks: a candidate nobody committed links to HQ, delivers or sets up, or a committed restart never opens",
  () =>
    Effect.gen(function* () {
      beginLoaderAttempt({
        id: "12.ab12cd34.a",
        kind: "candidate",
        slot: "a",
        watchdogFd: undefined,
      });
      expect(isDarkCandidate()).toBe(true);
      const waiting = yield* Effect.forkChild(awaitUpdateCommitted);
      yield* Effect.yieldNow;
      expect(waiting.pollUnsafe()).toBeUndefined();
      commitUpdateCandidate();
      yield* Fiber.join(waiting);
      expect(isDarkCandidate()).toBe(false);

      beginLoaderAttempt({
        id: "13.ab12cd34.b",
        kind: "committed",
        slot: "b",
        watchdogFd: undefined,
      });
      expect(isDarkCandidate()).toBe(false);
      yield* awaitUpdateCommitted;
    }),
);
