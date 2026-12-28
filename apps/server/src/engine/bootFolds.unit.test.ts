import { expect, it } from "@effect/vitest";
import { ConversationId, ProviderInstanceId, runId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { crewDomain } from "../zerops/crew/engine/CrewOwner.ts";
import { ownerDomainsLayer } from "../zerops/work/WorkOwner.ts";
import { bootFolds, SLOW_READS_LISTED, type FoldRead } from "./bootFolds.ts";
import { bootEngine } from "./EngineBoot.ts";
import { RestartEvidence } from "./ports.ts";
import { ana, makeEngineWorld, mate } from "./testing/pump/engineWorld.ts";
import { newBoot } from "./testing/world.ts";

const read = (name: string, from: number, head: number, ms: number): FoldRead => ({
  fold: { owner: ConversationId.make(name), from, head },
  ms,
});

// witness: apps/server/src/engine/bootFolds.ts | .filter((read) => read.ms > SLOW_READ_MS) → .filter((read) => read.ms >= 0)
it("BOOT-FOLDS: The boot line counts every owner read and the events they folded, and names only reads over 50 ms, slowest first, with the seq each started from and its head; breaks: a slow boot does not say which owner's fold took its time", () => {
  const reads = [
    read("quick", 0, 150, 3),
    read("slow", 9_000, 10_050, 80),
    read("slowest", 0, 200_000, 1_400),
    read("edge", 100, 230, 50),
  ];
  expect(bootFolds(reads)).toEqual({
    owners: 4,
    events: 150 + 1_050 + 200_000 + 130,
    ms: 1_533,
    slow: [
      { owner: "slowest", from: 0, head: 200_000, ms: 1_400 },
      { owner: "slow", from: 9_000, head: 10_050, ms: 80 },
    ],
  });
  const many = Array.from({ length: SLOW_READS_LISTED + 3 }, (_, n) =>
    read(`o${n}`, 0, 100, 60 + n),
  );
  expect(bootFolds(many).slow.map((slow) => slow.ms)).toEqual(
    many
      .map((r) => r.ms)
      .toReversed()
      .slice(0, SLOW_READS_LISTED),
  );
});

// witness: apps/server/src/engine/store/Events.ts | processPrefixes.map((prefix) → processPrefixes.slice(1).map((prefix)
it.effect(
  "BOOT-RECEIPTS: Boot clears recovery and active owners' process receipts while keeping the person's command safe to retry",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const sql = yield* world.within(SqlClient.SqlClient);
      yield* sql`INSERT INTO engine_receipt (conversation_id, command_id, status, at) VALUES
        ('mate', 'signals:s1:1', 'accepted', 1),
        ('mate', 'recover:old:mate', 'accepted', 1),
        ('work/mate-messages', 'work-step:1', 'accepted', 1),
        ('crew/a', 'observe:mate:1', 'accepted', 1),
        ('mate', 'send:1', 'accepted', 1)`;
      const remaining = sql<{ command_id: string }>`
        SELECT command_id FROM engine_receipt ORDER BY command_id
      `.pipe(Effect.map((rows) => rows.map((row) => row.command_id)));
      yield* world.within(bootEngine(newBoot()));
      expect(yield* remaining).toEqual(["observe:mate:1", "send:1", "work-step:1"]);
      yield* world.within(
        bootEngine(newBoot()).pipe(Effect.provide(ownerDomainsLayer([crewDomain]))),
      );
      expect(yield* remaining).toEqual(["send:1"]);
    }),
);

// witness: apps/server/src/engine/store/ItemContents.ts | SELECT i.run_id, d.body AS detail FROM engine_item i → SELECT i.run_id, i.body_json AS detail FROM engine_item i
it.effect(
  "BOOT-CUT: Boot explains a cut from the last activity and continues from the full answer's tail or the preview if the note is unreadable",
  () =>
    Effect.gen(function* () {
      for (const readable of [true, false]) {
        const world = yield* makeEngineWorld({ driver: "codex" });
        yield* world.boot;
        yield* (yield* world.engine).assignAgent(mate, {
          instanceId: ProviderInstanceId.make("codex"),
          driver: "codex",
          model: "test-model",
          profile: { kind: "mate" },
        });
        yield* world.tell({ _tag: "Send", text: "Explain." });
        yield* world.advance(100);
        const lastActivityAt = yield* Clock.currentTimeMillis;
        const answer = "a".repeat(16_384) + " the final words";
        yield* world.agent((provider, thread) => provider.say(thread, answer));
        const sql = yield* world.within(SqlClient.SqlClient);
        if (!readable) yield* sql`UPDATE engine_item SET by_json = '{' WHERE kind = 'note'`;
        yield* world.advance(200);
        const evidence = yield* world.within(RestartEvidence);
        const windows: Array<{ lastActivityAt: number; bootAt: number }> = [];
        const boot = bootEngine(newBoot()).pipe(
          Effect.provideService(RestartEvidence, {
            ...evidence,
            explain: (facts, window) => {
              windows.push(window);
              return evidence.explain(facts, window);
            },
          }),
        );
        const { report } = yield* world.within(boot);
        expect(windows).toEqual([{ lastActivityAt, bootAt: lastActivityAt + 200 }]);
        expect(report.recovered).toBe(1);
        expect((yield* world.run(runId(mate, 1)))?.end).toMatchObject({
          kind: "cut-by-restart",
          restart: { cause: "restarted" },
        });
        const [wake] = yield* sql<{ text: string }>`
          SELECT json_extract(payload_json, '$.text') AS text FROM engine_wake
          WHERE kind = 'restart-continuation'
        `;
        expect(wake?.text).toContain(readable ? "…the final words" : "…" + "a".repeat(200));
      }
    }),
);

// witness: apps/server/src/engine/store/Wakes.ts | WHERE kind = ${kind} AND wake_id = → WHERE kind = ${kind} AND state = 'armed' AND wake_id =
it.effect(
  "BOOT-HISTORY: A cancelled wake leaves the armed list but still holds its key against duplicate delivery",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      const { wakeId } = yield* engine.wake({
        conversationId: mate,
        principal: ana,
        kind: "self",
        key: "app/12",
        text: "Check the change.",
        dueAt: 500,
      });
      expect(yield* engine.wakesOf("self")).toEqual([
        { conversationId: mate, principal: ana, key: "app/12" },
      ]);
      yield* world.tell({ _tag: "CancelWake", wakeId });
      expect(yield* engine.wakesOf("self")).toEqual([]);
      expect(yield* engine.wakeHeld("self", "app/12")).toBe(true);
      expect(yield* engine.wakeHeld("self", "app/1")).toBe(false);
      expect(yield* engine.wakeHeld("check", "app/12")).toBe(false);
    }),
);
