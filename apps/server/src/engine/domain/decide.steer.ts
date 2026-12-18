/**
 * A message steered into the running turn.
 *
 * @module engine/domain/decide.steer
 */
import {
  itemId as deriveItemId,
  runId as deriveRunId,
  type EffectId,
  type ItemId,
  type PersonAttachment,
  type SessionId,
  mateMessageSenderName,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import type { ConversationState, RunRecord } from "./state.ts";
import { requeuedWith, steeredWith, toldWith } from "./told.ts";
import { Rejected, type StepBuilder, isLive } from "./decide.step.ts";
import { actsForSomeone, admitNext, queueRun } from "./decide.runs.ts";
import type { ItemFrom } from "@t3tools/contracts";
import { TYPED, typedAbout } from "./itemFrom.ts";

export const steer = (b: StepBuilder, command: Extract<Command, { _tag: "Steer" }>): void => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const run = b.state.runs[command.runId];
  if (run === undefined) throw new Rejected("unknown-run");
  if (run.state !== "running" && run.state !== "waiting") throw new Rejected("run-not-running");
  const session = b.state.session;
  const attachments = command.attachments ?? [];
  if (
    session === null ||
    session.id !== run.sessionId ||
    !session.capabilities.steer ||
    (attachments.length > 0 && session.capabilities.steerAttachments !== true)
  ) {
    throw new Rejected("steer-unsupported");
  }
  // The agent hears the note after the words: it answers where the person reads (`steeredWith`);
  // in a run another Mate's message started, that the turn's end still goes back to that Mate.
  // The note names the message by its item, which the agent's `queue_after_this` moves behind the turn.
  const mate = mateSenderOf(b.state, run);
  const told = (item: ItemId) =>
    steeredWith(toldWith(command.text, command.context), {
      item,
      ...(mate === undefined ? {} : { mate }),
    });
  steerInto(b, run, session.id, command.text, attachments, told, typedAbout(command.about));
};

/**
 * The Mate whose ask started the run, by its own name: its person item's, or the run's it
 * continues; none for a run that is no Mate's ask — an answer that woke its asker goes back to
 * nobody.
 */
const mateSenderOf = (state: ConversationState, run: RunRecord): string | undefined => {
  if (run.principal.kind !== "mate") return undefined;
  const seen = new Set<string>();
  for (let at: RunRecord | undefined = run; at !== undefined && !seen.has(at.id);) {
    seen.add(at.id);
    const from = at.personBody?.from;
    if (from?.kind === "mate")
      return from.message.kind === "ask" ? mateMessageSenderName(from.message.from) : undefined;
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
    item.runId === null ||
    item.body.kind !== "person" ||
    item.by.kind !== "person" ||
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
  const body = item.body;
  const queued = deriveItemId(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal), 1);
  const queuedRun = queueRun(b, {
    trigger: () => ({ kind: "person", itemId: queued }),
    joins: null,
    principal: item.by.principal,
    maintenance: false,
    text: requeuedWith(body.text),
  });
  b.emit({
    _tag: "ItemOpened",
    runId: queuedRun,
    itemId: queued,
    key: null,
    by: item.by,
    body: {
      kind: "person",
      text: body.text,
      attachments: [...body.attachments],
      sendId: b.envelope.commandId,
      // Where it came from goes with it: the Draft it was aimed at is the moved task's, not the turn's.
      from: body.from,
      delivery: { state: "queued", at: null },
    },
  });
  // The person's words stand once, where they now wait: the turn's copy is marked moved.
  b.emit({
    _tag: "ItemUpdated",
    runId: run.id,
    itemId: item.id,
    body: { ...body, movedTo: queued },
  });
  b.result = { ...b.result, itemId: queued };
  admitNext(b);
};

/**
 * The person takes back their message steered into a turn they stopped before its agent read it:
 * Stop ended the turn, the agent never took the message (its driver told no pickup), and nothing
 * starts after a Stop by itself. Taken back, it is drawn nowhere: `back` gives its words to the
 * person's composer; `again` sends it again as a turn of its own, queued as their send would be.
 */
export const takeBack = (b: StepBuilder, command: Extract<Command, { _tag: "TakeBack" }>): void => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const item = b.state.items[command.itemId];
  if (
    item === undefined ||
    item.runId === null ||
    item.body.kind !== "person" ||
    item.by.kind !== "person" ||
    item.body.delivery.state !== "steered" ||
    item.body.movedTo !== undefined ||
    item.body.takenBack !== undefined
  )
    throw new Rejected("unknown-run", "No message the person steered into a turn has that id.");
  const run = b.state.runs[item.runId];
  if (run === undefined || run.state !== "ended" || run.end?.kind !== "stopped")
    throw new Rejected("run-not-running", "That message's turn was not stopped.");
  if (item.body.delivery.takenAt !== undefined)
    throw new Rejected("run-not-running", "The agent read that message before the Stop.");
  const body = item.body;
  b.emit({
    _tag: "ItemClosed",
    runId: run.id,
    itemId: item.id,
    body: { ...body, takenBack: command.again ? "again" : "back" },
  });
  if (!command.again) {
    b.result = { ...b.result, runId: run.id, itemId: item.id };
    return;
  }
  const again = deriveItemId(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal), 1);
  const queued = queueRun(b, {
    trigger: () => ({ kind: "person", itemId: again }),
    joins: null,
    principal: b.envelope.principal,
    maintenance: false,
    text: toldWith(body.text, undefined),
  });
  b.emit({
    _tag: "ItemOpened",
    runId: queued,
    itemId: again,
    key: null,
    by: { kind: "person", principal: b.envelope.principal },
    body: {
      kind: "person",
      text: body.text,
      attachments: [...body.attachments],
      sendId: b.envelope.commandId,
      from: body.from,
      delivery: { state: "queued", at: null },
    },
  });
  b.result = { ...b.result, runId: queued, itemId: again };
  admitNext(b);
};
