import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import {
  CommandResult,
  type CrewCommand,
  type EngineContinueInput,
  type EngineReceiptInput,
} from "@t3tools/contracts";
import { usageDigest as digest } from "@t3tools/shared/agentUsage";
import { messageKey } from "@t3tools/shared/engineItems";
import type { Command } from "../domain/command.ts";

type Address = Pick<EngineReceiptInput, "conversationId" | "commandId">;

/** What a person asks under an id: a command, a direct press of a crew, or a message by its key. */
type Asked =
  | Command
  | CrewCommand
  | { readonly _tag: "Message"; readonly key: string }
  | ({ readonly _tag: "ChooseAgent" } & AgentAsked)
  | { readonly _tag: "Continue"; readonly on?: AgentAsked | undefined };
type AgentAsked = NonNullable<EngineContinueInput["on"]>;

/** What a repeat of it keeps; `messageKey` says it of a message. */
const keptOf = (asked: Asked): unknown => {
  switch (asked._tag) {
    case "Message":
      return ["message", asked.key];
    case "Send": {
      const { text, attachments, from } = asked;
      const about =
        from?.kind === "aimed" && from.about?.kind === "change" ? from.about : undefined;
      return [
        "message",
        messageKey({ text, attachments, ...(about === undefined ? {} : { about }) }),
      ];
    }
    case "Steer":
      return ["message", messageKey(asked)];
    case "message": {
      const { text, attachments, ...press } = asked;
      return [press, messageKey({ text, attachments })];
    }
    case "Answer":
      return [asked._tag, asked.requestId, asked.answer];
    case "ChooseAgent":
    case "Continue": {
      const pick = asked._tag === "Continue" ? asked.on : asked;
      return [asked._tag, pick?.instanceId, pick?.model, pick?.options];
    }
    default:
      return asked;
  }
};

/**
 * What a person asked under an id, compared when that id comes again. The id says which ask it is;
 * this only keeps other words, or another person, from hearing its answer. What the Mate delivers
 * itself has none: its id names its source.
 */
export const requestKeyOf = (subject: string, asked: Asked) => digest([subject, keptOf(asked)]);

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
          detail: "This message changed on its way. Send it again.",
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
