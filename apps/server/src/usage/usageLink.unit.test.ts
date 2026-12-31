import { expect, it } from "@effect/vitest";
import type { ProviderRuntimeEvent } from "@t3tools/contracts";
import type { MateLinkUp } from "@t3tools/shared/mateLink";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { ServerConfig } from "../config.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { ZeropsProjectFeed } from "../zerops/ZeropsProjectFeed.ts";
import { makeUsageLink } from "./UsageLink.ts";

// witness: apps/server/src/usage/UsageLink.ts | usage.orgId ?? → undefined ??
it.effect(
  "USE-HQORG: A turn is reported for the organization HQ's welcome names, though the Mate's own Zerops read still names the last one; breaks: a moved project's usage counts in the organization it left, or is never sent",
  () =>
    Effect.gen(function* () {
      const events = yield* Queue.unbounded<ProviderRuntimeEvent>();
      const link = yield* makeUsageLink.pipe(
        Effect.provideService(ProviderRuntimeEventBus, {
          events: Stream.fromQueue(events),
        } as ProviderRuntimeEventBus["Service"]),
        Effect.provideService(ServerConfig, {
          zerops: { projectId: "project-1" },
        } as ServerConfig["Service"]),
        Effect.provideService(ZeropsProjectFeed, {
          ownProject: Effect.succeed(Option.some({ clientId: "org-1" })),
        } as unknown as ZeropsProjectFeed["Service"]),
      );
      const sent: Array<MateLinkUp> = [];
      const lane = yield* link.open((frame) => Effect.sync(() => void sent.push(frame)));
      yield* Effect.forkScoped(lane.run);
      yield* lane.sender({ capture: 2, report: 2, mateId: "mate-1", orgId: "org-2" });
      yield* TestClock.adjust(Duration.zero);
      yield* Queue.offer(events, {
        type: "turn.usage.completed",
        provider: "claudeAgent",
        createdAt: "2026-12-31T12:00:00.000Z",
        payload: {
          nativeThreadId: "thread-1",
          nativeTurnId: "turn-1",
          models: [],
          nativeCost: null,
          parentId: null,
        },
      } as unknown as ProviderRuntimeEvent);
      yield* TestClock.adjust(Duration.zero);
      expect(sent).toMatchObject([{ type: "usage-facts", origins: [{ orgId: "org-2" }] }]);
    }).pipe(Effect.scoped, Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
