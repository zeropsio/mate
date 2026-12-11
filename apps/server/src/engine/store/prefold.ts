/**
 * A staged build's fold of every owner's record into snapshots of its own key, run while the
 * running build still serves (`mate prefold`, which zcp runs after the staged install's smoke
 * test). Snapshots are keyed by their kind's state shape, so the staged build's rows sit beside the
 * running build's and neither reads the other's. When the staged build boots, each owner's load
 * folds only the events written since. Nothing here migrates: a database whose engine migrations
 * are not exactly this build's is left as it is, and the boot folds as it would without this.
 *
 * @module engine/store/prefold
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { ConversationId } from "@t3tools/contracts";

import type { AnyDomain } from "../owners.ts";
import { makeEngineStore, ownersToFold } from "./EngineStore.ts";
import { ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID } from "./migrations.ts";

export interface PrefoldReport {
  /** Why nothing was folded; absent when the owners were. */
  readonly skipped?: string;
  readonly owners: ReadonlyArray<{
    readonly owner: ConversationId;
    readonly kind: string;
    readonly headSeq: number;
    readonly ms: number;
  }>;
}

export const prefold = Effect.fn("prefold")(function* (domains: ReadonlyArray<AnyDomain>) {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ readonly name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${ENGINE_MIGRATIONS_TABLE}
  `;
  const [row] =
    tables.length === 0
      ? []
      : yield* sql<{
          readonly appliedId: number | null;
        }>`SELECT MAX(migration_id) AS "appliedId" FROM ${sql(ENGINE_MIGRATIONS_TABLE)}`
          .withoutTransform;
  const applied = row?.appliedId ?? null;
  if (applied !== KNOWN_ENGINE_MIGRATION_ID) {
    return {
      skipped: `engine migrations applied ${applied ?? "none"}, this build's ${KNOWN_ENGINE_MIGRATION_ID}`,
      owners: [],
    } satisfies PrefoldReport;
  }
  const domainOf = (owner: ConversationId) => domains.find((domain) => domain.owns(owner));
  const store = yield* makeEngineStore();
  const owners: Array<PrefoldReport["owners"][number]> = [];
  for (const owner of yield* ownersToFold(domainOf)) {
    const domain = domainOf(owner)!;
    const started = yield* Clock.currentTimeMillis;
    const state = yield* store.owner(domain).load(owner);
    const ms = (yield* Clock.currentTimeMillis) - started;
    owners.push({ owner, kind: domain.kind, headSeq: state.headSeq, ms });
  }
  return { owners } satisfies PrefoldReport;
});
