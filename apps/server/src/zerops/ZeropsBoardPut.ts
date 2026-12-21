/**
 * ZeropsBoardPut — HQ's `board-put` delivery answers the Mate's own board ask (mate-link.md;
 * Karel 12-21 #1579 R5).
 *
 * A person's put or plan that names the board ask it answers (`from.ask`) makes HQ keep
 * `{type:"board-put", conversationId, ask, taskIds, putBy, delivery}` in the put's own write. The
 * conversation is told it (`BoardPutTold`, through `MateEngineService.deliver`) under
 * `board-put:<delivery>` as the person who put it, only when that person may act in the
 * conversation by HQ's opener rule (`ownerLetsAct`, the act gate's own verdict). Its domain answers the ask once; an ask answered
 * already is left. So the card no longer waits on the tab that put it to say so.
 *
 * It reads and writes nothing of the engine itself: `ZeropsHqLink`, a wiring file, binds it to the
 * Mate's engine and its owner (the engine boundary, `t3code/engine-boundary`).
 *
 * @module ZeropsBoardPut
 */
import {
  CommandId,
  ConversationId,
  RequestId,
  type Principal,
  ZeropsUserId,
  zeropsSubjectOf,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type { KeyLinkDown } from "@t3tools/shared/mateLink";

import { type MateOwner, ownerLetsAct } from "./ZeropsMateOwner.ts";

type BoardPutDelivery = Omit<Extract<KeyLinkDown, { type: "board-put" }>, "type">;

/** What the answer reads and does: the Mate's owner and the Mate engine's `deliver`. */
export interface BoardPutDeps {
  /** Whom HQ names the Mate's owner: `null` none, `undefined` not heard yet (`ZeropsMateOwner`). */
  readonly owner: Effect.Effect<MateOwner>;
  /** Delivers one command to a conversation; a failure is one the engine could not record now. */
  readonly deliver: (
    conversationId: ConversationId,
    command: {
      readonly _tag: "BoardPutTold";
      readonly requestId: RequestId;
      readonly taskIds: ReadonlyArray<string>;
    },
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<{ readonly _tag: string }, { readonly message: string }>;
}

/** Tells HQ's board-put delivery to its conversation; true once it may be acked. */
export const makeBoardPut =
  (deps: BoardPutDeps) =>
  ({ conversationId, ask, taskIds, putBy, delivery }: BoardPutDelivery): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      // Someone else's put on a Mate HQ names another owner of: nothing to do.
      if (!ownerLetsAct(yield* deps.owner, ZeropsUserId.make(putBy))) return true;
      return yield* deps
        .deliver(
          ConversationId.make(conversationId),
          { _tag: "BoardPutTold", requestId: RequestId.make(ask), taskIds },
          CommandId.make(`board-put:${delivery}`),
          { kind: "person", subject: zeropsSubjectOf(ZeropsUserId.make(putBy)) },
        )
        .pipe(
          // A refusal (the update's admission fence among them) recorded nothing: the delivery stays,
          // and the next link tells it again under the same command id.
          Effect.flatMap((result) =>
            result._tag === "Rejected"
              ? Effect.logWarning("zerops board-put: the conversation refused HQ's put for now", {
                  conversationId,
                }).pipe(Effect.as(false))
              : Effect.succeed(true),
          ),
          Effect.catch((error) =>
            Effect.logWarning("zerops board-put: the conversation did not record HQ's put", {
              conversationId,
              message: error.message,
            }).pipe(Effect.as(false)),
          ),
        );
    });
