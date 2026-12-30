/** Completed native turns wait here until HQ commits and acknowledges their identities. */
import {
  UsageNativeCost,
  UsageProviderKind,
  UsageFact,
  UsageOrigin,
  AGENT_USAGE_BATCH_BYTES,
  AGENT_USAGE_BATCH_MAX,
  AGENT_USAGE_CAPTURE_PROTOCOL,
} from "@t3tools/contracts";
import {
  usageCanonical,
  usageDigest,
  usageOriginId,
  usageFactId,
  UsageLinkUp,
  type UsageLinkDown,
} from "@t3tools/shared/agentUsage";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import { retryUsageStorage } from "./UsageStorage.ts";

const Binding = Schema.Struct({
  orgId: Schema.NonEmptyString,
  projectId: Schema.NonEmptyString,
  mateId: Schema.NonEmptyString,
});
export type UsageBinding = typeof Binding.Type;
const CompletedUsage = Schema.Struct({
  provider: UsageProviderKind,
  at: UsageFact.fields.time.fields.at,
  nativeThreadId: UsageFact.fields.sessionId,
  nativeTurnId: UsageFact.fields.nativeId,
  models: UsageFact.fields.models,
  nativeCost: Schema.NullOr(UsageNativeCost),
  parentId: UsageFact.fields.parentId,
});
type CompletedUsage = typeof CompletedUsage.Type;
class UsageOutboxError extends Schema.TaggedError<UsageOutboxError>()("UsageOutboxError", {
  code: Schema.String,
}) {
  override get message() {
    return this.code;
  }
}
const decodeResponse = Schema.decodeUnknownSync(Schema.fromJsonString(CompletedUsage));
const decodeBinding = Schema.decodeUnknownSync(Schema.fromJsonString(Binding));
const validateBinding = Schema.decodeUnknownEffect(Binding);
const validateResponse = Schema.decodeUnknownEffect(CompletedUsage);
const validateFact = Schema.decodeUnknownEffect(UsageFact);
const validateBatch = Schema.decodeUnknownEffect(UsageLinkUp);
const canonicalModels = (models: CompletedUsage["models"]) =>
  [...models].sort((a, b) => {
    const left = a.model ?? "";
    const right = b.model ?? "";
    return left < right ? -1 : left > right ? 1 : 0;
  });
const semantic = ({ at: _at, ...turn }: CompletedUsage) => ({
  ...turn,
  models: canonicalModels(turn.models),
});
const keyOf = (response: CompletedUsage) =>
  usageDigest([response.provider, response.nativeThreadId, response.nativeTurnId]);
const identityOf = (fact: UsageFact) => usageDigest([fact.provider, fact.sessionId, fact.nativeId]);
const bodyOf = ({ batchId: _id, ...frame }: UsageLinkUp) => frame;
const bytes = (value: unknown) => new TextEncoder().encode(usageCanonical(value)).byteLength;

export const makeUsageOutbox = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`PRAGMA journal_mode = WAL`;
  yield* sql`PRAGMA synchronous = FULL`;
  yield* sql.withTransaction(
    Effect.gen(function* () {
      const version = yield* sql<{ user_version: number }>`PRAGMA user_version`;
      if (version[0]!.user_version > 2)
        return yield* new UsageOutboxError({ code: "outbox-version-unsupported" });
      if (version[0]!.user_version < 2) {
        // Old scanner state has no native completed-turn identity and cannot be imported.
        for (const table of [
          "usage_meta",
          "usage_origins",
          "usage_facts",
          "usage_checkpoints",
          "usage_journal",
          "usage_prefix",
          "usage_snapshot",
        ])
          yield* sql.unsafe(`DROP TABLE IF EXISTS ${table}`);
        yield* sql`PRAGMA user_version = 2`;
      }
      yield* sql`CREATE TABLE IF NOT EXISTS usage_binding (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)`;
      yield* sql`CREATE TABLE IF NOT EXISTS usage_outbox (identity TEXT PRIMARY KEY, value TEXT NOT NULL)`;
      yield* sql`CREATE TABLE IF NOT EXISTS usage_recorded_since (provider TEXT PRIMARY KEY, at TEXT NOT NULL)`;
      yield* sql`CREATE TABLE IF NOT EXISTS usage_parked (identity TEXT PRIMARY KEY, value TEXT NOT NULL)`;
      // Turns of an organization the project left, unsent: they go out once it is back there.
      yield* sql`CREATE TABLE IF NOT EXISTS usage_set_aside (org_id TEXT NOT NULL, identity TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (org_id, identity))`;
      // To retry a refused turn by hand after fixing the cause, restore provider coverage first.
      // INSERT OR IGNORE INTO usage_recorded_since SELECT json_extract(value,'$.provider'), min(json_extract(value,'$.at'))
      //   FROM usage_refused GROUP BY 1;
      // INSERT OR IGNORE INTO usage_outbox SELECT identity, value FROM usage_refused; DELETE FROM usage_refused;
      yield* sql`CREATE TABLE IF NOT EXISTS usage_refused (identity TEXT PRIMARY KEY, value TEXT NOT NULL)`;
      // Older versions parked whole batches. A change of Mate id may have cleared their provider coverage.
      yield* sql`INSERT OR IGNORE INTO usage_recorded_since
        SELECT json_extract(value,'$.provider'), min(json_extract(value,'$.at')) FROM usage_parked GROUP BY 1`;
      yield* sql`INSERT OR IGNORE INTO usage_outbox SELECT identity, value FROM usage_parked`;
      yield* sql`DELETE FROM usage_parked`;
    }),
  );
  const binding = Effect.gen(function* () {
    const rows = yield* sql<{ value: string }>`SELECT value FROM usage_binding WHERE id=1`;
    return rows[0] ? decodeBinding(rows[0].value) : undefined;
  });
  // HQ mints a Mate's id when it creates the Mate's record, so a re-import hands the same Mate a
  // new one. The project is the Mate's fixed identity; pending turns are reported under whatever id
  // HQ currently holds, and coverage restarts from them. A project that moved to another
  // organization reports none of the turns it took before: each stays with the one it was taken in.
  const bind = Effect.fnUntraced(function* (next: UsageBinding) {
    const validated = yield* validateBinding(next);
    const registered = yield* binding;
    if (registered && registered.projectId !== validated.projectId)
      return yield* new UsageOutboxError({ code: "mate-binding-conflict" });
    const moved = registered !== undefined && registered.orgId !== validated.orgId;
    if (!moved && registered?.mateId === validated.mateId) return;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        if (moved) {
          for (const table of ["usage_outbox", "usage_refused"]) {
            yield* sql`INSERT OR REPLACE INTO usage_set_aside SELECT ${registered.orgId}, identity, value FROM ${sql(table)} ORDER BY rowid`;
            yield* sql`DELETE FROM ${sql(table)}`;
          }
          yield* sql`INSERT INTO usage_outbox SELECT identity, value FROM usage_set_aside WHERE org_id=${validated.orgId} ORDER BY rowid`;
          yield* sql`DELETE FROM usage_set_aside WHERE org_id=${validated.orgId}`;
        }
        yield* sql`INSERT OR REPLACE INTO usage_binding VALUES (1, ${usageCanonical(validated)})`;
        // The new id's origin has seen nothing before this point except what is still pending.
        if (registered) {
          yield* sql`DELETE FROM usage_recorded_since`;
          yield* sql`INSERT INTO usage_recorded_since SELECT json_extract(value,'$.provider'), min(json_extract(value,'$.at')) FROM usage_outbox GROUP BY 1`;
        }
      }),
    );
  });
  const record = Effect.fnUntraced(function* (input: CompletedUsage) {
    // Provider-given ids may hold a lone surrogate, which the contract refuses; repair them first so the
    // turn is recorded and its identity key and fact id derive from the ids HQ will read.
    const validated = yield* validateResponse({
      ...input,
      nativeThreadId: input.nativeThreadId.toWellFormed(),
      nativeTurnId: input.nativeTurnId.toWellFormed(),
      parentId: input.parentId === null ? null : input.parentId.toWellFormed(),
    });
    const response = { ...validated, models: canonicalModels(validated.models) };
    const identity = keyOf(response);
    const refused = yield* sql`SELECT 1 FROM usage_refused WHERE identity=${identity}`;
    if (refused.length) return;
    yield* sql`INSERT OR IGNORE INTO usage_outbox VALUES (${identity}, ${usageCanonical(response)})`;
    const rows = yield* sql<{
      value: string;
    }>`SELECT value FROM usage_outbox WHERE identity=${identity}`;
    if (
      usageCanonical(semantic(decodeResponse(rows[0]!.value))) !==
      usageCanonical(semantic(response))
    )
      return yield* new UsageOutboxError({ code: "native-turn-conflict" });
    yield* sql`INSERT OR IGNORE INTO usage_recorded_since VALUES (${response.provider},${response.at})`;
  });
  const batch = Effect.fnUntraced(function* (limit: number) {
    const registered = yield* binding;
    if (!registered) return undefined;
    const rows = yield* sql<{
      value: string;
    }>`SELECT value FROM usage_outbox ORDER BY rowid LIMIT ${limit}`;
    if (!rows.length) return undefined;
    const starts = yield* sql<{
      provider: string;
      at: string;
    }>`SELECT provider,at FROM usage_recorded_since`;
    const origins = new Map<string, UsageOrigin>();
    const facts: UsageFact[] = [];
    let frame: UsageLinkUp | undefined;
    for (const row of rows) {
      const response = decodeResponse(row.value);
      const originId = usageOriginId(registered, response.provider);
      const origin: UsageOrigin = {
        ...registered,
        originId,
        provider: response.provider,
        label: response.provider,
        coverage: {
          state: "partial",
          since: starts.find((start) => start.provider === response.provider)!.at,
          through: null,
          gaps: ["before-first-recorded-turn"],
        },
      };
      const fact: UsageFact = {
        originId,
        factId: usageFactId(response.nativeThreadId, response.nativeTurnId),
        nativeId: response.nativeTurnId,
        provider: response.provider,
        models: response.models,
        nativeCost: response.nativeCost,
        time: { kind: "instant", at: response.at, provenance: "server-completion" },
        evidence: "live-provider-turn",
        meterVersion: "native-turn-v1",
        sessionId: response.nativeThreadId,
        parentId: response.parentId,
      };
      yield* validateFact(fact);
      origins.set(originId, origin);
      const body = {
        type: "usage-facts" as const,
        protocol: AGENT_USAGE_CAPTURE_PROTOCOL,
        origins: [...origins.values()],
        facts: [...facts, fact],
      };
      const candidate = { ...body, batchId: usageDigest(body) };
      if (bytes(candidate) > AGENT_USAGE_BATCH_BYTES) {
        if (!frame) return yield* new UsageOutboxError({ code: "turn-too-large" });
        break;
      }
      facts.push(fact);
      frame = candidate;
    }
    return frame ? yield* validateBatch(frame) : undefined;
  });
  const acknowledge = Effect.fnUntraced(function* (
    frame: UsageLinkUp,
    accepted: Extract<UsageLinkDown, { type: "usage-ack" }>["accepted"],
  ) {
    if (usageDigest(bodyOf(frame)) !== frame.batchId) return;
    for (const key of accepted) {
      const fact = frame.facts.find(
        (row) => row.originId === key.originId && row.factId === key.factId,
      );
      if (!fact) return yield* new UsageOutboxError({ code: "ack-outside-batch" });
    }
    for (const key of accepted) {
      const fact = frame.facts.find(
        (row) => row.originId === key.originId && row.factId === key.factId,
      )!;
      yield* sql`DELETE FROM usage_outbox WHERE identity=${identityOf(fact)}`;
    }
  });
  const park = Effect.fnUntraced(function* (fact: UsageFact) {
    const identity = identityOf(fact);
    yield* sql`INSERT OR REPLACE INTO usage_refused SELECT identity, value FROM usage_outbox WHERE identity=${identity}`;
    yield* sql`DELETE FROM usage_outbox WHERE identity=${identity}`;
  });
  return {
    record: (input: CompletedUsage) => retryUsageStorage(sql.withTransaction(record(input))),
    bind: (next: UsageBinding) => retryUsageStorage(bind(next)),
    batch: (limit = AGENT_USAGE_BATCH_MAX) => retryUsageStorage(sql.withTransaction(batch(limit))),
    acknowledge: (
      frame: UsageLinkUp,
      accepted: Extract<UsageLinkDown, { type: "usage-ack" }>["accepted"],
    ) => retryUsageStorage(sql.withTransaction(acknowledge(frame, accepted))),
    park: (fact: UsageFact) => retryUsageStorage(sql.withTransaction(park(fact))),
  };
});
