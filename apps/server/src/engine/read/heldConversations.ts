/**
 * The engine's conversation list, held once for the whole engine: the wire's rows feed and every
 * in-process reader (tasks, messages, crew, the HQ link) read the same held views instead of
 * reading every conversation again per call.
 *
 * @module engine/read/heldConversations
 */
import * as Effect from "effect/Effect";

import { Conversations } from "../Conversations.ts";
import { EngineSignals } from "../EngineSignals.ts";
import { engineRows } from "../store/rows.ts";
import { conversationIds, readConversationView } from "./conversationView.ts";
import { makeHeldViews } from "./heldViews.ts";

export const makeHeldConversations = Effect.gen(function* () {
  const conversations = yield* Conversations;
  const stores = yield* engineRows;
  const signals = yield* EngineSignals;
  return yield* makeHeldViews({
    ids: conversationIds.pipe(Effect.provide(stores)),
    view: (conversation) =>
      readConversationView(conversation).pipe(
        Effect.provideService(Conversations, conversations),
        Effect.provide(stores),
      ),
    commits: signals.commits,
  });
});

export type HeldConversations = Effect.Success<typeof makeHeldConversations>;
