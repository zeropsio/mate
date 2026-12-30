/**
 * `provider.send` (process-bound, lane `turn`): a message into the session.
 *
 * Nothing is sent without a live session, whether it was gone before the call or the call found none
 * (`foundNoSession`): the send is refused as undelivered, in the words the session ended in when it
 * ended by itself, and the engine opens a session and sends once more.
 * The send is recorded before the driver is called, the call runs in the session's scope (Cursor,
 * Grok and Antigravity return only when the turn ends), and the effect settles on the bridge's
 * evidence: the driver took the message (into a new turn, or steered into the running one),
 * refused it, or its session closed first. So the lane frees while the turn runs and a Stop or an
 * answer never waits behind it. Past the call nothing is retried: a message is never sent twice.
 *
 * @module engine/effects/providerSend
 */
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as SqlClient from "effect/sql/SqlClient";
import * as Option from "effect/Option";
import type {
  ChatAttachment,
  ModelSelection,
  Principal,
  ProviderInteractionMode,
  TurnHandle,
} from "@t3tools/contracts";

import { ProviderService } from "../../provider/Services/ProviderService.ts";
import { DesignCopies } from "../../spi/designCopies.ts";
import type { SendMode, SessionId } from "../bridge/spi3.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import type { EffectRow } from "../outbox/EffectOutbox.ts";
import { MateServing, MessagePictures, TurnsAsked } from "../ports.ts";
import { Conversations } from "../Conversations.ts";
import type { StopRecovery } from "../domain/state.ts";
import { readStopped, stoppedHistory } from "../read/brief.ts";
import { TurnPump } from "../pump/TurnPump.ts";
import {
  failed,
  liveHost,
  metAbsentSession,
  metGoneSession,
  ok,
  recovering,
  wordsOf,
} from "./shared.ts";

/** What a send that found no live session reads when no words of its end are known. */
const NO_LIVE_SESSION = "The session was not live; nothing was sent.";
/** How long a send whose session closed waits for its call to say it found no session. */
const CALL_ANSWER_BOUND = "5 seconds";

interface SendPayload {
  readonly runId: string;
  readonly recovery?: StopRecovery;
  readonly summary?: string;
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
  /** Whose words these are, the run's principal (absent from a payload a build before it wrote). */
  readonly principal?: Principal;
}

/**
 * Whether a send's call found no session on the thread: it died between the check and the call, so
 * the message reached no agent. Its exit may be told before the call answers. A call that does not
 * answer (its files still copied) is ended: the thread's next session is never handed its message.
 */
const foundNoSession = Effect.fnUntraced(function* (call: Fiber.Fiber<boolean>) {
  const answer = yield* Effect.interruptible(
    Effect.timeoutOption(Fiber.await(call), CALL_ANSWER_BOUND),
  );
  if (Option.isSome(answer)) return Exit.isSuccess(answer.value) && answer.value.value;
  yield* Fiber.interrupt(call);
  return false;
});

/** Records a send, makes the call in the session's scope, and waits on the bridge's evidence. */
export const makeDeliver = Effect.gen(function* () {
  const provider = yield* ProviderService;
  const pump = yield* TurnPump;
  const turns = yield* Effect.serviceOption(TurnsAsked);
  const conversations = yield* Conversations;
  const serving = yield* Effect.serviceOption(MateServing);
  const copies = yield* Effect.serviceOption(DesignCopies);
  return Effect.fnUntraced(function* (
    row: EffectRow,
    input: {
      readonly session: string;
      readonly turn: TurnHandle;
      readonly mode: SendMode;
      readonly history?: ((own: string) => string) | undefined;
      readonly text: string;
      readonly attachments: ReadonlyArray<ChatAttachment>;
      readonly modelSelection?: ModelSelection | undefined;
      readonly interactionMode?: ProviderInteractionMode | undefined;
      /**
       * The HQ Mate message the words serve (`""` for none), and whether it is an ask they answer;
       * absent: words steered into a turn, which keeps serving what its run serves.
       */
      readonly serving?: { readonly message: string; readonly asks: boolean };
      /** Whose words they are, for the designs' copies; undefined where not known. */
      readonly whose: Principal | undefined;
    },
  ) {
    const existing = yield* pump.existing(row.conversationId);
    // Gone before the send: in the words it ended in when it ended by itself.
    const gone = Effect.map(
      existing === undefined
        ? Effect.succeed(undefined)
        : existing.exitWords(input.session as SessionId),
      (words) => ({ live: false as const, words: words ?? NO_LIVE_SESSION }),
    );
    const host = yield* liveHost(provider, existing, input.session);
    if (host === undefined) return yield* gone;
    // Its copy of each design the words name stands before they go, and the words name the copy:
    // the agent draws there.
    const answer = copies._tag === "Some" ? yield* copies.value.answer : undefined;
    const { text: own, said } =
      answer === undefined
        ? { text: input.text, said: Effect.void }
        : yield* answer.beforeWords(
            row.conversationId,
            input.text,
            input.mode === "steer",
            input.whose,
          );
    if (input.mode === "new" && Option.isSome(turns)) {
      const written =
        row.runId !== null &&
        (yield* turns.value.send(
          row.conversationId,
          row.runId,
          conversations.state(row.conversationId),
          (askedBy) =>
            Option.isSome(serving) && input.serving !== undefined
              ? serving.value.tell({ thread: host.thread, ...input.serving, askedBy })
              : Effect.succeed(true),
        ));
      if (!written)
        return {
          live: false as const,
          words: "The server could not record who asked for this turn. It sent nothing.",
        };
    }
    const history = input.history?.(own);
    // Admission and preparing the files can outlast the turn they serve.
    const state = yield* conversations.state(row.conversationId);
    const run = row.runId === null ? undefined : state.runs[row.runId];
    const lateSteer =
      input.mode === "steer" &&
      state.activeRunId === null &&
      state.latestRunId === row.runId &&
      run?.end?.kind === "completed";
    if (
      state.session?.id !== input.session ||
      state.closing !== null ||
      (row.runId !== null &&
        (run?.stopAsked !== null || (state.activeRunId !== row.runId && !lateSteer)))
    )
      return { live: false as const, words: NO_LIVE_SESSION };
    const evidence = yield* host.beginSend(input.turn, input.mode);
    const text = history ? `${history}\n\n${own}` : own;
    const trimmed = text.trim();
    const call = yield* host.forkInSession(
      provider
        .sendTurn({
          threadId: host.thread,
          ...(trimmed === "" ? {} : { input: text }),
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
              Effect.as(
                host.record({
                  kind: "sent",
                  turn: input.turn,
                  nativeTurn: String(result.turnId),
                  ...(result.resumeCursor === undefined ? {} : { resume: result.resumeCursor }),
                }),
                false,
              ),
            onFailure: (cause) =>
              Effect.as(
                host.record({
                  kind: "send-failed",
                  turn: input.turn,
                  words: wordsOf(cause),
                  sessionGone: metGoneSession(cause),
                }),
                metAbsentSession(cause),
              ),
          }),
        ),
    );
    const told = yield* evidence;
    // What the designs kept to tell the agent is told once the driver took the words; refused or
    // closed first, the next words carry it.
    if (told._tag === "Accepted") yield* said;
    if (told._tag !== "Accepted" && (yield* foundNoSession(call))) return yield* gone;
    return { live: true as const, host, evidence: told };
  });
});

export const makeProviderSend = Effect.gen(function* () {
  const deliver = yield* makeDeliver;
  const sql = yield* SqlClient.SqlClient;
  const pictures = yield* Effect.serviceOption(MessagePictures);

  const send: EffectHandler = {
    kind: "provider.send",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as SendPayload;
        const turn = payload.turn as TurnHandle;
        const stopped = payload.recovery
          ? yield* readStopped(sql, row.conversationId, payload.recovery)
          : undefined;
        const sent = yield* deliver(row, {
          history:
            stopped &&
            ((own) =>
              stoppedHistory(
                stopped,
                (attachment) =>
                  Option.isSome(pictures)
                    ? (pictures.value.path?.(row.conversationId, attachment) ?? null)
                    : null,
                payload.summary,
                own,
              )),
          session: payload.sessionId,
          turn,
          mode: "new",
          text: payload.text,
          attachments: payload.attachments ?? [],
          modelSelection: payload.modelSelection,
          interactionMode: payload.interactionMode,
          serving: { message: payload.serving ?? "", asks: payload.servingAsk === true },
          whose: payload.principal,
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
