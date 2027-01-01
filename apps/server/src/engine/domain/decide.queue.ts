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
  type ProviderInteractionMode,
  type RunDraft,
  type RunId,
  type RunTrigger,
  type SessionCloseReason,
  type SessionId,
  startsForPerson,
} from "@t3tools/contracts";

import { joinedMessages } from "@t3tools/shared/composerPictures";
import { isSlashCommand } from "@t3tools/shared/userAsk";

import { afterSignIn } from "./loginBrief.ts";
import * as told from "./told.ts";
import {
  type ArmedWake,
  crewCarriesOn,
  newerPersonMessage,
  ownFilesOf,
  type ConversationState,
  type OpenItem,
  type RunRecord,
} from "./state.ts";
import { type StepBuilder, isLive, needsPrepare } from "./decide.step.ts";
import { isUsageWake } from "./evolve.ts";
import { askedBy, type RunCause } from "./askedBy.ts";
import { bringsNewWork } from "./itemFrom.ts";

export const queueRun = (
  b: StepBuilder,
  input: RunCause & {
    readonly trigger: (run: RunId) => RunTrigger;
    readonly maintenance: boolean;
    readonly text: string;
    readonly interactionMode?: ProviderInteractionMode;
    readonly locale?: string;
    readonly joinsLatest?: true;
    /** The Draft the wake that queues it names (`RunQueued.about`). */
    readonly about?: RunDraft;
    /** The files a card's run sends (`RunQueued.attachments`). */
    readonly attachments?: ReadonlyArray<PersonAttachment>;
  },
): RunId => {
  lapseUnread(b);
  const ordinal = b.state.nextRunOrdinal;
  const id = deriveRunId(b.state.conversationId, ordinal);
  const trigger = input.trigger(id);
  const asker = askedBy(b.state, b.now, trigger, input);
  b.emit({
    _tag: "RunQueued",
    runId: id,
    ordinal,
    trigger,
    ...(asker === null ? {} : { askedBy: asker }),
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
    ...(input.attachments === undefined ? {} : { attachments: input.attachments }),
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
 * agent hears `text`. The turn's copy says where it went (`movedTo`) before the queued one opens:
 * nobody wrote anew, so the moved one replaces no work (`lastPersonSeq`).
 */
export const queueSteered = (
  b: StepBuilder,
  item: Pick<SteeredItem, "id" | "runId" | "by" | "body">,
  as: {
    readonly text: string;
    readonly sendId: CommandId;
    readonly joins?: RunId | null;
    readonly interactionMode?: ProviderInteractionMode;
    readonly locale?: string;
    /** Its place in the conversation, where the copy keeps it (`first`). */
    readonly first?: { readonly seq: number; readonly at: number };
  },
): ItemId => {
  const queued = deriveItemId(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal), 1);
  b.emit({
    _tag: "ItemUpdated",
    runId: item.runId,
    itemId: item.id,
    body: {
      ...item.body,
      delivery: { ...item.body.delivery, state: "steered" },
      movedTo: queued,
    },
  });
  const run = queueRun(b, {
    trigger: () => ({ kind: "person", itemId: queued }),
    joins: as.joins ?? null,
    principal: item.by.principal,
    maintenance: false,
    text: as.text,
    ...(as.interactionMode === undefined ? {} : { interactionMode: as.interactionMode }),
    ...(as.locale === undefined ? {} : { locale: as.locale }),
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
      ...(item.body.own === undefined ? {} : { own: item.body.own }),
      sendId: as.sendId,
      // Where it came from goes with it: the Draft it was aimed at is the moved message's, not the turn's.
      from: item.body.from,
      ...(as.first === undefined ? {} : { first: as.first }),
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

/**
 * Whether the agent showed anything in the run after the item at `ordinal`: only it asks, and only
 * its items carry a driver's key, beside the driver's own word on an error or a limit.
 */
const shownAfter = (state: ConversationState, run: RunRecord, ordinal: number): boolean =>
  run.lastAskedBeforeItem > ordinal ||
  Object.values(state.closedItems[run.id] ?? {}).some(
    ({ itemId, notAgents }) => notAgents !== true && ordinalOf(itemId) > ordinal,
  ) ||
  Object.values(state.items).some(
    (item) =>
      item.runId === run.id &&
      item.key !== null &&
      item.by.kind !== "engine" &&
      ordinalOf(item.id) > ordinal,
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
    !refusedInTurn(run) &&
    !shownIn(state, run) &&
    !Object.values(state.items).some(
      (item) =>
        item.runId === run.id &&
        item.body.kind === "person" &&
        item.body.delivery.takenAt !== undefined,
    )
  );
};

/** Its message was turned away in the turn the agent had opened itself, and says so: it goes no more by itself. */
const refusedInTurn = (run: RunRecord): boolean =>
  run.startedAt !== null && run.personBody?.delivery.state === "refused";

/** Whether the agent showed anything in the run after its own message. */
const shownIn = (state: ConversationState, run: RunRecord): boolean =>
  shownAfter(state, run, run.trigger.kind === "person" ? ordinalOf(run.trigger.itemId) : 0);

const isLimitResume = (run: RunRecord): boolean =>
  run.trigger.kind === "wake" && isUsageWake(run.trigger.cause);

/** A run of the engine's with no words of its own: it says the ones of the run it goes on with. */
const wordless = (run: RunRecord): boolean => isLimitResume(run) || afterSignIn(run);

/**
 * The run a limit's resume, a new sign-in or a person's press goes on with (Try again, Continue),
 * when its own words never reached the agent, or its turn ended before the agent showed anything of
 * them.
 */
const unheardBefore = (state: ConversationState, run: RunRecord): RunRecord | undefined => {
  const goesOn = run.trigger.kind === "person" || wordless(run);
  const before = run.joins === null ? undefined : state.runs[run.joins];
  if (!goesOn || before === undefined || before.maintenance || !needsPrepare(before))
    return undefined;
  // Its message moved out of its turn: the copy says it.
  if (before.personBody?.movedTo !== undefined) return undefined;
  // Only its person says again one its turn refused.
  if (isLimitResume(run) && refusedInTurn(before)) return undefined;
  // The agent never had them, whatever its turn showed.
  const back = before.personBody?.back;
  if (refusedInTurn(before) && (back === undefined || back.why === "refused")) return before;
  const lost =
    before.end?.kind === "crashed" ||
    before.end?.kind === "cut-by-restart" ||
    before.end?.kind === "usage-limit" ||
    (before.personBody !== null && before.personBody.delivery.state !== "delivered") ||
    // Refused again before it began, a brief that started again reached nobody.
    (afterSignIn(before) && before.startedAt === null);
  return lost && !shownIn(state, before) ? before : undefined;
};

interface Words {
  readonly text: string;
  readonly files: ReadonlyArray<PersonAttachment>;
}

/** Several messages as one: the pictures and files of each stay by its words (`joinedMessages`). */
const inOne = (said: ReadonlyArray<Words>): Words => {
  const { texts, attachments } = joinedMessages(
    said.map(({ text, files }) => ({ text, attachments: files })),
  );
  return { text: texts.filter((text) => text.trim() !== "").join("\n\n"), files: attachments };
};

/** What the agent is told in a run's turn: the messages folded into it, then its own, in order. */
const ownOf = (run: RunRecord): Words => {
  const own = { text: run.text, files: ownFilesOf(run) };
  if (run.folded.length === 0) return own;
  return inOne([...run.folded.map(({ text, body }) => ({ text, files: body.attachments })), own]);
};

/** What a run says, and what of the runs it goes on with the agent may never have had (`lost`). */
const saidIn = (
  state: ConversationState,
  run: RunRecord,
): { readonly own: Words; readonly lost?: Words & { readonly after: string } } => {
  const own = ownOf(run);
  const before = unheardBefore(state, run);
  if (before === undefined) return { own };
  const said = saidIn(state, before);
  // A resume has no words of its own: it says the ones it resumes.
  const all = [
    ...(said.lost === undefined ? [] : [said.lost]),
    ...(wordless(before) ? [] : [said.own]),
  ];
  if (all.length === 0) return { own };
  return {
    own,
    lost: {
      ...inOne(all),
      after: before.end?.kind === "usage-limit" ? "a usage limit" : "your session ended",
    },
  };
};

/**
 * The words a Try again says leave the composer that took them (`takenBack`): refused in their
 * turn, they come back once more. Once they `left` for the agent they are nobody's to take back.
 */
export const sayAgain = (b: StepBuilder, run: RunRecord, left?: "left"): void => {
  const { lost } = saidIn(b.state, run);
  if (lost === undefined || isSlashCommand(lost.text)) return;
  for (
    let before = unheardBefore(b.state, run);
    before !== undefined;
    before = unheardBefore(b.state, before)
  ) {
    for (const id of [before.id, ...before.folded.map(({ runId }) => runId)]) {
      const { trigger, personBody } = b.state.runs[id] ?? {};
      if (trigger?.kind !== "person" || personBody?.back === undefined) continue;
      const { takenBack, back, ...said } = personBody;
      if (left === undefined && takenBack === undefined) continue;
      const body = left === undefined ? { ...said, back } : said;
      b.emit({ _tag: "ItemUpdated", runId: id, itemId: trigger.itemId, body });
    }
  }
};

/**
 * What a run's turn says and carries: its own words and files, after those the agent may never have
 * had. "Try again" or "Continue where you left off" alone would name nothing.
 */
export const wordsOf = (state: ConversationState, run: RunRecord): Words => {
  const { own, lost } = saidIn(state, run);
  // Nothing of the brief left before the sign-in refused it: it goes as if for the first time.
  if (lost !== undefined && afterSignIn(run))
    return run.resentAfter === undefined
      ? { text: lost.text, files: lost.files }
      : { text: told.resentWith(lost.text, run.resentAfter), files: lost.files };
  // A slash command runs only alone.
  if (lost === undefined || (!isLimitResume(run) && isSlashCommand(lost.text)))
    return run.resentAfter === undefined
      ? own
      : { ...own, text: told.resentWith(own.text, run.resentAfter) };
  const after = run.resentAfter ?? lost.after;
  if (isLimitResume(run)) return { text: told.resentWith(lost.text, after), files: lost.files };
  const { texts, attachments } = joinedMessages([
    { text: lost.text, attachments: lost.files },
    { text: own.text, attachments: own.files },
  ]);
  const [before = "", latest = ""] = texts;
  return { text: `${told.resentWith(before, after)}\n\n${latest}`, files: attachments };
};

/** Whether a run began with its message still here, and ended so: the agent heard none of it. */
const neverLeft = ({ personBody }: RunRecord): boolean =>
  personBody?.movedTo !== undefined || personBody?.delivery.state === "refused";

/**
 * The gate's words on refused calls that go with a run's message: its own admission's, after those
 * taken by runs that ended before the agent was told them.
 */
export const refusalsFor = (state: ConversationState, run: RunRecord): ReadonlyArray<string> => {
  const ended = state.endedRuns.flatMap((id) => state.runs[id] ?? []);
  const lastTold = ended.findLastIndex(
    (before) =>
      before.prepare === "done" &&
      told.hearsWhere(before) &&
      (before.sendAttempts > 0 || (before.startedAt !== null && !neverLeft(before))),
  );
  return [...ended.slice(lastTold + 1), run].flatMap(({ refused }) => refused ?? []);
};

/** Whether a run says a message of the person's: its own, or the one the limit it resumes left unread. */
export const saysUnheard = (state: ConversationState, run: RunRecord): boolean =>
  startsForPerson(run.trigger) || (isLimitResume(run) && resumesUnheard(state, run));

/** Whether a usage wake resumes a message its agent never read: it goes before what waits. */
export const resumesUnheard = (
  state: ConversationState,
  wake: { readonly joins: RunId | null },
): boolean => {
  const run = wake.joins === null ? undefined : state.runs[wake.joins];
  if (run?.end?.kind !== "usage-limit" || run.maintenance || shownIn(state, run)) return false;
  if (run.personBody?.movedTo !== undefined || refusedInTurn(run)) return false;
  return saysUnheard(state, run);
};

/**
 * A usage wake resumes the run it joins when it fires: never in an archived conversation or in a
 * crewmate's chat, whose crew decides, never once a Stop was asked of that run, and never for work
 * that a person message sent since replaces. A message the agent never read is no such work: both
 * are answered, in their order.
 */
export const usageWakeResumes = (
  state: ConversationState,
  wake: { readonly joins: RunId | null; readonly armedSeq: number },
): boolean => !state.archived && resumesUnarchived(state, wake);

/** The same, whether or not the conversation is archived: an archive only puts the resume off. */
export const resumesUnarchived = (
  state: ConversationState,
  wake: { readonly joins: RunId | null; readonly armedSeq: number },
): boolean =>
  !crewCarriesOn(state) &&
  (wake.joins === null || state.runs[wake.joins]?.stopAsked == null) &&
  !takenFromIt(state, wake.joins) &&
  (!newerPersonMessage(state, wake) || resumesUnheard(state, wake));

/**
 * The runs a usage limit or a restart ended that go on by themselves, at once or when the archive
 * is lifted: a Stop still ends them.
 */
export const cutWork = (state: ConversationState): ReadonlyArray<RunRecord> =>
  Object.values(state.wakes).flatMap((wake) => {
    const run = wake.joins === null ? undefined : state.runs[wake.joins];
    const goesOn =
      (isUsageWake(wake.kind) && resumesUnarchived(state, wake)) || continuesCut(state, wake);
    return goesOn && run !== undefined ? [run] : [];
  });

/** Why the continuation a restart left will not come, or null while it will. */
export const continuationOff = (
  state: ConversationState,
  wake: { readonly joins: RunId | null; readonly armedSeq: number },
): string | null => {
  if (wake.joins !== null && state.runs[wake.joins]?.stopAsked != null)
    return "its person stopped it";
  return state.archived
    ? "archived"
    : newerPersonMessage(state, wake)
      ? "a newer person message"
      : null;
};

/**
 * Whether the task whose brief began a run's work was put back on the Board. An older build left a
 * release in the archive on the task's take alone, never as the run's Stop.
 */
const takenFromIt = (state: ConversationState, id: RunId | null): boolean => {
  const run = id === null ? undefined : state.runs[id];
  if (run === undefined) return false;
  if (run.trigger.kind === "wake") return takenFromIt(state, run.joins);
  const from = run.personBody?.from;
  return (
    from?.kind === "task" &&
    state.takes.some((take) => take.taskId === from.taskId && take.state === "released")
  );
};

export const continuesCut = (state: ConversationState, wake: ArmedWake): boolean =>
  wake.joins !== null &&
  wake.kind === "restart-continuation" &&
  continuationOff(state, wake) === null;

/** A restart can leave a continuation pending while the queue is open. */
const cutWorkDue = (state: ConversationState): boolean =>
  Object.values(state.wakes).some((wake) => continuesCut(state, wake));

const waitsBehindCutWork = (state: ConversationState, id: RunId): boolean => {
  const from = state.runs[id]?.personBody?.from;
  return from !== undefined && bringsNewWork(from);
};

/** Whether a queued run is new work that waits while cut work is due. */
export const newWorkWaits = (state: ConversationState, id: RunId): boolean =>
  cutWorkDue(state) && waitsBehindCutWork(state, id);

/** The queued run to start next: new work waits while cut work is due, and nothing else does. */
export const nextQueued = (state: ConversationState): RunId | undefined =>
  state.queue.find((id) => !newWorkWaits(state, id));

/** The queue in the order its runs start as things stand. */
export const queueOrder = (state: ConversationState): ReadonlyArray<RunId> => [
  ...state.queue.filter((id) => !newWorkWaits(state, id)),
  ...state.queue.filter((id) => newWorkWaits(state, id)),
];

/** Puts cut work's own run, just queued, ahead of the new work that waited for it. */
export const queueCutWork = (b: StepBuilder, run: RunId, first: boolean): void => {
  const others = b.state.queue.filter((id) => id !== run);
  const waits = (id: RunId) => first || waitsBehindCutWork(b.state, id);
  putInOrder(b, [...others.filter((id) => !waits(id)), run, ...others.filter(waits)]);
};

/** A person's message steered into a turn and still followed: no Stop left it, and it moved nowhere. */
export const openSteer = (item: OpenItem): item is SteeredItem =>
  isSteeredItem(item) &&
  item.body.delivery.state === "steered" &&
  item.body.delivery.unread === undefined &&
  item.body.movedTo === undefined;

/** A person's message steered into a turn whose agent never took it. */
export const unreadSteer = (item: OpenItem): item is SteeredItem =>
  openSteer(item) && item.body.delivery.takenAt === undefined;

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

/** The run whose own message went as a steer into the turn the agent opened itself (`joinOwnTurn`). */
export const runOfSteer = (state: ConversationState, item: ItemId): RunRecord | undefined =>
  Object.values(state.runs).find(
    (run) =>
      run.personBody?.delivery.state === "steered" &&
      run.trigger.kind === "person" &&
      run.trigger.itemId === item,
  );

const steerEffect = (item: ItemId) => deriveEffectId(item, "provider.steer", 1);

/** Whether a steered message is still on its way: what its steer settles with says how it went. One the agent read has arrived. */
export const steerOnItsWay = (state: ConversationState, item: OpenItem): boolean =>
  unreadSteer(item) && state.effects[steerEffect(item.id)] !== undefined;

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
  login: "your session was replaced",
  closed: "your session was replaced",
  "signed-out": "your session ended",
  unknown: "your session ended",
  exited: "your session ended",
};

type SteerBoundary =
  | "own-turn"
  | RunRecord
  | { readonly sessionId: SessionId; readonly reason: SessionCloseReason };

/** A late pickup still needs a turn. A run can end before the agent gets that chance. */
const deliveryOf = (
  state: ConversationState,
  item: SteeredItem,
  at: SteerBoundary,
): "wait" | "not-known" | "taken" | "lost" | { readonly sendAgain: string } => {
  const run = state.runs[item.runId];
  if (run === undefined || isLive(run)) return "wait";
  // What its steer settles with says how it went, unless its session goes first.
  if (steerOnItsWay(state, item) && (at === "own-turn" || "state" in at)) return "wait";
  // A run that goes again takes its messages along: only an ended one's close.
  const settled =
    run.state !== "ended"
      ? "wait"
      : item.body.delivery.takenAt === undefined
        ? "not-known"
        : "taken";
  if (at === "own-turn") return settled === "taken" ? settled : "wait";
  // RunSending assigns a turn handle even when the send fails, so only `startedAt` says it began.
  if ("state" in at) return at.startedAt === null ? "wait" : settled;
  // Recovery can requeue the run before closing its session. A pending answer goes back to its question.
  const how = ENDED_HOW[at.reason];
  if (
    (run.state === "queued" || run.sessionId === at.sessionId) &&
    how !== null &&
    // Nothing undoes a Stop.
    run.stopAsked === null &&
    !state.archived &&
    state.answering[steerEffect(item.id)] === undefined
  ) {
    if (!crewCarriesOn(state)) return { sendAgain: how };
    // Its crew left it to the session its turn completed in: nobody sends it again but its author.
    if (settled === "not-known") return "lost";
  }
  return settled;
};

/**
 * What becomes of the work an unread message came into: it goes on by itself (a restart's
 * continuation, a limit's resume), or a crash broke the person's work off and the message's turn
 * takes it along, else nobody would. Any other work is over, or its own run's to repeat.
 */
const workOf = (state: ConversationState, run: RunRecord): told.WorkItCameInto => {
  const goesOn = Object.values(state.wakes).some(
    (wake) =>
      wake.joins === run.id && (wake.kind === "restart-continuation" || isUsageWake(wake.kind)),
  );
  if (goesOn) return "goes-on";
  return run.end?.kind === "crashed" && run.principal.kind === "person" ? "here" : "over";
};

/**
 * Closes the late steers that `at` settles. One the ending session never read waits as its
 * sender's own message, in the order sent: it gets a turn and an admission of its own, never left
 * reading as sent. The turn's copy is drawn nowhere.
 */
export const settleLateSteers = (b: StepBuilder, at: SteerBoundary): void => {
  const { result } = b;
  const moved = new Set<RunId>();
  for (const item of Object.values(b.state.items).filter(openSteer)) {
    const delivery = deliveryOf(b.state, item, at);
    if (delivery === "wait") continue;
    // Its session went with the message on its way: nothing will say whether it arrived.
    const body: SteeredItem["body"] =
      delivery === "lost" || (delivery === "not-known" && steerOnItsWay(b.state, item))
        ? { ...item.body, delivery: { state: "unknown", at: b.now } }
        : item.body;
    if (typeof delivery === "string") {
      b.emit({ _tag: "ItemClosed", runId: item.runId, itemId: item.id, body });
      continue;
    }
    moved.add(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal));
    const run = b.run(item.runId);
    const work = workOf(b.state, run);
    const queued = queueSteered(b, item, {
      text: told.sentAgainWith(told.againWith(body.text, body.from), delivery.sendAgain, work),
      // The same message: its sender knows it by this id.
      sendId: body.sendId,
      first: { seq: item.seq, at: item.at },
      // Joined to a crashed run, it also says what that run's agent never had (`wordsOf`).
      joins: work === "here" ? run.id : null,
      // The turn's own mode: a word on a plan never starts the work.
      interactionMode: run.interactionMode,
    });
    b.emit({
      _tag: "ItemClosed",
      runId: item.runId,
      itemId: item.id,
      body: { ...body, delivery: { state: "unknown", at: b.now }, movedTo: queued },
    });
  }
  if (moved.size === 0) return;
  standBack(b, moved);
  queueAsSent(b, moved);
  // The step's caller asked for none of these runs.
  b.result = result;
};

/** Its run is the agent's own turn at work, and its words still wait to be let in (`joinOwnTurn`). */
export const waitsInTurn = (run: RunRecord): boolean =>
  isLive(run) && run.personBody?.delivery.inTurn === true;

/**
 * The agent's turn ends with its run's message still here: the message, and each folded into it,
 * waits as its sender's own again, at its place, and gets a turn and an admission of its own.
 */
export const moveOutOfTurn = (b: StepBuilder, run: RunRecord): void => {
  if (run.trigger.kind !== "person" || run.personBody === null) return;
  const { result } = b;
  const moved = new Set<RunId>();
  const own = {
    runId: run.id,
    itemId: run.trigger.itemId,
    text: run.text,
    body: run.personBody,
    joins: run.joins,
  };
  for (const message of [...run.folded.map((folded) => ({ ...folded, joins: null })), own]) {
    const { runId, itemId, text, body, joins } = message;
    const sent = b.state.runs[runId] ?? run;
    moved.add(deriveRunId(b.state.conversationId, b.state.nextRunOrdinal));
    const queued = queueSteered(
      b,
      { id: itemId, runId, by: { kind: "person", principal: run.principal }, body },
      {
        text,
        sendId: body.sendId,
        first: body.first ?? { seq: sent.sinceSeq, at: sent.queuedAt },
        joins,
        interactionMode: run.interactionMode,
        ...(sent.locale === undefined ? {} : { locale: sent.locale }),
      },
    );
    b.emit({
      _tag: "ItemUpdated",
      runId,
      itemId,
      body: { ...body, delivery: { state: "unknown", at: b.now }, movedTo: queued },
    });
  }
  standBack(b, moved);
  queueAsSent(b, moved);
  b.result = result;
};

/** Where a run's message stands in the order sent, whichever run carries it now. */
const sentSeq = (b: StepBuilder, id: RunId) =>
  b.run(id).personBody?.first?.seq ?? b.run(id).sinceSeq;

/**
 * A run admitted but not sent yet, whose message came after one of the `moved`, waits behind it
 * again: it may correct the earlier one.
 */
const standBack = (b: StepBuilder, moved: ReadonlySet<RunId>): void => {
  const { activeRunId } = b.state;
  const run = activeRunId === null ? undefined : b.run(activeRunId);
  if (run?.state !== "admitted" || run.maintenance) return;
  if (![...moved].some((id) => sentSeq(b, id) < sentSeq(b, run.id))) return;
  b.emit({ _tag: "RunRequeued", runId: run.id, reason: "a message sent before it goes first" });
};

/** Puts the `moved` runs before the first waiting run whose message was sent after theirs. */
const queueAsSent = (b: StepBuilder, moved: ReadonlySet<RunId>): void => {
  const { queue } = b.state;
  const order = queue.filter((id) => !moved.has(id));
  for (const run of moved) {
    const next = order.findIndex((id) => sentSeq(b, id) > sentSeq(b, run));
    order.splice(next === -1 ? order.length : next, 0, run);
  }
  putInOrder(b, order);
};

/**
 * Requeuing puts a run at the head: the fewest runs at the order's start whose requeue, last to
 * first, leaves the rest as it already stands.
 */
const putInOrder = (b: StepBuilder, order: ReadonlyArray<RunId>): void => {
  const { queue } = b.state;
  const stands = (moved: number) => {
    const head = new Set(order.slice(0, moved));
    return queue.filter((id) => !head.has(id)).every((id, at) => id === order[moved + at]);
  };
  const moved = [...order.keys()].find(stands) ?? order.length;
  for (const runId of order.slice(0, moved).toReversed())
    b.emit({ _tag: "RunRequeued", runId, reason: "its message came before those waiting" });
};
