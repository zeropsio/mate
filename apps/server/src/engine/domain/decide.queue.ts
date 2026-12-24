/**
 * What waits for a turn: a run queued, and a message the agent gave no sign of having read, which
 * waits again.
 *
 * A message is heard once its agent answers it with anything the record holds: words, a thought, a
 * call, an ask. A driver that took a message (its send accepted, its turn begun) has not read it
 * yet: Claude's CLI keeps it in memory until its turn runs, and a restart in between leaves nothing
 * of it in the session the next one resumes.
 *
 * @module engine/domain/decide.queue
 */
import {
  CommandId,
  effectId as deriveEffectId,
  itemId as deriveItemId,
  runId as deriveRunId,
  type ItemId,
  type PersonAttachment,
  type Principal,
  type ProviderInteractionMode,
  type RunDraft,
  type RunId,
  type RunTrigger,
  type SessionCloseReason,
} from "@t3tools/contracts";

import { isSlashCommand } from "@t3tools/shared/userAsk";

import * as told from "./told.ts";
import {
  attachmentsOf,
  crewCarriesOn,
  type ConversationState,
  type OpenItem,
  type RunRecord,
  toldOf,
} from "./state.ts";
import { type StepBuilder, isLive, needsPrepare } from "./decide.step.ts";

export const queueRun = (
  b: StepBuilder,
  input: {
    readonly trigger: (run: RunId) => RunTrigger;
    readonly joins: RunId | null;
    readonly principal: Principal;
    readonly maintenance: boolean;
    readonly text: string;
    readonly interactionMode?: ProviderInteractionMode;
    readonly locale?: string;
    readonly joinsLatest?: true;
    /** The Draft the wake that queues it names (`RunQueued.about`). */
    readonly about?: RunDraft;
  },
): RunId => {
  lapseUnread(b);
  const ordinal = b.state.nextRunOrdinal;
  const id = deriveRunId(b.state.conversationId, ordinal);
  b.emit({
    _tag: "RunQueued",
    runId: id,
    ordinal,
    trigger: input.trigger(id),
    joins: input.joins,
    principal: input.principal,
    maintenance: input.maintenance,
    text: input.text,
    ...(input.interactionMode === undefined || input.interactionMode === "default"
      ? {}
      : { interactionMode: input.interactionMode }),
    ...(input.locale === undefined ? {} : { locale: input.locale }),
    ...(input.joinsLatest === true ? { joinsLatest: true as const } : {}),
    ...(input.about === undefined ? {} : { about: input.about }),
  });
  b.result = { ...b.result, runId: id };
  return id;
};

/** A person's message sent into a turn: an item of that turn, never its run's own. */
export type SteeredItem = OpenItem & {
  readonly runId: RunId;
  readonly by: Extract<OpenItem["by"], { readonly kind: "person" }>;
  readonly body: Extract<OpenItem["body"], { readonly kind: "person" }>;
};

export const isSteeredItem = (item: OpenItem): item is SteeredItem =>
  item.runId !== null && item.by.kind === "person" && item.body.kind === "person";

/**
 * A message sent into a turn waits as its sender's own: a queued copy with a run of its own, whose
 * agent hears `text`. The caller says on the turn's copy where it went (`movedTo`).
 */
export const queueSteered = (
  b: StepBuilder,
  item: SteeredItem,
  as: {
    readonly text: string;
    readonly sendId: CommandId;
    readonly interactionMode?: ProviderInteractionMode;
  },
): ItemId => {
  const queued = deriveItemId(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal), 1);
  const run = queueRun(b, {
    trigger: () => ({ kind: "person", itemId: queued }),
    joins: null,
    principal: item.by.principal,
    maintenance: false,
    text: as.text,
    ...(as.interactionMode === undefined ? {} : { interactionMode: as.interactionMode }),
  });
  b.emit({
    _tag: "ItemOpened",
    runId: run,
    itemId: queued,
    key: null,
    by: item.by,
    body: {
      kind: "person",
      text: item.body.text,
      attachments: [...item.body.attachments],
      sendId: as.sendId,
      // Where it came from goes with it: the Draft it was aimed at is the moved message's, not the turn's.
      from: item.body.from,
      delivery: { state: "queued", at: null },
    },
  });
  return queued;
};

/**
 * The messages a Stop left unread lapse as the next run is queued: they stay unread, and are no
 * longer taken back. So at most one stopped run's messages wait at a time.
 */
const lapseUnread = (b: StepBuilder): void => {
  for (const item of Object.values(b.state.items)) {
    if (item.body.kind !== "person" || item.body.delivery.unread !== "waits") continue;
    b.emit({
      _tag: "ItemClosed",
      runId: item.runId,
      itemId: item.id,
      body: { ...item.body, delivery: { ...item.body.delivery, unread: "lapsed" } },
    });
  }
};

/** An item's place in its run: its id ends with it. */
const ordinalOf = (item: ItemId): number => Number(item.slice(item.lastIndexOf("/") + 1));

/** Whether the agent showed anything in the run after the item at `ordinal`: only it asks, and only its items carry a driver's key. */
const shownAfter = (state: ConversationState, run: RunRecord, ordinal: number): boolean =>
  run.nextRequestOrdinal > 1 ||
  Object.values(state.closedItems[run.id] ?? {}).some(
    ({ itemId }) => ordinalOf(itemId) > ordinal,
  ) ||
  Object.values(state.items).some(
    (item) => item.runId === run.id && item.key !== null && ordinalOf(item.id) > ordinal,
  );

/**
 * A live run whose own words the agent gave no sign of having read: still on their way, or their
 * turn began and nothing came of it, not even its taking a message sent into that turn since.
 */
export const unheardRun = (state: ConversationState, run: RunRecord): boolean => {
  if (!needsPrepare(run)) return false;
  if (run.state === "sending") return true;
  return (
    run.state === "running" &&
    !shownIn(state, run) &&
    !Object.values(state.items).some(
      (item) =>
        item.runId === run.id &&
        item.body.kind === "person" &&
        item.body.delivery.takenAt !== undefined,
    )
  );
};

/** Whether the agent showed anything in the run after its own message. */
const shownIn = (state: ConversationState, run: RunRecord): boolean =>
  shownAfter(state, run, run.trigger.kind === "person" ? ordinalOf(run.trigger.itemId) : 0);

/**
 * The run a person's press goes on with (Try again, Continue), when its own words never reached the
 * agent, or went with its session before the agent showed anything of them.
 */
const unheardBefore = (state: ConversationState, run: RunRecord): RunRecord | undefined => {
  if (run.trigger.kind !== "person" || run.joins === null) return undefined;
  const before = state.runs[run.joins];
  if (before === undefined || before.maintenance || isSlashCommand(before.text)) return undefined;
  const lost =
    before.end?.kind === "crashed" ||
    before.end?.kind === "cut-by-restart" ||
    (before.personBody !== null && before.personBody.delivery.state !== "delivered");
  return lost && !shownIn(state, before) ? before : undefined;
};

/**
 * What a run's turn says and carries: its own words and files, after those of the run it goes on
 * with that the agent may never have had. "Try again" alone would name nothing.
 */
export const wordsOf = (
  state: ConversationState,
  run: RunRecord,
): { readonly text: string; readonly files: ReadonlyArray<PersonAttachment> } => {
  const own = { text: toldOf(run), files: attachmentsOf(run) };
  const before = unheardBefore(state, run);
  if (before === undefined) return own;
  const lost = wordsOf(state, before);
  return {
    text: `${told.resentWith(lost.text, "your session ended")}\n\n${own.text}`,
    files: [...lost.files, ...own.files],
  };
};

/** A person's message steered into a turn whose agent never took it. */
export const unreadSteer = (item: OpenItem): item is SteeredItem =>
  isSteeredItem(item) &&
  item.body.delivery.state === "steered" &&
  item.body.delivery.takenAt === undefined &&
  item.body.delivery.unread === undefined &&
  item.body.movedTo === undefined;

/**
 * The agent's driver reports when its model takes a steered message and its Stop cancels the rest
 * (`steerTaken`, Claude): only then does "not taken" mean "not read". Another agent's steer may
 * sit in its session already.
 */
export const reportsPickup = (state: ConversationState): boolean =>
  state.session?.capabilities.steerTaken === true;

/**
 * A steered message its session's end would lose: its driver reports what the agent takes and never
 * reported this one, or reports nothing, and its steer was still on its way or the agent showed
 * nothing after it.
 */
export const unheardSteer = (state: ConversationState, item: OpenItem): boolean => {
  if (!unreadSteer(item)) return false;
  if (reportsPickup(state) || state.effects[steerEffect(item.id)] !== undefined) return true;
  const run = state.runs[item.runId];
  return run !== undefined && !shownAfter(state, run, ordinalOf(item.id));
};

const steerEffect = (item: ItemId) => deriveEffectId(item, "provider.steer", 1);

/**
 * How each way a session ends reads to the next one, in the note on a message it never took. None
 * for a Stop, which cancels the message, nor for an idle close: half an hour of nothing after the
 * turn says the report was missed, not the message.
 */
const ENDED_HOW: Readonly<Record<SessionCloseReason, string | null>> = {
  stop: null,
  idle: null,
  restart: "the server restarted",
  "usage-limit": "a usage limit closed your session",
  model: "your session was replaced",
  settings: "your session was replaced",
  tools: "your session was replaced",
  closed: "your session was replaced",
  "signed-out": "your session ended",
  unknown: "your session ended",
  exited: "your session ended",
};

/**
 * The messages steered into turns now over that the ending session leaves unread: read before the
 * session is gone, since its driver says what "unread" means. `endRun` closed every one heard. An
 * answer still on its way is given again on its question (`reopenCarried`).
 */
export const unheardAt = (
  state: ConversationState,
  reason: SessionCloseReason,
): ReadonlyArray<SteeredItem> =>
  ENDED_HOW[reason] === null || state.archived || crewCarriesOn(state)
    ? []
    : Object.values(state.items)
        .filter(unreadSteer)
        .filter((item) => {
          const run = state.runs[item.runId];
          return (
            run !== undefined && !isLive(run) && state.answering[steerEffect(item.id)] === undefined
          );
        });

/**
 * They wait as their sender's own messages, first to last: answered in a turn of their own, under
 * an admission of their own, never left reading as sent. The turn's copy is drawn nowhere.
 */
export const queueUnheard = (
  b: StepBuilder,
  unheard: ReadonlyArray<SteeredItem>,
  reason: SessionCloseReason,
): void => {
  const how = ENDED_HOW[reason];
  if (how === null) return;
  const { result } = b;
  for (const item of unheard) {
    const { body } = item;
    const queued = queueSteered(b, item, {
      text: told.sentAgainWith(told.calledWith(body.text, body.from), how),
      sendId: CommandId.make(`${item.id}/again`),
      // The turn's own mode: a word on a plan never starts the work.
      interactionMode: b.run(item.runId).interactionMode,
    });
    b.emit({
      _tag: "ItemClosed",
      runId: item.runId,
      itemId: item.id,
      body: { ...body, delivery: { state: "unknown", at: b.now }, movedTo: queued },
    });
  }
  // The step's caller asked for none of these runs.
  b.result = result;
};
