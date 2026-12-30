/**
 * The engine's conversation list, held once for the whole engine: the wire's rows feed and every
 * in-process reader (tasks, messages, crew, the HQ link) read the same held views instead of
 * reading every conversation again per call.
 *
 * A wait on another Mate runs out with no commit: one timer, set to the nearest such moment, rings
 * its conversation as a commit does, so every reader hears it.
 *
 * @module engine/read/heldConversations
 */
import { type ConversationId, MATE_ANSWER_WAIT_MS } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as SqlClient from "effect/sql/SqlClient";

import { Conversations } from "../Conversations.ts";
import { EngineSignals } from "../EngineSignals.ts";
import { conversationIds, readConversationView } from "./conversationView.ts";
import { makeHeldViews } from "./heldViews.ts";

export const makeHeldConversations = Effect.gen(function* () {
  const conversations = yield* Conversations;
  const sql = yield* SqlClient.SqlClient;
  const signals = yield* EngineSignals;
  /** When the nearest wait of each conversation read runs out. */
  const due = new Map<ConversationId, number>();
  const moved = yield* Queue.sliding<void>(1);
  yield* Effect.forkScoped(
    Effect.forever(
      Effect.gen(function* () {
        const at = Math.min(...due.values());
        const change = Queue.take(moved);
        if (at === Number.POSITIVE_INFINITY) return yield* change;
        const left = at - (yield* Clock.currentTimeMillis);
        if (left > 0) return yield* Effect.raceFirst(change, Effect.sleep(left));
        for (const [id, when] of due) {
          if (when > at) continue;
          due.delete(id);
          yield* PubSub.publish(signals.commits, id);
        }
      }),
    ),
  );
  return yield* makeHeldViews({
    ids: conversationIds.pipe(Effect.provideService(SqlClient.SqlClient, sql)),
    view: Effect.fnUntraced(function* (conversation: ConversationId) {
      const view = yield* readConversationView(conversation).pipe(
        Effect.provideService(Conversations, conversations),
        Effect.provideService(SqlClient.SqlClient, sql),
      );
      const waits = view?.awaits ?? [];
      if (waits.length > 0)
        due.set(conversation, Math.min(...waits.map((wait) => wait.at + MATE_ANSWER_WAIT_MS)));
      if (waits.length > 0 || due.delete(conversation)) yield* Queue.offer(moved, undefined);
      return view;
    }),
    commits: signals.commits,
  });
});

export type HeldConversations = Effect.Success<typeof makeHeldConversations>;
