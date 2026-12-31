/**
 * `crew.deliver` (replay-safe): the crew talking to a crewmate's
 * conversation — a send as the person or the run's starter, a card, a Stop, a rotation, an
 * assignment — as one engine command.
 *
 * Its command id is derived from the effect id (`crew-deliver:<effectId>`), so the conversation's
 * receipt is its evidence: run again after a crash, the same command is told again and the engine
 * answers with the receipt it stored, never acting twice. A command the conversation refuses is the
 * effect's failure, refused for good, in the conversation's words. A payload that names no
 * conversation is refused for good before anything is told (`NO_CONVERSATION`): its row says so,
 * where telling it would have died on the missing id and been retried as a crash.
 *
 * The conversation is told through the engine's `Conversations.tell`.
 *
 * @module zerops/crew/engine/effects/deliver
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CommandId, type CommandResult, ConversationId, type Principal } from "@t3tools/contracts";

import { Conversations } from "../../../../engine/Conversations.ts";
import type { Command } from "../../../../engine/domain/command.ts";
import type { EffectHandler, HandlerResult } from "../../../../engine/outbox/EffectWorker.ts";
import { CREW_EFFECT_KINDS, done, payloadOf } from "./shared.ts";

export interface DeliverPayload {
  /** The crewmate whose conversation it is: its lane, `deliver/<handle>`. */
  readonly handle: string;
  readonly conversationId: ConversationId;
  /** The person, or the run's starter, the command acts for. */
  readonly principal: Principal;
  readonly command: Command;
  /** A `Send`'s words for the turn the conversation is at, where that takes them (`askJoins`). */
  readonly into?: CrewAskInto;
}

export type DeliverValue = Omit<Extract<CommandResult, { readonly _tag: "Accepted" }>, "_tag">;

import { askJoins, type ConversationState } from "../askJoins.ts";
import { type CrewAskInto, deliveryCommandId } from "../command.ts";

export { deliveryCommandId } from "../command.ts";

/** Why a delivery whose stored payload names no conversation is refused. */
const NO_CONVERSATION = "the delivery names no conversation";

const isConversationId = Schema.is(ConversationId);

/** The question as words into the running turn; none where that takes none. */
const joining = (
  { command, principal }: DeliverPayload,
  into: CrewAskInto,
  state: ConversationState,
): Command | undefined => {
  const attachments = command._tag === "Send" ? (command.attachments ?? []) : [];
  const runId = askJoins(state, principal, attachments.length);
  return runId === undefined
    ? undefined
    : {
        _tag: "Steer",
        runId,
        text: into.text,
        context: [into.context],
        ...(attachments.length === 0 ? {} : { attachments }),
      };
};

export const makeDeliver = Effect.gen(function* () {
  const conversations = yield* Conversations;
  return {
    kind: CREW_EFFECT_KINDS.deliver,
    run: (row) =>
      Effect.gen(function* () {
        const payload = payloadOf<DeliverPayload>(row);
        if (!isConversationId(payload.conversationId)) {
          return {
            _tag: "Done",
            outcome: { kind: "failed", reason: NO_CONVERSATION, refused: true },
          } satisfies HandlerResult;
        }
        const tell = (commandId: CommandId, command: Command) =>
          conversations.tell({
            commandId,
            conversationId: payload.conversationId,
            principal: payload.principal,
            command,
          });
        const commandId = deliveryCommandId(row.effectId);
        const joins =
          payload.into === undefined
            ? undefined
            : joining(payload, payload.into, yield* conversations.state(payload.conversationId));
        const first = yield* tell(commandId, joins ?? payload.command);
        // The turn ended meanwhile: the question starts one of its own.
        const result =
          joins !== undefined && first._tag === "Rejected"
            ? yield* tell(CommandId.make(`${commandId}:own-turn`), payload.command)
            : first;
        if (result._tag === "Rejected") {
          return {
            _tag: "Done",
            outcome: {
              kind: "failed",
              reason: result.rejection.detail ?? result.rejection.reason,
              refused: true,
            },
          } satisfies HandlerResult;
        }
        const { _tag: _accepted, ...value } = result;
        return done(value satisfies DeliverValue);
      }).pipe(
        // The step was not committed: told again, with backoff; the receipt dedupes it.
        Effect.catch((error) =>
          Effect.succeed<HandlerResult>({ _tag: "Retry", reason: error.message }),
        ),
      ),
  } satisfies EffectHandler;
});
