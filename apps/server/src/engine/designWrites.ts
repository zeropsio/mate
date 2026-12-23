/**
 * The engine's watch on what the Mate's own agent drew: each design file the designs' service
 * offers (`AgentDesignWrites`) goes to every conversation with a run that worked when the file was
 * last written (`AgentDrew`), and the conversation puts it on those runs (`agentDrew`).
 *
 * @module engine/designWrites
 */
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import { CommandId, ConversationId } from "@t3tools/contracts";

import { Conversations } from "./Conversations.ts";
import type { AgentDesignWrites } from "./ports.ts";

const ENGINE = { kind: "engine" } as const;

export const watchAgentDesignWrites = (writes: AgentDesignWrites["Service"]) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const sql = yield* SqlClient.SqlClient;
    yield* writes.changes.pipe(
      Stream.runForEach((change) =>
        Effect.gen(function* () {
          const working = yield* sql<{ readonly conversation_id: string }>`
            SELECT DISTINCT conversation_id FROM engine_run
            WHERE started_at IS NOT NULL AND started_at <= ${change.at}
              AND (ended_at IS NULL OR ended_at >= ${change.at})
          `;
          for (const row of working) {
            const conversation = ConversationId.make(row.conversation_id);
            yield* conversations
              .tell({
                // The same offer again (a restart) is the same command, told once.
                commandId: CommandId.make(
                  `drew:${conversation}:${change.design}/${change.file}@${String(change.at)}`,
                ),
                conversationId: conversation,
                principal: ENGINE,
                command: { _tag: "AgentDrew", ...change },
              })
              .pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("Mate engine: a drawn design file could not be told", cause),
                ),
              );
          }
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Mate engine: the runs at work could not be read", cause),
          ),
        ),
      ),
    );
  });
