/**
 * Messages another Mate, a connected assistant of the owner's or HQ sends this Mate (`MateMessage`),
 * as the link speaks of them: HQ hands one over the link, the Mate works it as a conversation run
 * (`work/MessageWork.ts`) and says how it ended (`message-ended`). HQ answers an ask from that end;
 * an answer or notice only closes. Each message is the work owner's (`work/WorkOwner.ts`), which the
 * engine keeps.
 *
 * - **Taken:** a message is taken by the work owner before the Mate says `message-taken`, so a
 *   restart never loses one it said it took. One the owner already holds, or took under the same
 *   message id, is answered `message-taken` again and nothing more: HQ keeps the first.
 * - **Told:** each end is kept until HQ's `message-ack`, and told on every link once it applied
 *   HQ's `signers`, then each new one as the owner records it. A restart reads the owner again, so
 *   neither a message waiting nor an end unheard is lost.
 * - **Followed up:** what the agent wrote later on work an answered ask's turn left running goes up
 *   as `message-follow-up`, told the same way until HQ's `message-ack` names it, and only once HQ
 *   acknowledged the ask's end, so HQ holds the ask ended when it hears it.
 * - **Pictures:** a message's pictures are read and kept before it is taken, an end's or a
 *   follow-up's uploaded as it is told (`work/carriedPictures.ts`).
 *
 * @module ZeropsMateMessages
 */
import {
  CommandId,
  type MateMessage,
  type MateMessageFrom,
  type MateMessagePicture,
  type NotePicture,
} from "@t3tools/contracts";
import type { KeyLinkUp } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { type EngineStoreError, MateEngine } from "../engine/MateEngine.ts";
import { makeCarriedPictures } from "./work/carriedPictures.ts";
import {
  followUpAsk,
  type FollowUpToTell,
  followUpsToTell,
  type MessageRecord,
} from "./work/messageLifecycle.ts";
import { makeMessageWork } from "./work/MessageWork.ts";
import { MATE_MESSAGES_OWNER, workDomain } from "./work/WorkOwner.ts";
import { ZeropsMateOwner } from "./ZeropsMateOwner.ts";

/** What the Mate says of messages up the link. */
export type MessageUp = Extract<
  KeyLinkUp,
  { readonly type: "message-taken" | "message-ended" | "message-follow-up" }
>;

type EndedUp = Extract<MessageUp, { readonly type: "message-ended" }>;

/** One link's side of the messages. */
export interface MessageLink {
  /** HQ's `message` frame: taken, answered `message-taken`, then worked. */
  readonly receive: (message: MateMessage) => Effect.Effect<void>;
  /** HQ's `message-ack`: the end or follow-up it recorded is told no more. */
  readonly ack: (id: string) => Effect.Effect<void>;
  /** A move of the Mate's changes (a merge) can resolve a conflict notice waiting for standing or its queued run. */
  readonly standingChanged: Effect.Effect<void>;
  /**
   * Once the link applied HQ's `signers`: every end and follow-up HQ has not acknowledged, then
   * each new one.
   */
  readonly run: Effect.Effect<never, EngineStoreError>;
}

export class ZeropsMateMessages extends Context.Service<
  ZeropsMateMessages,
  {
    /** A link's side, telling HQ through `send`. */
    readonly open: (
      send: (frame: MessageUp) => Effect.Effect<void>,
      /** Whether the link is up: HQ's standing of a conflict is asked only then. */
      linkUp: Effect.Effect<boolean>,
    ) => Effect.Effect<MessageLink>;
    /** Whether an ask another Mate sends now would run here; none while unread. */
    readonly answersMates: Effect.Effect<boolean | undefined>;
  }
>()("t3/zerops/ZeropsMateMessages") {}

/** An end as HQ hears it, with the pictures its words carry. */
const endedUp = (
  id: string,
  ended: Pick<Extract<MessageRecord, { readonly phase: "ended" }>, "end" | "reason" | "words">,
  pictures: ReadonlyArray<MateMessagePicture>,
): EndedUp => ({
  type: "message-ended",
  id,
  end: ended.end,
  ...(ended.reason === null ? {} : { reason: ended.reason }),
  ...(ended.words === null ? {} : { words: ended.words }),
  ...(pictures.length === 0 ? {} : { pictures }),
});

/** A follow-up as HQ hears it, likewise. */
const followUpUp = (
  followUp: FollowUpToTell,
  pictures: ReadonlyArray<MateMessagePicture>,
): MessageUp => ({
  type: "message-follow-up",
  id: followUp.id,
  inReplyTo: followUp.inReplyTo,
  words: followUp.words,
  ...(pictures.length === 0 ? {} : { pictures }),
});

/** Who an ask's end and follow-ups go back to: the Mate that asked; none for a connected assistant's. */
const askerOf = (message: MateMessage): MateMessageFrom | null =>
  "from" in message ? message.from : null;

export const make = Effect.gen(function* () {
  const engine = yield* MateEngine;
  const found = engine.owner(workDomain);
  if (Option.isNone(found)) {
    return yield* Effect.die(new Error("the Mate engine hosts no work owner on this Mate"));
  }
  const door = found.value;
  const owner = yield* ZeropsMateOwner;
  const work = yield* makeMessageWork;
  const carried = yield* makeCarriedPictures;

  /** HQ's message frame and HQ's ack, as the work owner's commands under the message's id. */
  const tellOwner = (commandId: string, command: Parameters<typeof door.tell>[0]["command"]) =>
    door.tell({
      commandId: CommandId.make(commandId),
      conversationId: MATE_MESSAGES_OWNER,
      principal: { kind: "engine" },
      command,
    });

  /** Takes the message and answers `message-taken`; one taken before is answered again only. */
  const receive = (message: MateMessage, send: (frame: MessageUp) => Effect.Effect<void>) =>
    Effect.gen(function* () {
      const held = (yield* door.state(MATE_MESSAGES_OWNER)).messages[message.id];
      if (held !== undefined) return yield* send({ type: "message-taken", id: message.id });
      const ownerUserId = yield* owner.owner;
      // Kept before it is said taken: HQ lets go of its pictures then, and sends it again until.
      const pictures = yield* carried.keep(message);
      const result = yield* tellOwner(`mate-message-take:${message.id}`, {
        _tag: "TakeMessage",
        message,
        ownerUserId: typeof ownerUserId === "string" ? ownerUserId : null,
        pictures,
      });
      if (result._tag === "Accepted")
        yield* Effect.logInfo("zerops mate messages: a message was taken", {
          kind: message.kind,
          hop: message.hop,
        });
      yield* send({ type: "message-taken", id: message.id });
    }).pipe(
      Effect.catchTags({
        // Not said taken: HQ sends it again on the next link.
        EngineStoreError: (error) =>
          Effect.logWarning("zerops mate messages: a message could not be kept", {
            reason: error.message,
          }),
        EngineDecideFailed: (error) =>
          Effect.logError("zerops mate messages: the work owner failed to take a message", {
            reason: error.message,
          }),
      }),
    );

  /**
   * Forgets an ended message, or a follow-up HQ recorded. An ack of a message not ended yet is not
   * told: its receipt would refuse the ack HQ sends once it hears the end.
   */
  const ack = (id: string) =>
    Effect.gen(function* () {
      const state = yield* door.state(MATE_MESSAGES_OWNER);
      if (followUpAsk(state, id) !== undefined)
        return yield* tellOwner(`mate-follow-up-ack:${id}`, {
          _tag: "AckFollowUp",
          followUpId: id,
        });
      const held = state.messages[id];
      if (held !== undefined && held.phase !== "ended")
        return yield* Effect.logWarning("zerops mate messages: an ack named a message not ended", {
          phase: held.phase,
        });
      yield* tellOwner(`mate-message-ack:${id}`, { _tag: "AckMessage", messageId: id });
    }).pipe(
      Effect.catchTags({
        // Told again on the next link, and acknowledged again.
        EngineStoreError: () => Effect.void,
        EngineDecideFailed: () => Effect.void,
      }),
    );

  /**
   * Every end the owner holds, then each new one as it is recorded; each follow-up once HQ recorded
   * its ask's end, then each new one. One that cannot be read fails the link, whose next one tells
   * every end and follow-up HQ has not acknowledged again.
   */
  const tellEnds = (send: (frame: MessageUp) => Effect.Effect<void>) =>
    Effect.gen(function* () {
      /** An end, with the pictures its words show that its note kept (`shown`) carried to `asker`. */
      const tellEnd = (
        id: string,
        ended: Parameters<typeof endedUp>[1],
        shown: ReadonlyArray<NotePicture>,
        asker: MateMessageFrom | null,
      ) =>
        Effect.flatMap(
          ended.words === null ? Effect.succeed([]) : carried.carry(ended.words, shown, asker),
          (pictures) => send(endedUp(id, ended, pictures)),
        );
      /** A follow-up, likewise. */
      const tellFollowUp = (followUp: FollowUpToTell, asker: MateMessageFrom | null) =>
        Effect.flatMap(carried.carry(followUp.words, followUp.shown, asker), (pictures) =>
          send(followUpUp(followUp, pictures)),
        );
      const state = yield* door.state(MATE_MESSAGES_OWNER);
      yield* Effect.forEach(
        Object.entries(state.messages),
        ([id, record]) =>
          record.phase === "ended"
            ? tellEnd(id, record, record.shown, askerOf(record.message))
            : Effect.void,
        { discard: true },
      );
      yield* Effect.forEach(
        Object.keys(state.followUps).flatMap((askId) => followUpsToTell(state, askId)),
        (followUp) => tellFollowUp(followUp, state.followUps[followUp.inReplyTo]?.asker ?? null),
        { discard: true },
      );
      yield* Stream.runForEach(door.subscribe(MATE_MESSAGES_OWNER, state.headSeq), (event) =>
        Effect.gen(function* () {
          if (
            event._tag !== "MessageEnded" &&
            event._tag !== "MessageAcked" &&
            event._tag !== "FollowUpSaid"
          )
            return;
          const now = yield* door.state(MATE_MESSAGES_OWNER);
          if (event._tag === "MessageEnded") {
            const record = now.messages[event.messageId];
            return yield* tellEnd(
              event.messageId,
              event,
              event.shown ?? [],
              record === undefined ? null : askerOf(record.message),
            );
          }
          const askId = event._tag === "MessageAcked" ? event.messageId : event.askId;
          const told = followUpsToTell(now, askId);
          const asker = now.followUps[askId]?.asker ?? null;
          // A follow-up said goes up alone; an ask's ack lets every one of it go up.
          yield* Effect.forEach(
            event._tag === "FollowUpSaid"
              ? told.filter((followUp) => followUp.id === event.followUpId)
              : told,
            (followUp) => tellFollowUp(followUp, asker),
            { discard: true },
          );
        }),
      );
      return yield* Effect.never;
    }).pipe(
      Effect.tapError((error) =>
        Effect.logWarning("zerops mate messages: the ends could not be read", {
          reason: error.message,
        }),
      ),
    );

  const open: ZeropsMateMessages["Service"]["open"] = (send, up) =>
    Effect.as(work.linkUp(up), {
      receive: (message: MateMessage) => receive(message, send),
      ack,
      standingChanged: work.standingChanged,
      run: tellEnds(send),
    });

  return ZeropsMateMessages.of({ open, answersMates: work.answersMates });
});

export const layer = Layer.effect(ZeropsMateMessages, make);
