import type { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as SqlClient from "effect/sql/SqlClient";
import type { ConversationsShape } from "../Conversations.ts";
import type { ConversationState } from "../domain/state.ts";
import { foldAtHead } from "../store/EngineStore.ts";

const headOf = (sql: SqlClient.SqlClient, id: ConversationId) =>
  sql<{
    head_seq: number;
    updated_at: number;
  }>`SELECT head_seq, updated_at FROM engine_conversation WHERE conversation_id = ${id}`.pipe(
    Effect.map((rows) => rows[0]),
  );

/** A commit can reach SQL before its actor publishes the new fold. After two misses the reader fixes its own snapshot. */
export const atHead = <A, E>(
  sql: SqlClient.SqlClient,
  conversations: ConversationsShape,
  id: ConversationId,
  read: (
    client: SqlClient.SqlClient,
    state: ConversationState,
    head: Effect.Success<ReturnType<typeof headOf>>,
    snapshot: boolean,
  ) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const inside = Option.isSome(yield* Effect.serviceOption(sql.transactionService));
    let held: ConversationState | undefined;
    if (!inside) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const head = yield* headOf(sql, id);
        held = yield* conversations.state(id);
        if (held.headSeq !== (head?.head_seq ?? 0)) continue;
        const result = yield* read(sql, held, head, false);
        if ((yield* headOf(sql, id))?.head_seq === head?.head_seq) return result;
      }
    }
    const reader = inside ? sql : yield* conversations.reader;
    const snapshot = Effect.gen(function* () {
      const head = yield* headOf(reader, id);
      const state = yield* foldAtHead(reader, id, head?.head_seq ?? 0, held);
      return yield* read(reader, state, head, true);
    });
    return yield* inside ? snapshot : reader.withTransaction(snapshot);
  });
