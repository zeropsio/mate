/**
 * `provider.send` (process-bound, lane `turn`): a message into the session.
 *
 * Nothing is sent without a live session: the send is refused as undelivered, in the words the
 * session ended in when it ended by itself, and the engine opens a session and sends once more.
 * The send is recorded before the driver is called, the call runs in the session's scope (Cursor,
 * Grok and Antigravity return only when the turn ends), and the effect settles on the bridge's
 * evidence: the driver took the message (into a new turn, or steered into the running one),
 * refused it, or its session closed first. So the lane frees while the turn runs and a Stop or an
 * answer never waits behind it. Past the call nothing is retried: a message is never sent twice.
 *
 * @module engine/effects/providerSend
 */
import * as Effect from "effect/Effect";
import type {
  ChatAttachment,
  ModelSelection,
  ProviderInteractionMode,
  TurnHandle,
} from "@t3tools/contracts";

import { ProviderService } from "../../provider/Services/ProviderService.ts";
import type { SendMode, SessionId } from "../bridge/spi3.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import type { EffectRow } from "../outbox/EffectOutbox.ts";
import { MateServing } from "../ports.ts";
import { TurnPump } from "../pump/TurnPump.ts";
import { failed, isSessionGone, liveHost, ok, recovering, wordsOf } from "./shared.ts";

/** What a send that found no live session reads when no words of its end are known. */
const NO_LIVE_SESSION = "The session was not live; nothing was sent.";
const SERVING_UNWRITTEN = "The message the turn serves could not be told to zcp; nothing was sent.";

interface SendPayload {
  readonly runId: string;
  readonly sessionId: string;
  readonly turn: string;
  readonly text: string;
  readonly attachments: ReadonlyArray<ChatAttachment>;
  /** The conversation's model and options: a session applies those it takes per turn. */
  readonly modelSelection?: ModelSelection;
  /** Absent: default. */
  readonly interactionMode?: ProviderInteractionMode;
  /** The HQ Mate message the turn serves; absent: none. */
  readonly serving?: string;
  /** The message served is another Mate's ask the turn answers; absent: not one. */
  readonly servingAsk?: true;
}

/** Records a send, makes the call in the session's scope, and waits on the bridge's evidence. */
export const makeDeliver = Effect.gen(function* () {
  const provider = yield* ProviderService;
  const pump = yield* TurnPump;
  const serving = yield* Effect.serviceOption(MateServing);
  return Effect.fnUntraced(function* (
    row: EffectRow,
    input: {
      readonly session: string;
      readonly turn: TurnHandle;
      readonly mode: SendMode;
      readonly text: string;
      readonly attachments: ReadonlyArray<ChatAttachment>;
      readonly modelSelection?: ModelSelection | undefined;
      readonly interactionMode?: ProviderInteractionMode | undefined;
      /**
       * The HQ Mate message the words serve (`""` for none), and whether it is an ask they answer;
       * absent: words steered into a turn, which keeps serving what its run serves.
       */
      readonly serving?: { readonly message: string; readonly asks: boolean };
    },
  ) {
    const existing = yield* pump.existing(row.conversationId);
    const host = yield* liveHost(provider, existing, input.session);
    if (host === undefined) {
      // Gone before the send: in the words it ended in when it ended by itself.
      const words =
        existing === undefined ? undefined : yield* existing.exitWords(input.session as SessionId);
      return { live: false as const, words: words ?? NO_LIVE_SESSION };
    }
    // Told before the words go: the turn they start or steer asks other Mates on their behalf.
    // Unwritten, zcp would read an earlier turn's message: the words do not go, and may again.
    if (serving._tag === "Some" && input.serving !== undefined) {
      const told = yield* serving.value.tell({ thread: host.thread, ...input.serving });
      if (!told) return { live: false as const, words: SERVING_UNWRITTEN };
    }
    const evidence = yield* host.beginSend(input.turn, input.mode);
    const trimmed = input.text.trim();
    yield* host.forkInSession(
      provider
        .sendTurn({
          threadId: host.thread,
          ...(trimmed === "" ? {} : { input: input.text }),
          ...(input.attachments.length === 0 ? {} : { attachments: input.attachments }),
          ...(input.modelSelection === undefined ? {} : { modelSelection: input.modelSelection }),
          ...(input.interactionMode === undefined
            ? {}
            : { interactionMode: input.interactionMode }),
          ...(input.mode === "steer" ? { messageId: input.turn } : {}),
        })
        .pipe(
          Effect.matchCauseEffect({
            onSuccess: (result) =>
              host.record({
                kind: "sent",
                turn: input.turn,
                nativeTurn: String(result.turnId),
                ...(result.resumeCursor === undefined ? {} : { resume: result.resumeCursor }),
              }),
            onFailure: (cause) =>
              host.record({
                kind: "send-failed",
                turn: input.turn,
                words: wordsOf(cause),
                sessionGone: cause.reasons.some(
                  (reason) => reason._tag === "Fail" && isSessionGone(reason.error),
                ),
              }),
          }),
        ),
    );
    return { live: true as const, host, evidence: yield* evidence };
  });
});

export const makeProviderSend = Effect.gen(function* () {
  const deliver = yield* makeDeliver;

  const send: EffectHandler = {
    kind: "provider.send",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as SendPayload;
        const turn = payload.turn as TurnHandle;
        const sent = yield* deliver(row, {
          session: payload.sessionId,
          turn,
          mode: "new",
          text: payload.text,
          attachments: payload.attachments ?? [],
          modelSelection: payload.modelSelection,
          interactionMode: payload.interactionMode,
          serving: { message: payload.serving ?? "", asks: payload.servingAsk === true },
        });
        if (!sent.live) return failed(sent.words, { undelivered: true });
        const evidence = sent.evidence;
        switch (evidence._tag) {
          case "Refused":
            return failed(evidence.words, { undelivered: evidence.undelivered });
          case "Closed":
            return failed(evidence.words, { undelivered: "unknown" });
          case "Accepted": {
            const native = yield* sent.host.nativeTurn(turn);
            return ok({
              turn: evidence.as === "steered" && evidence.into !== null ? evidence.into : turn,
              providerTurnId: native ?? null,
            });
          }
        }
      }).pipe(Effect.catchCause(recovering)),
  };

  return send;
});
