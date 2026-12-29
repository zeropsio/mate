import { expect, it } from "@effect/vitest";
import { ConversationId, type LeaseReleaseTarget } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { Conversations } from "../Conversations.ts";
import { initialState } from "../domain/state.ts";
import type { EffectRow } from "../outbox/EffectOutbox.ts";
import { LeaseRelease } from "../ports.ts";
import { makeLeaseRelease } from "./leaseRelease.ts";

const conversationId = ConversationId.make("mate");
const holding: LeaseReleaseTarget = {
  alias: "webpool-3",
  acquiredAt: "2026-12-02T09:00:00Z",
  branch: "feat-x",
};

// witness: apps/server/src/engine/effects/leaseRelease.ts | if (answer.outcome === "unanswered") → if (false)
it.effect(
  "PSE-UNANSWERED: An unanswered release is tried again over minutes, and a conversation brought back meanwhile is withdrawn without asking zcp; breaks: a copy whose release zcp was too slow to answer stays leased for good, or a chat brought back loses its copy",
  () =>
    Effect.gen(function* () {
      let archived = true;
      let asked = 0;
      const handler = yield* makeLeaseRelease.pipe(
        Effect.provideService(Conversations, {
          state: () => Effect.sync(() => ({ ...initialState(conversationId), archived })),
        } as unknown as Conversations["Service"]),
        Effect.provideService(LeaseRelease, {
          release: () =>
            Effect.sync(() => {
              asked += 1;
              return { outcome: "unanswered", reason: "zcp did not answer" } as const;
            }),
        }),
      );
      const attempt = handler.run({ conversationId, payload: holding } as unknown as EffectRow);
      expect(yield* attempt).toEqual({
        _tag: "Retry",
        reason: "zcp did not answer",
        patient: true,
      });
      archived = false;
      expect(yield* attempt).toEqual({
        _tag: "Done",
        outcome: { kind: "ok", value: { outcome: "withdrawn" } },
      });
      expect(asked).toBe(1);
    }),
);
