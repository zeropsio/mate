/**
 * `provider.steer` (process-bound, lane `turn`): a person's message into the running turn, only
 * on a driver that really takes one (Claude, OpenCode), or an answer into the turn that waits on
 * it (Codex takes a mid-turn turn start into its running turn); admitted for the person steering
 * first, it settles on the bridge's evidence, as a send does.
 *
 * @module engine/effects/providerSteer
 */
import * as Effect from "effect/Effect";
import type { ChatAttachment, Principal, TurnHandle } from "@t3tools/contracts";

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
  return {
    kind: "provider.steer",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as SteerPayload;
        // The person steering spends the agent's login as a send would: asked first (D6).
        if (payload.principal !== undefined) {
          const refused = yield* admit({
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
          // Steered words chain to their message; whether it is an ask is not known here.
          serving: {
            message: payload.principal?.kind === "mate" ? payload.principal.messageId : "",
            asks: false,
          },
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
