import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import {
  CommandResult,
  type EngineContinueInput,
  type EngineReceiptInput,
  type Principal,
} from "@t3tools/contracts";
import { usageDigest as digest } from "@t3tools/shared/agentUsage";
import { messageKey } from "@t3tools/shared/engineItems";
import type { Command } from "../domain/command.ts";

type Address = Pick<EngineReceiptInput, "conversationId" | "commandId">;

export const messageRequestKey = (principal: Principal, key: string) =>
  digest([principal, "message", key]);

export const agentRequestKey = (
  principal: Principal,
  act: "ChooseAgent" | "Continue",
  pick: EngineContinueInput["on"],
) => digest([principal, act, pick?.instanceId, pick?.model, pick?.options]);

export const commandKey = (principal: Principal, command: Command) => {
  // For internal deliveries the command id names the source. Claimed copies can change on replay.
  if (principal.kind !== "person") return digest([principal, command._tag]);
  switch (command._tag) {
    case "Send":
      return messageRequestKey(
        principal,
        messageKey({
          text: command.text,
          ...(command.attachments ? { attachments: command.attachments } : {}),
          ...(command.from?.kind === "aimed" && command.from.about?.kind === "change"
            ? { about: command.from.about }
            : {}),
        }),
      );
    case "Steer":
      return messageRequestKey(principal, messageKey(command));
    case "Answer":
      return digest([principal, command._tag, command.requestId, command.answer]);
    case "ChooseAgent":
      return agentRequestKey(principal, command._tag, command);
    case "Continue":
      return agentRequestKey(principal, command._tag, command.on);
    default:
      return digest([principal, command]);
  }
};

const neverArrived: CommandResult = {
  _tag: "Rejected",
  rejection: { reason: "never-arrived", detail: "It never arrived. Send it again." },
};
const closedJson = Schema.encodeSync(Schema.fromJsonString(CommandResult))(neverArrived);
const decodeResult = Schema.decodeUnknownEffect(Schema.fromJsonString(CommandResult));

export const receiptsOf = (sql: SqlClient.SqlClient) => {
  const read = Effect.fnUntraced(function* (
    { conversationId, commandId }: Address,
    requestKey?: string,
  ) {
    const [stored] = yield* sql<{ result_json: string | null; request_key: string | null }>`
      SELECT result_json, request_key FROM engine_receipt
      WHERE conversation_id = ${conversationId} AND command_id = ${commandId}
    `;
    if (stored?.result_json == null) return null;
    const result = yield* decodeResult(stored.result_json);
    if (result._tag === "Rejected" && result.rejection.reason === "never-arrived") return result;
    if (
      requestKey !== undefined &&
      stored.request_key !== null &&
      stored.request_key !== requestKey
    ) {
      yield* Effect.logWarning("engine: command id reused with other words");
      return {
        _tag: "Rejected",
        rejection: {
          reason: "other-words",
          detail: "Not sent: this message changed on its way. Send it again.",
        },
      } satisfies CommandResult;
    }
    return result;
  });
  const settle = Effect.fnUntraced(function* (address: Address, requestKey?: string) {
    const now = yield* Clock.currentTimeMillis;
    yield* sql`
      INSERT INTO engine_receipt (conversation_id, command_id, status, result_json, at, request_key)
      VALUES (${address.conversationId}, ${address.commandId}, 'rejected', ${closedJson}, ${now}, ${requestKey ?? null})
      ON CONFLICT DO NOTHING
    `;
    return (yield* read(address, requestKey))!;
  });
  return { read, settle };
};
