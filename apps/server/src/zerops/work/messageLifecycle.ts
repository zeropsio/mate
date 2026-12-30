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
 * An ask answered while work its turn left running (background work, the agent's own turn on it)
 * may still say more is watched for follow-ups (`FollowUpWatch`): each of the agent's own turns on
 * it that ended says its last words, kept under an id of their own and told HQ until acknowledged.
 * The watch ends once nothing of that work is left, after {@link FOLLOW_UPS_MAX} follow-ups, or at
 * its wake, {@link FOLLOW_UP_WATCH_MS} after the answer.
 *
 * What moves a message on is an event too: the worker (`MessageWork.ts`) looks at a message when
 * it is taken or retried, when `MessagesDue` names it (a move of what it hangs on, its own
 * deadline's wake), and when a conversation it hangs on commits (`dueOf`). A wait is kept on the
 * message (`MessageWaits`), so it is said once and its provider snapshot is known. A watch is looked
 * at when it starts and when its conversation commits.
 *
 * @module zerops/work/messageLifecycle
 */
import * as Schema from "effect/Schema";
import {
  CommandId,
  ZeropsUserId,
  ConversationId,
  MateMessage,
  MateMessageEnd,
  MateMessageFrom,
  MateMessageNotAdmittedReason,
  NotePicture,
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

/** The wake that ends an answered ask's watch for follow-ups. */
const FOLLOW_UP_WAKE = "follow-up";

/** How long after its answer an ask is watched for follow-ups at most. */
export const FOLLOW_UP_WATCH_MS = 60 * 60_000;

/** The most follow-ups one ask has: HQ keeps no more (`spec/mate-link.md`). */
export const FOLLOW_UPS_MAX = 5;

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
  /** The pictures its words show, kept here before it was taken; none where none reached it. */
  pictures: Schema.optionalKey(Schema.Array(NotePicture)),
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
  /** The pictures its words show, kept with the note that said them; none where none. */
  shown: Schema.optionalKey(Schema.Array(NotePicture)),
});
const MessageAcked = Schema.TaggedStruct("MessageAcked", {
  ...header,
  messageId: Schema.String,
});

/** An answered ask is watched for follow-ups from the agent's own turns in `conversation`. */
const FollowUpsWatched = Schema.TaggedStruct("FollowUpsWatched", {
  ...header,
  askId: Schema.String,
  conversation: Schema.String,
  /** The asking Mate; `null` for a connected assistant's ask, whose follow-ups no Mate reads. */
  asker: Schema.NullOr(MateMessageFrom),
  ownerUserId: Schema.NullOr(Schema.String),
});
/** One of the agent's own turns on an answered ask's work said `words`: a follow-up under its id. */
const FollowUpSaid = Schema.TaggedStruct("FollowUpSaid", {
  ...header,
  askId: Schema.String,
  followUpId: Schema.String,
  runId: Schema.String,
  words: Schema.String,
  /** As an end's. */
  shown: Schema.optionalKey(Schema.Array(NotePicture)),
});
/** HQ recorded a follow-up: it is told no more. */
const FollowUpAcked = Schema.TaggedStruct("FollowUpAcked", {
  ...header,
  askId: Schema.String,
  followUpId: Schema.String,
});

/** What a waiting message waits on: a sign-in or the project's token, a provider's snapshot, the stand-up, HQ's standing. */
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
const DueMove = Schema.Literals(["all", "admission", "provider", "standing", "deadline"]);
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
  FollowUpsWatched,
  FollowUpSaid,
  FollowUpAcked,
  WakeArmed,
  WakeFired,
  WakeCancelled,
]);
export type WorkEvent = typeof WorkEvent.Type;
export type WorkEventDraft = DraftOf<WorkEvent>;

/** A send the conversation refused for now, and the session it was refused in. */
interface MessageHold {
  readonly reason: string;
  readonly generation: number | null;
}

/** Whom a message's run is for: the Mate's owner pays and answers for it, `askedBy` asked. */
export const principalOf = (message: MateMessage, ownerUserId: string) => ({
  kind: "mate" as const,
  messageId: message.id,
  ownerUserId: ZeropsUserId.make(ownerUserId),
  ...("from" in message && message.askedBy ? { askedBy: message.askedBy } : {}),
});

interface MessageTakenFacts {
  readonly message: MateMessage;
  /** The owner HQ named as the Mate took it; none: nobody's to run. */
  readonly ownerUserId: string | null;
  /** The pictures its words show, kept here as it was taken. */
  readonly pictures: ReadonlyArray<NotePicture>;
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

/** A follow-up said: its id, the turn that said it, its words, and whether HQ recorded it. */
interface FollowUp {
  readonly id: string;
  readonly runId: string;
  readonly words: string;
  /** The pictures its words show, kept with its note. */
  readonly shown: ReadonlyArray<NotePicture>;
  readonly acked: boolean;
}

/**
 * An answered ask's follow-ups: the conversation its work is in, the watch's wake while it is
 * watched (none once it ended), and the follow-ups said, oldest first. Gone once the watch ended
 * and HQ recorded every follow-up.
 */
export interface FollowUpWatch {
  readonly conversation: string;
  /**
   * The Mate that asked, the follow-ups' receiver (`null`: a connected assistant asked), and the
   * owner the ask ran for.
   */
  readonly asker: MateMessageFrom | null;
  readonly principal: ReturnType<typeof principalOf> | null;
  readonly watch: { readonly dueAt: number; readonly armedSeq: number } | null;
  readonly said: ReadonlyArray<FollowUp>;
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
    })
  | (MessageTakenFacts & {
      readonly phase: "ended";
      readonly end: MateMessageEnd;
      readonly reason: MateMessageNotAdmittedReason | null;
      readonly words: string | null;
      /** The pictures its words show, kept with the note that said them. */
      readonly shown: ReadonlyArray<NotePicture>;
    });
export type MessagePhase = MessageRecord["phase"];

export interface WorkState {
  readonly ownerId: ConversationId;
  readonly headSeq: number;
  /** Every message taken and not acknowledged, by id. */
  readonly messages: Readonly<Record<string, MessageRecord>>;
  /** Every answered ask watched for follow-ups, or with one HQ has not recorded, by the ask's id. */
  readonly followUps: Readonly<Record<string, FollowUpWatch>>;
}

export const initialWorkState = (ownerId: ConversationId): WorkState => ({
  ownerId,
  headSeq: 0,
  messages: {},
  followUps: {},
});

export type WorkCommand =
  | {
      readonly _tag: "TakeMessage";
      readonly message: MateMessage;
      readonly ownerUserId: string | null;
      readonly pictures: ReadonlyArray<NotePicture>;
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
      readonly shown: ReadonlyArray<NotePicture>;
      /** An answered ask whose turn left work running: watched for follow-ups until then. */
      readonly watchUntil?: number;
    }
  | { readonly _tag: "AckMessage"; readonly messageId: string }
  | {
      readonly _tag: "SayFollowUp";
      readonly askId: string;
      readonly followUpId: string;
      readonly runId: string;
      readonly words: string;
      readonly shown: ReadonlyArray<NotePicture>;
    }
  | { readonly _tag: "EndFollowUps"; readonly askId: string }
  | { readonly _tag: "AckFollowUp"; readonly followUpId: string }
  | {
      readonly _tag: "WaitMessage";
      readonly messageId: string;
      readonly on: MessageWait;
      readonly instance: string | null;
      readonly place: string | null;
    }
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
 * admission's inputs moved; a waiting one whose provider's snapshot arrived; a change's notice
 * (conflict, refusal, failed check) and any message waiting on it when HQ's standing moved; a sent one when its
 * conversation committed, a waiting one when the conversation it is placed or waits in did (any, where it has none
 * yet), except one waiting on HQ's standing.
 */
export const dueOf = (state: WorkState, move: MessageMove): ReadonlyArray<string> =>
  Object.entries(state.messages).flatMap(([id, record]) => (isDue(record, move) ? [id] : []));

export const waitsOnStanding = (record: MessageRecord): boolean =>
  record.phase === "waiting" && record.waits?.on === "standing";

const isDue = (record: MessageRecord, move: MessageMove): boolean => {
  if (record.phase === "ended") return false;
  const kind = messageClass(record.message);
  switch (move.kind) {
    case "all":
      return true;
    case "admission":
      return record.phase === "waiting" || kind === "check";
    case "standing":
      return kind !== "peer" || waitsOnStanding(record);
    case "provider":
      return (
        record.phase === "waiting" &&
        record.waits?.on === "provider" &&
        record.waits.instance !== null &&
        move.instances.includes(record.waits.instance)
      );
    case "conversations": {
      if (record.phase === "sent") return move.conversations.includes(record.sentTo);
      // Each look at it asks HQ, and a commit moves nothing it waits for.
      if (waitsOnStanding(record)) return false;
      const place = record.place.target ?? record.waits?.place ?? undefined;
      return place === undefined
        ? move.conversations.length > 0
        : move.conversations.includes(place);
    }
  }
};

/** The asks watched for follow-ups that a move reaches: every one for `all`, else those in a conversation that committed. */
export const followUpsDueOf = (state: WorkState, move: MessageMove): ReadonlyArray<string> =>
  Object.entries(state.followUps).flatMap(([askId, watch]) =>
    watch.watch !== null &&
    (move.kind === "all" ||
      (move.kind === "conversations" && move.conversations.includes(watch.conversation)))
      ? [askId]
      : [],
  );

/** A follow-up to tell HQ: its id, the ask it follows, its words. */
export interface FollowUpToTell {
  readonly id: string;
  readonly inReplyTo: string;
  readonly words: string;
  readonly shown: ReadonlyArray<NotePicture>;
}

/**
 * The follow-ups of an ask HQ has not recorded, once HQ recorded the ask's end (the owner holds the
 * ask no more): HQ keeps one only for an ask it holds ended.
 */
export const followUpsToTell = (state: WorkState, askId: string): ReadonlyArray<FollowUpToTell> =>
  state.messages[askId] !== undefined
    ? []
    : (state.followUps[askId]?.said ?? []).flatMap((said) =>
        said.acked ? [] : [{ id: said.id, inReplyTo: askId, words: said.words, shown: said.shown }],
      );

/** The ask a follow-up HQ has not recorded is on; none for another id. */
export const followUpAsk = (state: WorkState, followUpId: string): string | undefined =>
  Object.entries(state.followUps).find(([, watch]) =>
    watch.said.some((said) => said.id === followUpId && !said.acked),
  )?.[0];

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

const followUpWake = (state: WorkState, askId: string): WakeId =>
  wakeId(state.ownerId, FOLLOW_UP_WAKE, askId);

/** The ask a follow-up wake watches; none for another wake. */
const askOfWake = (state: WorkState, wake: string): string | undefined => {
  const prefix = `${state.ownerId}/w/${FOLLOW_UP_WAKE}/`;
  return wake.startsWith(prefix) ? wake.slice(prefix.length) : undefined;
};

/**
 * A work refusal as the engine's receipt holds it: the engine's reasons are its own, so it is
 * `unknown` with the command and the phase it found in its detail.
 */
const workRejection = (command: string, phase: MessagePhase | "absent"): Rejection => ({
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
    // An ask's watch for follow-ups is over: what its work says from now on is not sent.
    case "WakeFired": {
      const id = askOfWake(state, command.wakeId);
      const watch = id === undefined ? undefined : state.followUps[id]?.watch;
      if (
        watch === undefined ||
        watch === null ||
        (command.armedSeq !== undefined && command.armedSeq !== watch.armedSeq)
      )
        return refuse("wake-not-armed");
      return accept([{ _tag: "WakeFired", wakeId: command.wakeId, dueAt: watch.dueAt }]);
    }
    // Said once per turn, while watched: the last one ends the watch.
    case "SayFollowUp": {
      const watch = state.followUps[command.askId];
      if (watch?.said.some((said) => said.runId === command.runId) === true) return accept([]);
      if (watch === undefined || watch.watch === null) return refuse("unknown");
      return accept([
        {
          _tag: "FollowUpSaid",
          askId: command.askId,
          followUpId: command.followUpId,
          runId: command.runId,
          words: command.words,
          ...(command.shown.length === 0 ? {} : { shown: command.shown }),
        },
        ...(watch.said.length + 1 < FOLLOW_UPS_MAX
          ? []
          : [
              {
                _tag: "WakeCancelled" as const,
                wakeId: followUpWake(state, command.askId),
                reason: "its follow-ups are all said",
              },
            ]),
      ]);
    }
    case "EndFollowUps":
      return state.followUps[command.askId]?.watch == null
        ? accept([])
        : accept([
            {
              _tag: "WakeCancelled",
              wakeId: followUpWake(state, command.askId),
              reason: "nothing of its work is left",
            },
          ]);
    case "AckFollowUp": {
      const askId = followUpAsk(state, command.followUpId);
      return accept(
        askId === undefined
          ? []
          : [{ _tag: "FollowUpAcked", askId, followUpId: command.followUpId }],
      );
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
        {
          _tag: "MessageTaken",
          message: command.message,
          ownerUserId: command.ownerUserId,
          ...(command.pictures.length === 0 ? {} : { pictures: command.pictures }),
        },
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
    case "EndMessage": {
      if (record === undefined || record.phase === "ended") return refused();
      const ended: WorkEventDraft = {
        _tag: "MessageEnded",
        messageId: id,
        end: command.end,
        reason: command.reason,
        words: command.words,
        ...(command.shown.length === 0 ? {} : { shown: command.shown }),
      };
      // Only an answered ask that was sent to a conversation has follow-ups.
      if (
        command.watchUntil === undefined ||
        record.phase !== "sent" ||
        record.message.kind !== "ask" ||
        command.end !== "answered" ||
        state.followUps[id] !== undefined
      )
        return accept([ended]);
      return accept([
        ended,
        {
          _tag: "FollowUpsWatched",
          askId: id,
          conversation: record.sentTo,
          asker: "from" in record.message ? record.message.from : null,
          ownerUserId: record.ownerUserId,
        },
        {
          _tag: "WakeArmed",
          wakeId: followUpWake(state, id),
          kind: FOLLOW_UP_WAKE,
          dueAt: command.watchUntil,
          cron: null,
          principal: { kind: "engine" },
          joins: null,
          text: null,
        },
      ]);
    }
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

/** The follow-ups after a watch moved: gone once its watch ended and HQ recorded each it said. */
const putWatch = (state: WorkState, askId: string, watch: FollowUpWatch): WorkState => {
  const { [askId]: _was, ...rest } = state.followUps;
  return {
    ...state,
    followUps:
      watch.watch === null && watch.said.every((said) => said.acked)
        ? rest
        : { ...rest, [askId]: watch },
  };
};

/** The messages after one event. */
export const evolveMessages = (previous: WorkState, event: WorkEvent): WorkState => {
  const state = { ...previous, headSeq: event.seq };
  if (event._tag === "MessageTaken") {
    const record: MessageRecord = {
      phase: "waiting",
      message: event.message,
      ownerUserId: event.ownerUserId,
      pictures: event.pictures ?? [],
      takenAt: event.at,
      place: {},
      attempt: 0,
      held: null,
      waits: null,
    };
    return { ...state, messages: { ...state.messages, [event.message.id]: record } };
  }
  if (event._tag === "MessagesDue") return state;
  if (event._tag === "FollowUpsWatched") {
    const message = state.messages[event.askId]?.message;
    const watch: FollowUpWatch = {
      conversation: event.conversation,
      asker: event.asker,
      principal:
        message && event.ownerUserId !== null ? principalOf(message, event.ownerUserId) : null,
      watch: null,
      said: [],
    };
    return { ...state, followUps: { ...state.followUps, [event.askId]: watch } };
  }
  if (
    event._tag === "WakeArmed" ||
    event._tag === "WakeFired" ||
    event._tag === "WakeCancelled" ||
    event._tag === "FollowUpSaid" ||
    event._tag === "FollowUpAcked"
  ) {
    const askId = "askId" in event ? event.askId : askOfWake(state, event.wakeId);
    const watch = askId === undefined ? undefined : state.followUps[askId];
    if (askId === undefined || watch === undefined) return state;
    switch (event._tag) {
      case "WakeArmed":
        return putWatch(state, askId, {
          ...watch,
          watch: { dueAt: event.dueAt, armedSeq: event.seq },
        });
      case "FollowUpSaid":
        return putWatch(state, askId, {
          ...watch,
          said: [
            ...watch.said,
            {
              id: event.followUpId,
              runId: event.runId,
              words: event.words,
              shown: event.shown ?? [],
              acked: false,
            },
          ],
        });
      case "FollowUpAcked":
        return putWatch(state, askId, {
          ...watch,
          said: watch.said.map((said) =>
            said.id === event.followUpId ? { ...said, acked: true } : said,
          ),
        });
      default:
        return putWatch(state, askId, { ...watch, watch: null });
    }
  }
  const record = state.messages[event.messageId];
  if (record === undefined) return state;
  const put = (next: MessageRecord): WorkState => ({
    ...state,
    messages: { ...state.messages, [event.messageId]: next },
  });
  const { message, ownerUserId, pictures, takenAt, place, attempt } = record;
  const facts = { message, ownerUserId, pictures, takenAt, place, attempt };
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
      return put({ ...facts, phase: "sent", sentTo: event.sentTo });
    case "MessageRetried":
      return put({ ...facts, phase: "waiting", attempt: attempt + 1, held: null, waits: null });
    case "MessageEnded":
      return put({
        ...facts,
        phase: "ended",
        end: event.end,
        reason: event.reason,
        words: event.words,
        shown: event.shown ?? [],
      });
    case "MessageAcked":
      return { ...state, messages: without(state.messages, event.messageId) };
  }
};
