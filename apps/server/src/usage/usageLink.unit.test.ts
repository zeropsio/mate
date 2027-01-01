import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  AGENT_USAGE_CAPTURE_PROTOCOL,
  AGENT_USAGE_REPORT_PROTOCOL,
  EventId,
  PROVIDER_RUNTIME_SPI_VERSION,
  ProviderDriverKind,
  type SpiEvent,
  ThreadId,
} from "@t3tools/contracts";
import type { UsageLinkDown, UsageLinkUp } from "@t3tools/shared/agentUsage";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { layerTest, ServerConfig } from "../config.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { resolveZeropsEnvironment } from "../zerops/ZeropsEnvironment.ts";
import { ZeropsProjectFeed } from "../zerops/ZeropsProjectFeed.ts";
import { makeUsageLink } from "./UsageLink.ts";

const config = layerTest("/", { prefix: "usage-" }).pipe(Layer.provide(NodeServices.layer));
const memory = Layer.merge(config, NodeSqliteClient.layer({ filename: ":memory:" }));
const at = "2026-12-01T10:00:00.000Z";
const turn = (nativeTurnId: string): SpiEvent => ({
  type: "turn.usage.completed",
  eventId: EventId.make(nativeTurnId),
  provider: ProviderDriverKind.make("codex"),
  threadId: ThreadId.make("thread"),
  createdAt: at,
  payload: {
    nativeThreadId: "thread",
    nativeTurnId,
    models: [],
    nativeCost: { amount: "5", scale: 2, currency: "USD", basis: "turn" },
    parentId: null,
  },
});

const start = Effect.gen(function* () {
  const events = yield* Queue.unbounded<SpiEvent>();
  const link = yield* makeUsageLink.pipe(
    Effect.provideService(ServerConfig, {
      ...(yield* ServerConfig),
      zerops: resolveZeropsEnvironment({ projectId: "p", apiHost: undefined }),
    }),
    Effect.provideService(ProviderRuntimeEventBus, {
      version: PROVIDER_RUNTIME_SPI_VERSION,
      events: Stream.fromQueue(events),
      enrichmentFailures: Stream.empty,
    }),
    Effect.provideService(ZeropsProjectFeed, {
      ownProject: Effect.succeed(Option.some({ clientId: "o" })),
      takesKey: Effect.succeed(true),
      processes: Effect.succeed(Stream.empty),
    }),
  );
  const record = (...ids: string[]) =>
    Queue.offerAll(events, ids.map(turn)).pipe(Effect.andThen(TestClock.adjust(0)));
  const open = Effect.fnUntraced(function* (mateId: string, orgId?: string) {
    const sent: UsageLinkUp[] = [];
    const lane = yield* link.open((frame) =>
      Effect.sync(() => {
        if (frame.type === "usage-facts") sent.push(frame);
      }),
    );
    yield* Effect.forkScoped(lane.run);
    yield* lane.sender({
      mateId,
      ...(orgId === undefined ? {} : { orgId }),
      capture: AGENT_USAGE_CAPTURE_PROTOCOL,
      report: AGENT_USAGE_REPORT_PROTOCOL,
    });
    const take = Effect.fnUntraced(function* (...ids: string[]) {
      yield* TestClock.adjust(0);
      const frame = sent.shift();
      expect(frame?.facts.map((fact) => fact.nativeId)).toEqual(ids);
      return frame!;
    });
    return { lane, take, sent };
  });
  return { record, open };
});

const refuse = ({ batchId }: UsageLinkUp): UsageLinkDown => ({
  type: "usage-error",
  batchId,
  disposition: "refused",
  code: "fact_identity_conflict",
});
const accept = ({ batchId, facts }: UsageLinkUp): UsageLinkDown => ({
  type: "usage-ack",
  batchId,
  accepted: facts.map(({ originId, factId }) => ({ originId, factId })),
});

const waiting = Effect.gen(function* () {
  yield* TestClock.adjust(0);
  const sql = yield* SqlClient.SqlClient;
  const pending = yield* sql<{ id: string }>`
    SELECT json_extract(value,'$.nativeTurnId') AS id FROM usage_outbox ORDER BY rowid
  `;
  const refused = yield* sql<{ id: string }>`
    SELECT json_extract(value,'$.nativeTurnId') AS id FROM usage_refused ORDER BY rowid
  `;
  return { pending: pending.map((row) => row.id), refused: refused.map((row) => row.id) };
});

// witness: apps/server/src/usage/UsageLink.ts | if (alone > 0) alone--; →
it.effect(
  "UL-ISOLATE: A batch HQ refuses for one turn parks that turn and delivers the others",
  () =>
    Effect.gen(function* () {
      const { record, open } = yield* start;
      const ids = ["1", "2", "3", "4", "5"];
      yield* record(...ids);
      const { lane, take } = yield* open("m1");
      const batch = yield* take(...ids);
      yield* record("6", "7");
      yield* lane.receive(refuse(batch));
      for (const id of ids) {
        const single = yield* take(id);
        yield* lane.receive(id === "3" ? refuse(single) : accept(single));
      }
      yield* take("6", "7");
      expect(yield* waiting).toEqual({ pending: ["6", "7"], refused: ["3"] });
    }).pipe(Effect.provide(memory)),
);

const oldBatch = Effect.fnUntraced(function* (...ids: string[]) {
  const { record, open } = yield* start;
  yield* record(...ids);
  const { take } = yield* open("m1");
  yield* take(...ids);
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO usage_parked SELECT identity, value FROM usage_outbox`;
  yield* sql`DELETE FROM usage_outbox`;
  return open;
});

// witness: apps/server/src/usage/UsageOutbox.ts | yield* sql`DELETE FROM usage_parked`; →
it.effect("UL-RESTART: An old parked batch goes again once", () =>
  Effect.gen(function* () {
    const ids = ["1", "2", "3", "4", "5"];
    yield* Effect.scoped(oldBatch(...ids));
    yield* Effect.scoped(
      Effect.gen(function* () {
        const { open } = yield* start;
        const { lane, take, sent } = yield* open("m1");
        yield* lane.receive(refuse(yield* take(...ids)));
        for (const id of ids) {
          const single = yield* take(id);
          yield* lane.receive(id === "3" ? refuse(single) : accept(single));
        }
        expect(yield* waiting).toEqual({ pending: [], refused: ["3"] });
        expect(sent).toEqual([]);
      }),
    );
    const { record, open } = yield* start;
    const { sent, take } = yield* open("m1");
    expect(yield* waiting).toEqual({ pending: [], refused: ["3"] });
    expect(sent).toEqual([]);
    yield* record("3", "6");
    yield* take("6");
  }).pipe(Effect.provide(memory)),
);

// witness: apps/server/src/usage/UsageOutbox.ts | FROM usage_parked GROUP BY 1 → FROM usage_outbox GROUP BY 1
it.effect(
  "UL-REBIND: An old parked batch under a former id of the Mate goes under the new one",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const open = yield* oldBatch("1", "2", "3");
          yield* open("m2");
          yield* TestClock.adjust(0);
          const sql = yield* SqlClient.SqlClient;
          expect(yield* sql`SELECT provider FROM usage_recorded_since`).toEqual([]);
        }),
      );
      const { open } = yield* start;
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { lane, take } = yield* open("m2");
          const frame = yield* take("1", "2", "3");
          expect(frame.origins).toMatchObject([{ mateId: "m2", coverage: { since: at } }]);
          yield* lane.receive(refuse(frame));
          yield* lane.receive(accept(yield* take("1")));
          yield* take("2");
        }),
      );
      const { lane, take } = yield* open("m2");
      yield* lane.receive(refuse(yield* take("2", "3")));
      yield* lane.receive(refuse(yield* take("2")));
      yield* lane.receive(accept(yield* take("3")));
      expect(yield* waiting).toEqual({ pending: [], refused: ["2"] });
    }).pipe(Effect.provide(memory)),
);

// witness: apps/server/src/usage/UsageLink.ts | receipt.disposition === "refused" && !undecodable → receipt.disposition === "refused"
it.effect(
  "UL-RECEIPTS: A transient error resends the same batch on ping and an unknown batch closes the lane without parking anything",
  () =>
    Effect.gen(function* () {
      const { record, open } = yield* start;
      yield* record("1", "2");
      const { lane, take, sent } = yield* open("m1");
      const batch = yield* take("1", "2");
      yield* record("3");
      yield* lane.receive({
        type: "usage-error",
        batchId: batch.batchId,
        disposition: "transient",
        code: "usage_ingest_unavailable",
      });
      yield* lane.ping;
      expect(yield* take("1", "2")).toEqual(batch);
      yield* lane.receive(refuse(batch));
      yield* lane.receive(accept(yield* take("1")));
      yield* take("2");
      yield* lane.receive({
        type: "usage-error",
        batchId: "unknown",
        disposition: "refused",
        code: "usage_frame_invalid",
      });
      yield* lane.ping;
      expect(yield* waiting).toEqual({ pending: ["2", "3"], refused: [] });
      expect(sent).toEqual([]);
      const next = yield* open("m1");
      yield* next.take("2", "3");
    }).pipe(Effect.provide(memory)),
);

// witness: apps/server/src/usage/UsageLink.ts | !undecodable && !senderRefused → !undecodable
it.effect("UL-SENDER: A refusal of the Mate itself keeps every turn for its next link", () =>
  Effect.forEach(["credential_revoked", "mate_retired"] as const, (code) =>
    Effect.gen(function* () {
      const { record, open } = yield* start;
      yield* record("1", "2");
      const { lane, take, sent } = yield* open("m1");
      const { batchId } = yield* take("1", "2");
      yield* lane.receive({ type: "usage-error", batchId, disposition: "refused", code });
      yield* lane.ping;
      expect(yield* waiting).toEqual({ pending: ["1", "2"], refused: [] });
      expect(sent).toEqual([]);
      const next = yield* open("m1");
      yield* next.take("1", "2");
    }).pipe(Effect.provide(memory)),
  ),
);

// witness: apps/server/src/usage/UsageLink.ts | usage.orgId ?? → undefined ??
it.effect(
  "UL-HQORG: A turn is reported for the organization HQ's welcome names, though the Mate's own Zerops read still names the last one; breaks: a moved project's usage counts in the organization it left, or is never sent",
  () =>
    Effect.gen(function* () {
      const { record, open } = yield* start;
      const { take } = yield* open("m1", "org-2");
      yield* record("1");
      expect((yield* take("1")).origins).toMatchObject([{ orgId: "org-2" }]);
    }).pipe(Effect.provide(memory)),
);
