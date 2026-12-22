/**
 * The open asks where to start that an older zcp left without a branch, closed once by the release
 * that lists them (migration 22) where their conversation went on without the answer. Each is taken
 * off the list only once its conversation took the command, so a boot cut short works the rest at
 * the next one. Once every Mate runs this release, the module, its command and its table can go.
 *
 * @module engine/unnamedStarts
 */
import { ConversationId, RequestId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { Conversations } from "./Conversations.ts";
import { startClosedCommandId } from "./domain/ids.ts";

const ENGINE = { kind: "engine" } as const;

export const closeUnnamedStarts = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const conversations = yield* Conversations;
  const listed = yield* sql<{ readonly request_id: string; readonly conversation_id: string }>`
    SELECT request_id, conversation_id FROM engine_unnamed_start
  `;
  for (const row of listed) {
    const requestId = RequestId.make(row.request_id);
    yield* conversations
      .tell({
        commandId: startClosedCommandId(requestId),
        conversationId: ConversationId.make(row.conversation_id),
        principal: ENGINE,
        command: { _tag: "CloseUnnamedStart", requestId },
      })
      .pipe(
        Effect.flatMap((result) =>
          result._tag === "Accepted"
            ? sql`DELETE FROM engine_unnamed_start WHERE request_id = ${row.request_id}`.pipe(
                Effect.asVoid,
              )
            : Effect.logWarning("engine boot: an old start ask's close was refused", {
                conversation: row.conversation_id,
                rejection: result.rejection,
              }),
        ),
        // One that cannot be closed never stops the boot: it stays listed for the next one.
        Effect.catchCause((cause) =>
          Effect.logWarning("engine boot: an old start ask could not be closed yet", {
            conversation: row.conversation_id,
            cause,
          }),
        ),
      );
  }
}).pipe(
  Effect.catchCause((cause) =>
    Effect.logWarning("engine boot: the old start asks could not be read", { cause }),
  ),
);
