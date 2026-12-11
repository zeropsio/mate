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
 * What moves a message on is an event too: the worker (`MessageWork.ts`) looks at a message when
 * it is taken or retried, when `MessagesDue` names it (a move of what it hangs on, its own
 * deadline's wake), and when a conversation it hangs on commits (`dueOf`). A wait is kept on the
 * message (`MessageWaits`), so it is said once and its provider snapshot is known; a run's
 * background work is waited on by the owner's wake, cancelled once the message moves on.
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
  isProviderAvailable,
  type Rejection,
  type ServerProvider,
  WakeArmed,
  WakeCancelled,
  WakeFired,
  type WakeId,
  wakeId,
} from "@t3tools/contracts";

import type { DraftOf, EngineInput, OwnerDecision } from "../../engine/owners.ts";
import { messageClass } from "../admission/admissionVerdict.ts";

/**
 * A word naming the latest change that folds the same events into another state while the state's
 * shape stays. A stored snapshot is read only by a build whose state has its shape (hashed by the
 * build, `scripts/lib/state-shapes.ts`) and this word (`EngineStore`), so a change of shape needs
 * nothing here; a change of meaning alone writes a new word. A word, never a counter: two changes in
 * flight write different words and meet as a conflict.
 */
export const WORK_STATE_EPOCH = "hash-keyed";

/** The wake that ends a message's wait on its run's background work. */
const BACKGROUND_WAKE = "background";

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

/** What a waiting message waits on: its owner's sign-in, a provider's snapshot, the stand-up, HQ's standing. */
export const MessageWait = Schema.Literals(["sign-in", "provider", "stand-up", "standing"]);
export type MessageWait = typeof MessageWait.Type;

/** A waiting message's wait: what it waits on, the instance whose snapshot it needs, where it waits. */
const MessageWaits = Schema.TaggedStruct("MessageWaits", {
  ...header,
  messageId: Schema.String,
  on: MessageWait,
  instance: Schema.NullOr(Schema.String),
  place: Schema.NullOr(Schema.String),
});

/** Why messages came due: a move told the owner, or a message's own deadline. */
export const DueMove = Schema.Literals(["all", "admission", "provider", "standing", "deadline"]);
const MessagesDue = Schema.TaggedStruct("MessagesDue", {
  ...header,
  messageIds: Schema.Array(Schema.String),
  move: DueMove,
});

export const WorkEvent = Schema.Union([
  MessageTaken,
  MessagePlaced,
  MessageHeld,
  MessageSent,
  MessageRetried,
  MessageEnded,
  MessageAcked,
  MessageWaits,
  MessagesDue,
  WakeArmed,
  WakeFired,
  WakeCancelled,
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

/** What a waiting message waits on, as it was last said. */
export interface MessageWaitRecord {
  readonly on: MessageWait;
  readonly instance: string | null;
  readonly place: string | null;
}

/** The wake armed for a sent message's background work: when it fires, and its arming. */
export interface MessageWake {
  readonly dueAt: number;
  readonly armedSeq: number;
}

export type MessageRecord =
  | (MessageTakenFacts & {
      readonly phase: "waiting";
      readonly held: MessageHold | null;
      readonly waits: MessageWaitRecord | null;
    })
  | (MessageTakenFacts & {
      readonly phase: "sent";
      readonly sentTo: string;
      readonly wake: MessageWake | null;
    })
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
  | {
      readonly _tag: "WaitMessage";
      readonly messageId: string;
      readonly on: MessageWait;
      readonly instance: string | null;
      readonly place: string | null;
    }
  | { readonly _tag: "AwaitBackground"; readonly messageId: string; readonly dueAt: number }
  | { readonly _tag: "StirMessages"; readonly move: StirMove }
  | EngineInput;

/** A move told the owner: everything (its owner changed), admission's inputs, a provider's snapshot, HQ's standing. */
export type StirMove =
  | { readonly kind: "all" | "admission" | "standing" }
  | { readonly kind: "provider"; readonly instances: ReadonlyArray<string> };

/** What may move a message: a move told the owner, or conversations that committed. */
export type MessageMove =
  | StirMove
  | { readonly kind: "conversations"; readonly conversations: ReadonlyArray<string> };

/**
 * The open messages a move reaches: every one for `all`; a waiting one, or a sent check, when
 * admission's inputs moved; a waiting one whose provider's snapshot arrived; a conflict notice when
 * HQ's standing moved; a sent one when its conversation committed, a waiting one when the
 * conversation it is placed or waits in did (any, where it has none yet).
 */
export const dueOf = (state: WorkState, move: MessageMove): ReadonlyArray<string> =>
  Object.entries(state.messages).flatMap(([id, record]) => (isDue(record, move) ? [id] : []));

const isDue = (record: MessageRecord, move: MessageMove): boolean => {
  if (record.phase === "ended") return false;
  const kind = messageClass(record.message);
  switch (move.kind) {
    case "all":
      return true;
    case "admission":
      return record.phase === "waiting" || kind === "check";
    case "standing":
      return kind === "conflict";
    case "provider":
      return (
        record.phase === "waiting" &&
        record.waits?.on === "provider" &&
        record.waits.instance !== null &&
        move.instances.includes(record.waits.instance)
      );
    case "conversations": {
      if (record.phase === "sent") return move.conversations.includes(record.sentTo);
      const place = record.place.target ?? record.waits?.place ?? undefined;
      return place === undefined
        ? move.conversations.length > 0
        : move.conversations.includes(place);
    }
  }
};

/**
 * The instances a provider snapshot holds available, and of them those that were not available in
 * the snapshot before: only an instance that becomes available moves a message waiting on it.
 */
export const arrivedProviders = (
  before: ReadonlyArray<string>,
  providers: ReadonlyArray<ServerProvider>,
): { readonly available: ReadonlyArray<string>; readonly arrived: ReadonlyArray<string> } => {
  const available = providers.flatMap((provider) =>
    isProviderAvailable(provider) ? [provider.instanceId as string] : [],
  );
  return { available, arrived: available.filter((id) => !before.includes(id)) };
};

/** Whether two waits say the same. */
export const sameWait = (a: MessageWaitRecord, b: MessageWaitRecord): boolean =>
  a.on === b.on && a.instance === b.instance && a.place === b.place;

const backgroundWake = (state: WorkState, messageId: string): WakeId =>
  wakeId(state.ownerId, BACKGROUND_WAKE, messageId);

/** The message a background wake is for; none for another wake. */
const messageOfWake = (state: WorkState, wake: string): string | undefined => {
  const prefix = `${state.ownerId}/w/${BACKGROUND_WAKE}/`;
  return wake.startsWith(prefix) ? wake.slice(prefix.length) : undefined;
};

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
    // A message's background wait is over: it is looked at again.
    case "WakeFired": {
      const id = messageOfWake(state, command.wakeId);
      const record = id === undefined ? undefined : state.messages[id];
      if (
        id === undefined ||
        record?.phase !== "sent" ||
        record.wake === null ||
        (command.armedSeq !== undefined && command.armedSeq !== record.wake.armedSeq)
      )
        return refuse("wake-not-armed");
      return accept([
        { _tag: "WakeFired", wakeId: command.wakeId, dueAt: record.wake.dueAt },
        { _tag: "MessagesDue", messageIds: [id], move: "deadline" },
      ]);
    }
    case "StirMessages": {
      const due = dueOf(state, command.move);
      return accept(
        due.length === 0 ? [] : [{ _tag: "MessagesDue", messageIds: due, move: command.move.kind }],
      );
    }
    // The work owner queues no effect: one named to it is not its own.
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
  // A message that moves on from its run waits on its background work no more.
  const unwake = (): ReadonlyArray<WorkEventDraft> =>
    record?.phase === "sent" && record.wake !== null
      ? [
          {
            _tag: "WakeCancelled",
            wakeId: backgroundWake(state, id),
            reason: "its message moved on",
          },
        ]
      : [];
  switch (command._tag) {
    case "WaitMessage": {
      if (record?.phase !== "waiting") return refused();
      const waits = { on: command.on, instance: command.instance, place: command.place };
      if (record.waits !== null && sameWait(record.waits, waits)) return accept([]);
      return accept([
        {
          _tag: "MessageWaits",
          messageId: id,
          on: command.on,
          instance: command.instance,
          place: command.place,
        },
      ]);
    }
    case "AwaitBackground":
      if (record?.phase !== "sent") return refused();
      if (record.wake !== null) return accept([]);
      return accept([
        {
          _tag: "WakeArmed",
          wakeId: backgroundWake(state, id),
          kind: BACKGROUND_WAKE,
          dueAt: command.dueAt,
          cron: null,
          principal: { kind: "engine" },
          joins: null,
          text: null,
        },
      ]);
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
        ? accept([...unwake(), { _tag: "MessageRetried", messageId: id }])
        : refused();
    case "EndMessage":
      return record !== undefined && record.phase !== "ended"
        ? accept([
            ...unwake(),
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
      waits: null,
    };
    return { ...state, messages: { ...state.messages, [event.message.id]: record } };
  }
  if (event._tag === "MessagesDue") return state;
  if (event._tag === "WakeArmed" || event._tag === "WakeFired" || event._tag === "WakeCancelled") {
    const id = messageOfWake(state, event.wakeId);
    const sent = id === undefined ? undefined : state.messages[id];
    if (id === undefined || sent?.phase !== "sent") return state;
    const wake = event._tag === "WakeArmed" ? { dueAt: event.dueAt, armedSeq: event.seq } : null;
    return { ...state, messages: { ...state.messages, [id]: { ...sent, wake } } };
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
        waits: record.phase === "waiting" ? record.waits : null,
      });
    case "MessageWaits":
      return record.phase === "waiting"
        ? put({
            ...record,
            waits: { on: event.on, instance: event.instance, place: event.place },
          })
        : state;
    case "MessageSent":
      return put({ ...facts, phase: "sent", sentTo: event.sentTo, wake: null });
    case "MessageRetried":
      return put({ ...facts, phase: "waiting", attempt: attempt + 1, held: null, waits: null });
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
