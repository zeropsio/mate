/**
 * `provider.steer` (process-bound, lane `turn`): a person's message into the running turn, only
 * on a driver that really takes one (Claude, Codex, OpenCode), or an answer into the turn that
 * waits on it; admitted for the person steering first, it settles on the bridge's evidence, as a
 * send does.
 *
 * @module engine/effects/providerSteer
 */
import * as Effect from "effect/Effect";
import type { ChatAttachment, Principal, TurnHandle } from "@t3tools/contracts";

import { Conversations } from "../Conversations.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { makeAdmit } from "./admission.ts";
import { makeDeliver } from "./providerSend.ts";
import { failed, ok, recovering } from "./shared.ts";

interface SteerPayload {
  readonly runId: string;
  readonly sessionId: string;
  readonly itemId: string;
  readonly text: string;
  /** Pictures by reference: an answer's, steered into the turn that waits on it. */
  readonly attachments?: ReadonlyArray<ChatAttachment>;
  /** Whose words these are, on whose agent (absent from a payload a build before them wrote). */
  readonly instanceId?: string | null;
  readonly principal?: Principal;
}

export const makeProviderSteer = Effect.gen(function* () {
  const deliver = yield* makeDeliver;
  const admit = yield* makeAdmit;
  const conversations = yield* Conversations;
  return {
    kind: "provider.steer",
    run: (row) =>
      Effect.gen(function* () {
        yield* conversations.afterCommit(row.conversationId);
        const payload = row.payload as SteerPayload;
        // The person steering spends the agent's login as a send would: asked first (D6).
        if (payload.principal !== undefined) {
          const { refused } = yield* admit({
            instanceId: payload.instanceId ?? null,
            principal: payload.principal,
            trigger: { kind: "person", itemId: payload.itemId as never },
          });
          if (refused !== null) return failed(refused.words, { undelivered: true });
        }
        const sent = yield* deliver(row, {
          session: payload.sessionId,
          turn: payload.itemId as TurnHandle,
          mode: "steer",
          text: payload.text,
          attachments: payload.attachments ?? [],
          whose: payload.principal,
          // No serving: steered words join a turn that keeps serving its run's message, so the
          // rest of a Mate's ask turn still chains to that ask and draws no card.
        });
        if (!sent.live) return failed(sent.words, { undelivered: true });
        const evidence = sent.evidence;
        return evidence._tag === "Accepted"
          ? ok({ as: evidence.as })
          : failed(evidence.words, {
              undelivered: evidence._tag === "Refused" ? evidence.undelivered : "unknown",
            });
      }).pipe(Effect.catchCause(recovering)),
  } satisfies EffectHandler;
});
