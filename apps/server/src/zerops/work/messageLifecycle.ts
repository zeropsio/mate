/**
 * A Mate message's lifecycle as the `work` owner holds it: the closed set of states a message HQ
 * handed the Mate is in, the commands that move it and the events they record. `decideMessage` and
 * `evolveMessages` are pure; the engine gives them the receipt, the one writer and recovery
 * (`WorkOwner.ts`).
 *
 * - **waiting:** taken, not in a conversation yet; placed, held (refused for now) or retried.
 * - **sent:** its run is in a conversation.
 * - **ended:** how its work ended, told HQ until HQ acknowledges it; then it is gone.
 *
 * @module zerops/work/messageLifecycle
 */
import * as Schema from "effect/Schema";
import {
  CommandId,
  ConversationId,
  MateMessage,
  MateMessageEnd,
  MateMessageNotAdmittedReason,
  type Rejection,
} from "@t3tools/contracts";

import type { DraftOf, EngineInput, OwnerDecision } from "../../engine/owners.ts";

/** Bumped whenever {@link WorkState}'s shape changes. */
export const WORK_STATE_VERSION = 1;

const header = {
  v: Schema.Int,
  conversationId: ConversationId,
  seq: Schema.Int,
  at: Schema.Number,
  commandId: CommandId,
};

/**
 * Where a message goes: the conversation chosen for it, the one it opens where the Mate had none,
 * and, for an answer, the conversation whose call sent its ask.
 */
export const MessagePlace = Schema.Struct({
  target: Schema.optionalKey(Schema.String),
  opens: Schema.optionalKey(Schema.String),
  askedFrom: Schema.optionalKey(Schema.String),
});
export type MessagePlace = typeof MessagePlace.Type;

const MessageTaken = Schema.TaggedStruct("MessageTaken", {
  ...header,
  message: MateMessage,
  ownerUserId: Schema.NullOr(Schema.String),
});
const MessagePlaced = Schema.TaggedStruct("MessagePlaced", {
  ...header,
  messageId: Schema.String,
  place: MessagePlace,
});
const MessageHeld = Schema.TaggedStruct("MessageHeld", {
  ...header,
  messageId: Schema.String,
  reason: Schema.String,
  generation: Schema.NullOr(Schema.Int),
});
const MessageSent = Schema.TaggedStruct("MessageSent", {
  ...header,
  messageId: Schema.String,
  sentTo: Schema.String,
});
const MessageRetried = Schema.TaggedStruct("MessageRetried", {
  ...header,
  messageId: Schema.String,
});
const MessageEnded = Schema.TaggedStruct("MessageEnded", {
  ...header,
  messageId: Schema.String,
  end: MateMessageEnd,
  reason: Schema.NullOr(MateMessageNotAdmittedReason),
  words: Schema.NullOr(Schema.String),
});
const MessageAcked = Schema.TaggedStruct("MessageAcked", {
  ...header,
  messageId: Schema.String,
});

export const WorkEvent = Schema.Union([
  MessageTaken,
  MessagePlaced,
  MessageHeld,
  MessageSent,
  MessageRetried,
  MessageEnded,
  MessageAcked,
]);
export type WorkEvent = typeof WorkEvent.Type;
export type WorkEventDraft = DraftOf<WorkEvent>;
export type MessageEndedEvent = typeof MessageEnded.Type;

/** A send the conversation refused for now, and the session it was refused in. */
export interface MessageHold {
  readonly reason: string;
  readonly generation: number | null;
}

interface MessageTakenFacts {
  readonly message: MateMessage;
  /** The owner HQ named as the Mate took it; none: nobody's to run. */
  readonly ownerUserId: string | null;
  readonly takenAt: number;
  readonly place: MessagePlace;
  /** Sends taken back so far: each send after one goes under a new command id. */
  readonly attempt: number;
}

export type MessageRecord =
  | (MessageTakenFacts & { readonly phase: "waiting"; readonly held: MessageHold | null })
  | (MessageTakenFacts & { readonly phase: "sent"; readonly sentTo: string })
  | (MessageTakenFacts & {
      readonly phase: "ended";
      readonly end: MateMessageEnd;
      readonly reason: MateMessageNotAdmittedReason | null;
      readonly words: string | null;
    });
export type MessagePhase = MessageRecord["phase"];

export interface WorkState {
  readonly ownerId: ConversationId;
  readonly headSeq: number;
  /** Every message taken and not acknowledged, by id. */
  readonly messages: Readonly<Record<string, MessageRecord>>;
}

export const initialWorkState = (ownerId: ConversationId): WorkState => ({
  ownerId,
  headSeq: 0,
  messages: {},
});

export type WorkCommand =
  | {
      readonly _tag: "TakeMessage";
      readonly message: MateMessage;
      readonly ownerUserId: string | null;
    }
  | { readonly _tag: "PlaceMessage"; readonly messageId: string; readonly place: MessagePlace }
  | {
      readonly _tag: "HoldMessage";
      readonly messageId: string;
      readonly reason: string;
      readonly generation: number | null;
    }
  | { readonly _tag: "RecordMessageSent"; readonly messageId: string; readonly sentTo: string }
  | { readonly _tag: "RetryMessage"; readonly messageId: string }
  | {
      readonly _tag: "EndMessage";
      readonly messageId: string;
      readonly end: MateMessageEnd;
      readonly reason: MateMessageNotAdmittedReason | null;
      readonly words: string | null;
    }
  | { readonly _tag: "AckMessage"; readonly messageId: string }
  | EngineInput;

/**
 * A work refusal as the engine's receipt holds it: the engine's reasons are its own, so it is
 * `unknown` with the command and the phase it found in its detail.
 */
export const workRejection = (command: string, phase: MessagePhase | "absent"): Rejection => ({
  reason: "unknown",
  detail: JSON.stringify({ work: command, phase }),
});

/** What one command does to the messages: the events it records, or why it is refused. */
export const decideMessage = (
  state: WorkState,
  command: WorkCommand,
): OwnerDecision<WorkEventDraft> => {
  const accept = (events: ReadonlyArray<WorkEventDraft>): OwnerDecision<WorkEventDraft> => ({
    _tag: "Accept",
    step: {
      events,
      effects: [],
      details: [],
      result: { _tag: "Accepted", seq: state.headSeq + events.length },
    },
  });
  const refuse = (reason: Rejection["reason"]): OwnerDecision<never> => ({
    _tag: "Reject",
    rejection: { reason },
  });
  switch (command._tag) {
    // The work owner arms no wake and queues no effect: one named to it is not its own.
    case "WakeFired":
      return refuse("wake-not-armed");
    case "EffectSettled":
      return refuse("unknown-effect");
    // What it holds is the whole of it: a restart finds every message where it was.
    case "Recovered":
      return accept([]);
    case "TakeMessage": {
      const taken = state.messages[command.message.id];
      if (taken !== undefined)
        return { _tag: "Reject", rejection: workRejection(command._tag, taken.phase) };
      return accept([
        { _tag: "MessageTaken", message: command.message, ownerUserId: command.ownerUserId },
      ]);
    }
  }
  const record = state.messages[command.messageId];
  const refused = (): OwnerDecision<never> => ({
    _tag: "Reject",
    rejection: workRejection(command._tag, record?.phase ?? "absent"),
  });
  const id = command.messageId;
  switch (command._tag) {
    case "PlaceMessage":
      return record?.phase === "waiting"
        ? accept([{ _tag: "MessagePlaced", messageId: id, place: command.place }])
        : refused();
    case "HoldMessage":
      return record?.phase === "waiting"
        ? accept([
            {
              _tag: "MessageHeld",
              messageId: id,
              reason: command.reason,
              generation: command.generation,
            },
          ])
        : refused();
    case "RecordMessageSent":
      if (record?.phase === "sent" && record.sentTo === command.sentTo) return accept([]);
      return record?.phase === "waiting"
        ? accept([{ _tag: "MessageSent", messageId: id, sentTo: command.sentTo }])
        : refused();
    case "RetryMessage":
      return record?.phase === "sent"
        ? accept([{ _tag: "MessageRetried", messageId: id }])
        : refused();
    case "EndMessage":
      return record !== undefined && record.phase !== "ended"
        ? accept([
            {
              _tag: "MessageEnded",
              messageId: id,
              end: command.end,
              reason: command.reason,
              words: command.words,
            },
          ])
        : refused();
    case "AckMessage":
      if (record === undefined) return accept([]);
      return record.phase === "ended"
        ? accept([{ _tag: "MessageAcked", messageId: id }])
        : refused();
  }
};

const without = (messages: WorkState["messages"], id: string) => {
  const { [id]: _gone, ...rest } = messages;
  return rest;
};

/** The messages after one event. */
export const evolveMessages = (previous: WorkState, event: WorkEvent): WorkState => {
  const state = { ...previous, headSeq: event.seq };
  if (event._tag === "MessageTaken") {
    const record: MessageRecord = {
      phase: "waiting",
      message: event.message,
      ownerUserId: event.ownerUserId,
      takenAt: event.at,
      place: {},
      attempt: 0,
      held: null,
    };
    return { ...state, messages: { ...state.messages, [event.message.id]: record } };
  }
  const record = state.messages[event.messageId];
  if (record === undefined) return state;
  const put = (next: MessageRecord): WorkState => ({
    ...state,
    messages: { ...state.messages, [event.messageId]: next },
  });
  const { message, ownerUserId, takenAt, place, attempt } = record;
  const facts = { message, ownerUserId, takenAt, place, attempt };
  switch (event._tag) {
    case "MessagePlaced":
      return record.phase === "waiting" ? put({ ...record, place: event.place }) : state;
    case "MessageHeld":
      return put({
        ...facts,
        phase: "waiting",
        attempt: attempt + 1,
        held: { reason: event.reason, generation: event.generation },
      });
    case "MessageSent":
      return put({ ...facts, phase: "sent", sentTo: event.sentTo });
    case "MessageRetried":
      return put({ ...facts, phase: "waiting", attempt: attempt + 1, held: null });
    case "MessageEnded":
      return put({
        ...facts,
        phase: "ended",
        end: event.end,
        reason: event.reason,
        words: event.words,
      });
    case "MessageAcked":
      return { ...state, messages: without(state.messages, event.messageId) };
  }
};
