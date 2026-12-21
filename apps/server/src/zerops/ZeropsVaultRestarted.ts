/**
 * ZeropsVaultRestarted — HQ's `vault-restarted` delivery answers the Mate's own vault or secret
 * ask (mate-link.md; Karel 12-21 #1579 R5).
 *
 * A person's save on the ask's card starts the restarts at HQ (`service_restarts`) with
 * `tell.ask` naming the conversation and its ask (`encodeVaultRestartAsk`), writes the value and
 * marks it written; HQ restarts the services that read it and, at the end, keeps
 * `{type:"vault-restarted", ask, projectId, keys, restarted, stopped, failed, by, delivery}`. The
 * conversation is told it (`VaultRestartedTold`, through `MateEngineService.deliver`) under
 * `vault-restarted:<delivery>` as the person who saved, only when that person may act in the
 * conversation (`ownerLetsAct`). So the ask is answered with what restarted even when the tab
 * that saved is gone.
 *
 * It reads and writes nothing of the engine itself: `ZeropsHqLink`, a wiring file, binds it to the
 * Mate's engine, its owner and its own project.
 *
 * @module ZeropsVaultRestarted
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
import { decodeVaultRestartAsk, type KeyLinkDown } from "@t3tools/shared/mateLink";

import { type MateOwner, ownerLetsAct } from "./ZeropsMateOwner.ts";

type VaultRestartedDelivery = Omit<Extract<KeyLinkDown, { type: "vault-restarted" }>, "type">;

/** The command the delivery is told as. */
export interface VaultRestartedTold {
  readonly _tag: "VaultRestartedTold";
  readonly requestId: RequestId;
  readonly projectId: string;
  readonly ownProject: boolean;
  readonly keys: ReadonlyArray<string>;
  readonly restarted: ReadonlyArray<string>;
  readonly stopped: ReadonlyArray<string>;
  readonly failed: {
    readonly serviceId: string | null;
    readonly code: string;
    readonly left: ReadonlyArray<string>;
  } | null;
  readonly names: Readonly<Record<string, string>>;
}

/** What the answer reads and does: the Mate's owner, its own project and the engine's `deliver`. */
export interface VaultRestartedDeps {
  readonly owner: Effect.Effect<MateOwner>;
  /** The Mate's own project (`ZeropsEnvironment.projectId`). */
  readonly projectId: string;
  readonly deliver: (
    conversationId: ConversationId,
    command: VaultRestartedTold,
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<{ readonly _tag: string }, { readonly message: string }>;
}

/** Tells HQ's vault-restarted delivery to its conversation; true once it may be acked. */
export const makeVaultRestarted =
  (deps: VaultRestartedDeps) =>
  (told: VaultRestartedDelivery): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const ask = decodeVaultRestartAsk(told.ask);
      // Restarts this Mate's card did not name, or another person's on a Mate HQ names another
      // owner of: nothing to answer.
      if (ask === null || !ownerLetsAct(yield* deps.owner, ZeropsUserId.make(told.by))) return true;
      const { conversationId } = ask;
      return yield* deps
        .deliver(
          ConversationId.make(conversationId),
          {
            _tag: "VaultRestartedTold",
            requestId: RequestId.make(ask.requestId),
            projectId: told.projectId,
            ownProject: told.projectId === deps.projectId,
            keys: told.keys,
            restarted: told.restarted,
            stopped: told.stopped,
            failed:
              told.failed === null
                ? null
                : {
                    serviceId: told.failed.serviceId ?? null,
                    code: told.failed.code,
                    left: told.failed.left,
                  },
            names: ask.names,
          },
          CommandId.make(`vault-restarted:${told.delivery}`),
          { kind: "person", subject: zeropsSubjectOf(ZeropsUserId.make(told.by)) },
        )
        .pipe(
          // A refusal (the update's admission fence among them) recorded nothing: the delivery
          // stays, and the next link tells it again under the same command id.
          Effect.flatMap((result) =>
            result._tag === "Rejected"
              ? Effect.logWarning(
                  "zerops vault-restarted: the conversation refused HQ's word for now",
                  {
                    conversationId,
                  },
                ).pipe(Effect.as(false))
              : Effect.succeed(true),
          ),
          Effect.catch((error) =>
            Effect.logWarning("zerops vault-restarted: the conversation did not record HQ's word", {
              conversationId,
              message: error.message,
            }).pipe(Effect.as(false)),
          ),
        );
    });
