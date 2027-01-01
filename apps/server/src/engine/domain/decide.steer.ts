/**
 * A message steered into the running turn.
 *
 * @module engine/domain/decide.steer
 */
import {
  itemId as deriveItemId,
  type EffectId,
  type ItemId,
  type PersonAttachment,
  type SessionId,
  mateMessageSenderName,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import {
  returnedWords,
  type ConversationState,
  type OpenItem,
  type PersonBody,
  type RunRecord,
} from "./state.ts";
import { againWith, calledWith, requeuedWith, steeredWith, toldWith } from "./told.ts";
import { Rejected, type StepBuilder, isLive } from "./decide.step.ts";
import { isSteeredItem, queueSteered, waitsInTurn } from "./decide.queue.ts";
import { actsForSomeone, admitNext, isAutoCompaction, refuseAnothers } from "./decide.runs.ts";
import type { ItemFrom } from "@t3tools/contracts";
import { TYPED, typedAbout } from "./itemFrom.ts";
import { applyTurnSettings } from "./decide.settings.ts";

export const steerSession = (
  state: ConversationState,
  run: RunRecord,
  attachments: ReadonlyArray<PersonAttachment>,
) => {
  // A message must not jump the queue during the engine's own compaction.
  if (run.maintenance && isAutoCompaction(run)) return "run-not-running" as const;
  // The run's own message still waits for its admission: a later one never reaches the agent first.
  if (waitsInTurn(run)) return "run-not-running" as const;
  const session = state.session;
  if (
    session === null ||
    session.id !== run.sessionId ||
    !session.capabilities.steer ||
    (attachments.length > 0 && session.capabilities.steerAttachments !== true)
  ) {
    return "steer-unsupported" as const;
  }
  return session;
};

export const steer = (b: StepBuilder, command: Extract<Command, { _tag: "Steer" }>): void => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const run = b.state.runs[command.runId];
  if (run === undefined) throw new Rejected("unknown-run");
  if (run.state !== "running" && run.state !== "waiting") throw new Rejected("run-not-running");
  if (run.stopAsked !== null || b.state.closing !== null) throw new Rejected("run-not-running");
  applyTurnSettings(b, command.settings);
  const attachments = command.attachments ?? [];
  const session = steerSession(b.state, run, attachments);
  if (typeof session === "string") throw new Rejected(session);
  const from: ItemFrom =
    command.panel === true || command.board === true || command.call === true
      ? {
          kind: "aimed",
          ...(command.panel === true ? { panel: true as const } : {}),
          ...(command.board === true ? { board: true as const } : {}),
          ...(command.call === true ? { call: true as const } : {}),
          ...(command.about === undefined ? {} : { about: command.about }),
        }
      : typedAbout(command.about);
  const words = calledWith(toldWith(command.text, command.context), from);
  steerInto(
    b,
    run,
    session.id,
    command.text,
    attachments,
    steerWords(b, run, words),
    from,
    command.own,
  );
};

// The agent needs the item id to move the message behind this turn with queue_after_this.
export const steerWords = (b: StepBuilder, run: RunRecord, words: string) => {
  const mate = mateSenderOf(b.state, run);
  return (item: ItemId) =>
    steeredWith(words, {
      item,
      crew: b.envelope.principal.kind === "crew",
      ...(mate === undefined ? {} : { mate }),
    });
};

/**
 * Whoever's ask started the run, by its own name (a Mate, or a connected assistant): its person
 * item's, or the run's it continues; none for a run that is no ask — an answer that woke its asker
 * goes back to nobody.
 */
const mateSenderOf = (state: ConversationState, run: RunRecord): string | undefined => {
  if (run.principal.kind !== "mate") return undefined;
  const seen = new Set<string>();
  for (let at: RunRecord | undefined = run; at !== undefined && !seen.has(at.id);) {
    seen.add(at.id);
    const from = at.personBody?.from;
    if (from?.kind === "mate")
      return from.message.kind === "ask" ? mateMessageSenderName(from.message) : undefined;
    at = at.joins === null ? undefined : state.runs[at.joins];
  }
  return "another Mate";
};

/**
 * The person's message into the run's turn: its item, steered, and the effect that sends it. The
 * item keeps `text`, what the person typed; the agent is sent `told`, the context in front of it.
 * A taken task's brief keeps where it came from (`from`): its card, and the task it takes into
 * the conversation.
 */
export const steerInto = (
  b: StepBuilder,
  run: RunRecord,
  sessionId: SessionId,
  text: string,
  attachments: ReadonlyArray<PersonAttachment>,
  told: string | ((item: ItemId) => string) = text,
  from: ItemFrom = TYPED,
  own?: PersonBody["own"],
): EffectId => {
  const item = deriveItemId(run.id, run.nextItemOrdinal);
  const words = typeof told === "string" ? told : told(item);
  b.emit({
    _tag: "ItemOpened",
    runId: run.id,
    itemId: item,
    key: null,
    by: { kind: "person", principal: b.envelope.principal },
    body: {
      kind: "person",
      text,
      attachments: [...attachments],
      ...(own === undefined ? {} : { own }),
      sendId: b.envelope.commandId,
      from,
      delivery: { state: "steered", at: b.now },
    },
  });
  const effect = b.effect("provider.steer", item, 1, run.id, {
    runId: run.id,
    sessionId,
    itemId: item,
    text: words,
    ...(attachments.length === 0 ? {} : { attachments: [...attachments] }),
    // Admitted for the instance of the session the words go into, which may still be the earlier one.
    instanceId: b.state.session?.instanceId ?? b.state.agent?.instanceId ?? null,
    principal: b.envelope.principal,
  });
  b.result = { ...b.result, runId: run.id, itemId: item };
  return effect;
};

/**
 * The agent moves a person's message that reached its running turn behind that turn (its
 * `queue_after_this` verb): another task, which waits as the person's own message would and runs as
 * a turn of its own when this one ends. The person's words stand in the queue as theirs, with its
 * Withdraw, and a Stop of the conversation takes them back like any waiting message. Only a message
 * steered into a turn still going moves; the verb's command id is the item's, so a second call is
 * answered by the first's receipt and a message moves once.
 */
export const requeue = (b: StepBuilder, command: Extract<Command, { _tag: "Requeue" }>): void => {
  if (b.state.archived) throw new Rejected("archived");
  const item = b.state.items[command.itemId];
  if (
    item === undefined ||
    !isSteeredItem(item) ||
    item.body.delivery.state === "queued" ||
    item.body.delivery.state === "refused" ||
    item.body.movedTo !== undefined
  )
    throw new Rejected("unknown-run", "No message the person sent into this turn has that id.");
  const run = b.state.runs[item.runId];
  if (
    run === undefined ||
    !isLive(run) ||
    (run.trigger.kind === "person" && run.trigger.itemId === item.id)
  )
    throw new Rejected("run-not-running", "That message is not one sent into the running turn.");
  // Stop means stop: a move arriving after it starts nothing. The message stays in the stopped
  // turn, where the person sent it, to send again if they still want it.
  if (run.stopAsked !== null)
    throw new Rejected(
      "run-not-running",
      "The person stopped this turn: their message stays where they sent it and nothing runs after it.",
    );
  const queued = queueSteered(b, item, {
    text: requeuedWith(againWith(item.body.text, item.body.from)),
    sendId: b.envelope.commandId,
  });
  b.result = { ...b.result, itemId: queued };
  admitNext(b);
};

export const unreadWords = (item: OpenItem | undefined) =>
  item !== undefined &&
  item.runId !== null &&
  item.body.kind === "person" &&
  item.body.delivery.unread === "waits" &&
  item.body.takenBack === undefined
    ? item
    : undefined;

/**
 * A composer took the words of its author's message, to change or send again as their own send:
 * one whose words came back (`back`), or one a Stop left unread (`delivery.unread` `waits`, the
 * engine's own verdict at the Stop), which closes. Drawn nowhere from then on. Refused once taken,
 * once a later run lapsed the unread one, or for any other.
 */
export const takeBack = (b: StepBuilder, command: Extract<Command, { _tag: "TakeBack" }>): void => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const run = Object.values(b.state.runs).find(
    ({ trigger }) => trigger.kind === "person" && trigger.itemId === command.itemId,
  );
  if (run?.personBody && returnedWords(run)) {
    refuseAnothers(b, run.principal);
    b.emit({
      _tag: "ItemUpdated",
      runId: run.id,
      itemId: command.itemId,
      body: { ...run.personBody, takenBack: true },
    });
    b.result = { ...b.result, runId: run.id, itemId: command.itemId };
    return;
  }
  const item = unreadWords(b.state.items[command.itemId]);
  if (run?.personBody?.delivery.crew === true)
    throw new Rejected("unknown-run", "Its crew sends it again.");
  if (!item || item.runId === null || item.body.kind !== "person")
    throw new Rejected("unknown-run", "No message that can be taken back has that id.");
  if (item.by.kind === "person") refuseAnothers(b, item.by.principal);
  b.emit({
    _tag: "ItemClosed",
    runId: item.runId,
    itemId: item.id,
    body: { ...item.body, takenBack: true },
  });
  b.result = { ...b.result, runId: item.runId, itemId: item.id };
};
