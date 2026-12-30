import { expect, it } from "@effect/vitest";
import type { UsageLinkUp } from "@t3tools/shared/agentUsage";
import * as Effect from "effect/Effect";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { makeUsageOutbox } from "./UsageOutbox.ts";

const turn = (nativeTurnId: string, at: string) => ({
  provider: "claude" as const,
  at,
  nativeThreadId: "thread-1",
  nativeTurnId,
  models: [
    {
      model: "claude-opus-5-6",
      components: {
        uncachedInput: "10",
        cachedInput: null,
        cacheCreation: null,
        output: "5",
        reasoning: null,
        inclusiveTotal: null,
      },
      nativeCost: null,
    },
  ],
  nativeCost: null,
  parentId: null,
});

const turnsOf = (frame: UsageLinkUp | undefined) => frame?.facts.map((fact) => fact.nativeId);

// witness: apps/server/src/usage/UsageOutbox.ts | WHERE org_id=${validated.orgId} ORDER BY rowid → WHERE false
it.effect(
  "USE-MOVED: The turns a project took in one organization are not in another's first batch and go out once, refused ones too, when it is back; a bind to another project is refused; breaks: usage of the old organization counts in the new one, or is lost or counted twice when the project returns",
  () =>
    Effect.gen(function* () {
      const outbox = yield* makeUsageOutbox;
      const binding = { projectId: "project-1", mateId: "mate-1" };
      yield* outbox.bind({ ...binding, orgId: "org-1" });
      yield* outbox.record(turn("refused", "2026-12-31T10:00:00.000Z"));
      yield* outbox.park((yield* outbox.batch())!.facts[0]!);
      yield* outbox.record(turn("unsent", "2026-12-31T11:00:00.000Z"));

      yield* outbox.bind({ ...binding, mateId: "mate-2", orgId: "org-2" });
      expect(yield* outbox.batch()).toBeUndefined();
      yield* outbox.record(turn("new", "2026-12-31T12:00:00.000Z"));
      const there = yield* outbox.batch();
      expect(turnsOf(there)).toEqual(["new"]);
      expect(there?.origins).toMatchObject([
        { orgId: "org-2", mateId: "mate-2", coverage: { since: "2026-12-31T12:00:00.000Z" } },
      ]);

      yield* outbox.bind({ ...binding, mateId: "mate-3", orgId: "org-1" });
      const back = yield* outbox.batch();
      expect(turnsOf(back)?.toSorted()).toEqual(["refused", "unsent"]);
      expect(back?.origins).toMatchObject([
        { orgId: "org-1", mateId: "mate-3", coverage: { since: "2026-12-31T10:00:00.000Z" } },
      ]);
      yield* outbox.acknowledge(back!, back!.facts);
      expect(yield* outbox.batch()).toBeUndefined();

      const other = yield* Effect.flip(
        outbox.bind({ projectId: "project-2", mateId: "mate-3", orgId: "org-1" }),
      );
      expect(other).toMatchObject({ code: "mate-binding-conflict" });
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
