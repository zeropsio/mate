import {
  type EngineLiveCall,
  CHANGE_REFUSED_KIND,
  isUsageLimitError,
  type EngineCardPaging,
} from "@t3tools/client-runtime/data";
import { omitSupersededLifecycleMarkers } from "@t3tools/client-runtime/work-log/presentation";
import { humanizeToolName, type ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { type BatchRule, type LiveBatch, liveBatch } from "@t3tools/shared/liveBatch";
import { askedQuestionStanding, drawsNothing } from "~/lib/conversationGrammar";
import { askedStep, wantsToRun, isApprovalLine } from "~/zerops/runSteps/approvals";
import { type TrackedCommands, stepOf, foldSteps, trackedReadsOf } from "~/zerops/runSteps/steps";
import { isQuestionToolCall, isQuestionTool } from "~/zerops/runSteps/toolCalls";
import { type TimelineEntry, type WorkLogEntry, isActivityWork } from "../../../session-logic";
import type { ChatMessage } from "../../../types";
import {
  type Stretch,
  type MessageEntry,
  checksStrip,
  stretchIncidents,
  timelineEntryEnd,
  saysNothing,
  drawsNotice,
  type OutcomeModel,
} from "../conversation.logic";
import { heldLines, withPagedEffort } from "../engineCardPaging.logic";
import type { TurnHeaderActivity, LiveCall } from "../liveCalls.logic";
import { recommendedOption } from "../recommendedOption";
import { selectChatItems, slotModelOf, chatItemHasLine } from "../runCard.logic";
import { isTaskActivityKind } from "./backgroundRows.logic";
import type { MessagesTimelineRow, RecordItem } from "./row";
import { workEntryIsVisibleInGroup } from "./words.logic";

/** The question the Mate asked and the person has not answered yet, if one waits. */
function pendingQuestion(stretch: Stretch): Extract<TimelineEntry, { kind: "work" }> | null {
  const asked = stretch.entries.findLast(
    (entry): entry is Extract<TimelineEntry, { kind: "work" }> =>
      entry.kind === "work" && entry.entry.inputQuestions !== undefined,
  );
  if (asked === undefined) return null;
  const answered = stretch.entries.some(
    (entry) =>
      entry.kind === "work" &&
      entry.entry.inputAnswers !== undefined &&
      (asked.entry.inputRequestId === undefined ||
        entry.entry.inputRequestId === asked.entry.inputRequestId),
  );
  return answered ? null : asked;
}

/**
 * Whether an approval the Mate asked for still waits on the person: one asked
 * for and not given yet, the clock standing still meanwhile (`waitedOn`).
 */
function approvalPending(stretch: Stretch): Extract<TimelineEntry, { kind: "work" }> | null {
  const open: Array<Extract<TimelineEntry, { kind: "work" }>> = [];
  for (const entry of stretch.entries) {
    if (entry.kind !== "work") continue;
    if (entry.entry.sourceActivityKind === "approval.requested") open.push(entry);
    else if (entry.entry.sourceActivityKind === "approval.resolved") open.shift();
  }
  return open.at(-1) ?? null;
}

/** A call of the stretch, as the batch rule reads it: a call of the Mate's own, or an operation's. */
export type BatchEntry = Extract<TimelineEntry, { kind: "work" | "generic-call" | "operation" }>;

function epoch(iso: string | undefined): number | null {
  if (iso === undefined) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * What the batch rule reads off the whole thread: the calls that returned, by
 * their call id — a start whose completion was filed under another turn, or
 * none, never merged with it (`session-logic` collapses by turn and call id),
 * yet its call returned — and, by the thread's provider, whether a call that
 * names no response goes stale by timing (`batchesByTiming`).
 */
export interface BatchReading extends BatchRule {
  readonly returned: ReadonlySet<string>;
}

export function batchReadingOf(
  entries: ReadonlyArray<TimelineEntry>,
  rule: BatchRule,
): BatchReading {
  const returned = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    const { toolCallId, toolLifecycleStatus } = entry.entry;
    if (toolCallId !== undefined && toolLifecycleStatus !== undefined) {
      if (toolLifecycleStatus !== "inProgress") returned.add(toolCallId);
    }
  }
  return { returned, byTiming: rule.byTiming };
}

/** A start whose call's completion stands apart from it in the thread: the completion tells it. */
function startOfAReturnedCall(work: WorkLogEntry, returned: ReadonlySet<string>): boolean {
  return (
    work.toolLifecycleStatus === "inProgress" &&
    work.toolCallId !== undefined &&
    returned.has(work.toolCallId)
  );
}

/** A call's start, return and response, for the batch rule; null for an entry that is no call. */
function batchCallOf(
  entry: TimelineEntry,
  reading: BatchReading,
): {
  readonly startedAt: number | null;
  readonly returnedAt: number | null;
  readonly response?: string | undefined;
} | null {
  if (entry.kind === "operation") {
    const op = entry.operation;
    const response = op.responseId;
    // The call it waits on now: a session's open follow-up, else its founder.
    if (op.openedAt !== undefined && op.phase === "running") {
      return { startedAt: epoch(op.openedAt), returnedAt: null, response };
    }
    const startedAt = epoch(op.anchorAt);
    // Its call returned: a stand-up's builds run on, the Mate waits no more.
    if (op.returnedAt !== undefined) {
      return { startedAt, returnedAt: epoch(op.returnedAt), response };
    }
    // Its call never returned — still running, or cut off as its run ended.
    if (op.phase !== "running" && op.phase !== "interrupted") {
      return { startedAt, returnedAt: epoch(op.settledAt) ?? startedAt, response };
    }
    return { startedAt, returnedAt: null, response };
  }
  if (entry.kind !== "work" && entry.kind !== "generic-call") return null;
  const work = entry.entry;
  if (!isActivityWork(work) || work.toolLifecycleStatus === undefined) return null;
  if (startOfAReturnedCall(work, reading.returned)) return null;
  const response = work.responseId;
  if (work.toolLifecycleStatus === "inProgress") {
    return { startedAt: epoch(work.startedAt ?? work.createdAt), returnedAt: null, response };
  }
  // A completion seen on its own tells that a call returned, never when one
  // started: one no later activity stamped (`updatedAt`). Only the timing
  // rule reads it; a call that names its response goes by the response.
  const alone = work.updatedAt === undefined;
  return {
    startedAt: alone ? null : epoch(work.startedAt ?? work.createdAt),
    returnedAt: epoch(work.updatedAt ?? work.createdAt),
    response,
  };
}

/**
 * The calls by the batch rule (`liveBatch`): the newest batch's still open —
 * what the Mate waits on now — and those an older batch left marked open,
 * stale, each with when it went stale. Read over a whole run, so a call left
 * open before the person wrote into it goes stale too.
 */
export function stretchBatch(
  stretch: Pick<Stretch, "entries">,
  reading: BatchReading,
): LiveBatch<BatchEntry> {
  return liveBatch(
    stretch.entries.flatMap((entry) => {
      const call = batchCallOf(entry, reading);
      return call === null ? [] : [{ item: entry as BatchEntry, ...call }];
    }),
    reading,
  );
}

/**
 * What the Mate's hands are on: waiting for an answer, the engine run's open
 * calls, the thought it is thinking, or its words on their way. A pre-engine
 * run reads its calls from the newest batch (`stretchBatch`). A thought with a
 * returned call after it is over: the Mate is between steps.
 */
export function liveActivity(
  stretch: Stretch,
  writing: MessageEntry | null,
  tracked: TrackedCommands,
  batch: LiveBatch<BatchEntry>,
  engineCalls: ReadonlyArray<EngineLiveCall> | undefined,
): TurnHeaderActivity {
  const asked = pendingQuestion(stretch);
  if (asked !== null) return { kind: "waiting", on: "answer", key: `question:${asked.id}` };
  // An operation whose call returned runs on in the band; one whose session's
  // follow-up the Mate waits on (`openedAt`) stands in the slot, a line of
  // its own apart from the session's in the record (`liveCallItem`).
  const open = batch.open.filter(
    (entry) =>
      entry.kind !== "operation" ||
      entry.operation.returnedAt === undefined ||
      entry.operation.openedAt !== undefined,
  );
  /** The open calls, oldest first, as the slot shows them. */
  const callsOf = (entries: ReadonlyArray<BatchEntry>): LiveCall[] =>
    entries.flatMap((call): LiveCall[] => {
      if (call.kind === "operation") return [{ kind: "operation", operation: call.operation }];
      if (isQuestionToolCall(call.entry)) return [];
      return [{ kind: "step", step: stepOf(call.entry, tracked, true) }];
    });
  const approval = approvalPending(stretch);
  if (approval !== null) {
    // What it asks to run: the call it waits on, else what the request names.
    const calls = callsOf(open);
    const named = approval.entry.command ?? approval.entry.detail;
    const asking: ReadonlyArray<LiveCall> =
      calls.length > 0
        ? calls
        : named === undefined
          ? []
          : [{ kind: "step", step: askedStep(approval.entry, named, tracked) }];
    return asking.length > 0
      ? {
          kind: "waiting",
          on: "approval",
          asked: asking.map((call) =>
            call.kind === "step" ? { ...call, step: wantsToRun(call.step) } : call,
          ),
        }
      : { kind: "waiting", on: "approval" };
  }
  const other = (): TurnHeaderActivity => {
    if (writing !== null && stretch.entries.includes(writing)) {
      return { kind: "writing", note: { key: `note:${writing.id}`, message: writing.message } };
    }
    let passed = false;
    for (let index = stretch.entries.length - 1; index >= 0; index -= 1) {
      const entry = stretch.entries[index]!;
      if (entry.kind === "message") {
        if (entry.message.role !== "reasoning" || passed) {
          return { kind: "thinking", key: null, messages: [] };
        }
        const messages: ChatMessage[] = [];
        let start: TimelineEntry = entry;
        for (let back = index; back >= 0; back -= 1) {
          const candidate = stretch.entries[back]!;
          if (candidate.kind !== "message" || candidate.message.role !== "reasoning") break;
          messages.unshift(candidate.message);
          start = candidate;
        }
        return { kind: "thinking", key: `thought:${start.id}`, messages };
      }
      passed = true;
    }
    return { kind: "thinking", key: null, messages: [] };
  };
  let calls: LiveCall[];
  if (engineCalls !== undefined) {
    calls = engineCalls.flatMap((call): LiveCall[] => {
      // The question it asks is a line of its own, and the composer's to answer (`callsOf`).
      if (isQuestionTool(call.toolName)) return [];
      const match = open.find((entry) =>
        entry.kind === "operation"
          ? entry.operation.callIds.includes(call.id)
          : entry.entry.toolCallId === call.id,
      );
      const title = call.title ?? call.words ?? humanizeToolName(call.toolName);
      if (match?.kind === "operation") {
        return [
          {
            kind: "operation",
            operation: {
              ...match.operation,
              phase: "running",
              openedAt: call.startedAt,
              // A platform operation says itself ("Checking /status in the browser"); only the
              // agent's own words for the call say more. A provider's label for it is generic, and
              // one labels every call "Ran command", a browser check's included.
              ...(call.words === null ? {} : { liveCallTitle: call.words }),
            },
          },
        ];
      }
      const entry: WorkLogEntry = match?.entry ?? {
        id: `${call.id}#started`,
        createdAt: call.startedAt,
        startedAt: call.startedAt,
        turnId: null,
        label: title,
        tone: "tool",
        itemType: "mcp_tool_call",
        toolCallId: call.id,
        toolName: call.toolName,
        toolLifecycleStatus: "inProgress",
        callInput: { description: title },
      };
      // Its agent's title for it, where Mate has no words of its own for the call (`stepOf`).
      return [{ kind: "step", step: stepOf(entry, tracked, true, call.title) }];
    });
  } else {
    const latest = open.at(-1);
    if (latest !== undefined && latest.kind !== "operation" && isQuestionToolCall(latest.entry)) {
      return { kind: "waiting", on: "answer" };
    }
    calls = callsOf(open);
  }
  if (calls.length === 0) return other();
  const newest = calls.at(-1)!;
  const others = calls.slice(0, -1);
  const rest = others.length > 0 ? { others } : {};
  return newest.kind === "step"
    ? { kind: "step", step: newest.step, ...rest }
    : { kind: "operation", operation: newest.operation, ...rest };
}

/**
 * What stopped the turn and stands outside the log: a runtime error, a denied
 * tool, a setup script or a revert that failed. A background task that failed
 * (a type check, a test run) is a step on the way — it stays in the log.
 */
export function isErrorEntry(entry: TimelineEntry): boolean {
  return (
    entry.kind === "work" &&
    entry.entry.tone === "error" &&
    entry.entry.questionAnswer === undefined &&
    !isTaskActivityKind(entry.entry.sourceActivityKind)
  );
}

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Text cut at its blank lines, except those inside a code block: a block's
 * blank line is its own, whether the block has closed or is still streaming.
 */
function blocksOutsideCode(text: string): string[] {
  const blocks: string[] = [];
  let block = "";
  let openFence: string | null = null;
  const parts = text.split(/(\n\s*\n)/);
  for (let index = 0; index < parts.length; index += 2) {
    const part = parts[index]!;
    block = block.length === 0 ? part : `${block}${parts[index - 1]!}${part}`;
    for (const line of part.split("\n")) {
      const fence = FENCE_LINE.exec(line);
      if (fence === null) continue;
      const marker = fence[1]!;
      if (openFence === null) {
        openFence = marker;
      } else if (
        marker[0] === openFence[0] &&
        marker.length >= openFence.length &&
        fence[2]!.trim() === ""
      ) {
        openFence = null;
      }
    }
    if (openFence === null) {
      blocks.push(block);
      block = "";
    }
  }
  if (block.length > 0) blocks.push(block);
  return blocks;
}

/**
 * A thought's paragraphs, in order; a paragraph that is only a bold title
 * joins the one under it, so a title never stands as a paragraph of its own.
 * Paragraphs only ever append as a thought streams, so their places are
 * stable keys.
 */
export function thoughtParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  let title: string | null = null;
  for (const block of blocksOutsideCode(text)) {
    const paragraph = block.trim();
    if (paragraph.length === 0) continue;
    if (/^\*\*[^*\n]+\*\*$/.test(paragraph)) {
      title = title === null ? paragraph : `${title}\n\n${paragraph}`;
      continue;
    }
    paragraphs.push(title === null ? paragraph : `${title}\n\n${paragraph}`);
    title = null;
  }
  if (title !== null) paragraphs.push(title);
  return paragraphs;
}

/**
 * A stretch's part of its run's record, each thing at the moment it happened
 * — the question the Mate asked, and the person's answer under it, among
 * them — and the rows it hands elsewhere: a plan to approve and a usage
 * limit's pause stand in the card after the record.
 *
 * Live, the thought the Mate is thinking and the call it is making are not in
 * it: they are the now line's, beside its face at the card's foot, and join
 * the record once they end, so nothing is ever drawn twice — a browser check
 * too, a row of takes once it is taken. A service's trouble is the working
 * row's status bar while the stretch runs, and the record's once it is over.
 */
export function stretchRecord(input: {
  stretch: Stretch;
  answer: MessageEntry | null;
  /** The entries that say a usage limit in the provider's own words: its pause tells them. */
  limitTold: ReadonlySet<object>;
  /** The card's earlier runs' answers: drawn under it, never lines of its chat. */
  earlierAnswers: ReadonlyArray<MessageEntry>;
  writing: MessageEntry | null;
  brokeOffEntryId: string | null;
  pauseRow: MessagesTimelineRow | null;
  tracked: TrackedCommands;
  /** When the run ended; null while it runs. What reported after it is the next run's to tell. */
  until: string | null;
  /** The thread's calls as the batch rule reads them (`batchReadingOf`). */
  reading: BatchReading;
  /** The whole run's calls by the batch rule. */
  batch: LiveBatch<BatchEntry>;
}): { items: RecordItem[]; rows: MessagesTimelineRow[] } {
  const { stretch } = input;
  const placed: Array<{ readonly order: number; readonly item: RecordItem }> = [];
  const rows: MessagesTimelineRow[] = [];
  let order = 0;
  const push = (item: RecordItem) => {
    placed.push({ order: order++, item });
  };
  /**
   * A browser check is a step: the now line's while it is taken, its row of
   * the chat once it is (K10), and a check that follows it with nothing
   * between shares the row: a page checked on a desktop and then on a phone
   * is one row of takes. A check after other work starts a row of its own,
   * so a row above the newest never grows.
   */
  const joinCheck = (check: ZeropsOperation, at: string) => {
    const last = placed.at(-1);
    if (last !== undefined && last.item.kind === "strip") {
      placed[placed.length - 1] = {
        order: last.order,
        item: {
          ...last.item,
          strip: checksStrip([...last.item.strip.checks, check], stretch.live),
        },
      };
      return;
    }
    push({
      kind: "strip",
      key: `operation:${check.key}`,
      at,
      strip: checksStrip([check], stretch.live),
    });
  };

  // While the run goes on its services in trouble are what runs alongside,
  // the whole run's: a message sent into it must not move them into the
  // record's middle.
  const runLive = input.until === null;
  // The questions this record drew as cards, by their request: their answers are the cards' to say.
  const askedHere = new Set<string>();
  const incidentsByKey = new Map(
    (runLive ? [] : stretchIncidents(stretch)).map((incident) => [incident.key, incident] as const),
  );

  /**
   * Where a line stands: when it joined the record — a call when it returned,
   * an operation when it settled — so a line landing never pushes the lines
   * before it down (a call is first seen when it starts, and the Mate's words
   * before it can carry a later time). One still running when the person
   * wrote into the run joined at the end of its part.
   */
  const joinedAt = (ended: string | null, seen: string): string => {
    const partEnded = stretch.live ? null : stretch.endedAt;
    if (ended === null) return partEnded ?? seen;
    return partEnded !== null && Date.parse(partEnded) < Date.parse(ended) ? partEnded : ended;
  };

  // A start its completion never merged with is that completion's line.
  const returnedIds = input.reading.returned;
  // Calls an older batch left marked open, and when each went stale.
  const staleSince = new Map<WorkLogEntry, string>(
    input.batch.stale.flatMap(({ item, since }) =>
      item.kind === "operation" ? [] : [[item.entry, new Date(since).toISOString()] as const],
    ),
  );
  const staleOperationSince = new Map<string, string>(
    input.batch.stale.flatMap(({ item, since }) =>
      item.kind === "operation"
        ? [[item.operation.key, new Date(since).toISOString()] as const]
        : [],
    ),
  );
  const openCalls = new Set(
    input.batch.open.flatMap((item) => (item.kind === "operation" ? [] : [item.entry])),
  );
  let activity: WorkLogEntry[] = [];
  let reasoning: ChatMessage[] = [];
  let reasoningStart: TimelineEntry | null = null;
  // Thinking starts where what came before it ended: the Mate often says its
  // thought only as it acts on it.
  let lastEndAt = stretch.startedAt;
  let thinkingFrom = stretch.startedAt;
  const flushActivity = () => {
    if (activity.length === 0) return;
    // The current batch stands in the live slot even if the person wrote into the run.
    const entries = omitSupersededLifecycleMarkers(
      // A call that never returned stays: live, the now line's or stale; settled, "No result".
      activity.filter(
        (entry) =>
          workEntryIsVisibleInGroup(entry, true) && !startOfAReturnedCall(entry, returnedIds),
      ),
      (entry) => entry,
    );
    activity = [];
    for (const step of foldSteps(entries, input.tracked, runLive)) {
      // The call it is making stands beside its face until it returns. A
      // command it left running in the background returned: its line is
      // here, running, from the moment it started.
      // One an older batch left marked open never returns (`stretchBatch`):
      // it joins where it went stale, with no time, and settles as "No result".
      const last = step.entries.at(-1)!;
      const staleAt = staleSince.get(last);
      if (runLive && last.toolLifecycleStatus === "inProgress") {
        if (staleAt !== undefined) {
          // Over, in the past tense: an in-progress call never folds into a
          // step (`foldSteps`), so the step is this call alone.
          const over = stepOf(last, input.tracked, false);
          push({
            kind: "step",
            key: `step:${step.key}`,
            at: staleAt,
            step: { ...over, key: step.key, state: "done", endedAt: null, noResult: "stale" },
          });
          continue;
        }
        if (stretch.live || openCalls.has(last)) continue;
      }
      const call = step.entries[0]!;
      const at =
        staleAt ??
        joinedAt(
          call.toolLifecycleStatus === "inProgress" ? null : (call.updatedAt ?? call.createdAt),
          call.createdAt,
        );
      const parts =
        runLive && step.entries.length > 1
          ? step.entries.map((entry) => {
              const part = stepOf(entry, input.tracked, false);
              return { kind: "step" as const, key: `step:${part.key}`, at, step: part };
            })
          : undefined;
      push({
        kind: "step",
        key: `step:${step.key}`,
        at,
        step,
        ...(parts === undefined ? {} : { parts }),
      });
    }
  };
  /**
   * A stretch of thinking ends where what came next began; one still going is
   * the Mate's face's to show.
   */
  const flushReasoning = (endedAt: string | null) => {
    if (reasoningStart === null) return;
    const start = reasoningStart;
    const messages = reasoning;
    reasoning = [];
    reasoningStart = null;
    if (endedAt === null && stretch.live) return;
    const measured =
      endedAt === null ? null : Math.max(0, Date.parse(endedAt) - Date.parse(thinkingFrom));
    const durationMs = measured !== null && Number.isFinite(measured) ? measured : null;
    push({
      kind: "thought",
      key: `thought:${start.id}`,
      at: start.createdAt,
      messages,
      durationMs,
    });
  };
  const flush = (at: string | null) => {
    flushReasoning(at);
    flushActivity();
  };

  let previous: TimelineEntry | null = null;
  for (const entry of stretch.entries) {
    if (
      previous !== null &&
      !(previous.kind === "message" && previous.message.role === "reasoning")
    ) {
      const end = timelineEntryEnd(previous);
      if (Date.parse(end) > Date.parse(lastEndAt)) lastEndAt = end;
    }
    previous = entry;
    // Words not placed yet split nothing: a block of thinking drawn around
    // them would have the note land between its halves once it is known. The
    // thinking before them ended where they began, though: it stays in the
    // chat while they are on their way.
    if (
      entry === input.answer ||
      entry === input.writing ||
      (entry.kind === "message" && input.earlierAnswers.includes(entry))
    ) {
      flushReasoning(entry.createdAt);
      continue;
    }
    // An approval asked and given is no line of its own: the composer asks it, and what it was for
    // is a line as it runs, or as it was declined.
    if (entry.kind === "work" && isApprovalLine(entry.entry)) continue;
    // The Mate's question tool: the question it asked and the person's answer
    // are lines of the chat, from its request to the person (below), so the
    // call itself is never a line of its own.
    if ((entry.kind === "work" || entry.kind === "generic-call") && isQuestionToolCall(entry.entry))
      continue;
    if (entry.kind === "message") {
      if (entry.message.role === "reasoning") {
        flushActivity();
        if (reasoningStart === null) {
          reasoningStart = entry;
          thinkingFrom =
            Date.parse(lastEndAt) < Date.parse(entry.createdAt) ? lastEndAt : entry.createdAt;
        }
        reasoning.push(entry.message);
        continue;
      }
      flush(entry.createdAt);
      // A provider's own words of its usage limit are its pause's to tell, in the person's time:
      // never a line of the work as well.
      if (!saysNothing(entry.message) && !input.limitTold.has(entry)) {
        push({
          kind: "note",
          key: `note:${entry.id}`,
          at: entry.createdAt,
          message: entry.message,
        });
      }
      continue;
    }
    if ((entry.kind === "work" || entry.kind === "generic-call") && isActivityWork(entry.entry)) {
      flushReasoning(entry.createdAt);
      activity.push(entry.entry);
      continue;
    }
    // A command's own task is the command's step: no line of its own.
    if (entry.kind === "work" && input.tracked.trackers.has(entry.entry.id)) continue;
    flush(entry.createdAt);
    switch (entry.kind) {
      case "operation": {
        const op = entry.operation;
        // The refusal row owns this answer. Its diagnostics go in the fix draft.
        if (op.changeRefused != null) break;
        const staleAt = staleOperationSince.get(op.key);
        if (op.kind === "browser") {
          // One an older batch left marked open joins where it went stale,
          // and stays there once the run is over.
          if (staleAt !== undefined) {
            joinCheck(op, staleAt);
            break;
          }
          // Taken now, it is the now line's; it joins where it ended.
          if (
            op.phase === "running" &&
            (stretch.live ||
              (runLive && op.returnedAt === undefined && input.batch.open.includes(entry)))
          )
            break;
          joinCheck(
            op,
            joinedAt(
              op.phase === "running" ? null : (op.settledAt ?? entry.createdAt),
              op.anchorAt,
            ),
          );
          break;
        }
        const incident = incidentsByKey.get(`incident:${op.key}`);
        if (incident !== undefined) {
          push({ kind: "incident", key: incident.key, at: incident.appearedAt, incident });
        }
        // What the Mate waits on stands in the live slot until its call
        // returns; one that runs on after (a stand-up's builds) is the band's,
        // and its line joins the record where its call returned.
        // Its call never returned: one an older batch left marked open joins
        // where it went stale, and stays there once the run is over.
        const unreturned =
          op.returnedAt === undefined && (op.phase === "running" || op.phase === "interrupted");
        if (unreturned && staleAt !== undefined) {
          push({
            kind: "operation",
            key: `operation:${op.key}`,
            at: staleAt,
            operation: op,
            noResult: runLive ? "stale" : "closed",
          });
          break;
        }
        if (
          runLive &&
          op.phase === "running" &&
          op.returnedAt === undefined &&
          (stretch.live || input.batch.open.includes(entry))
        ) {
          break;
        }
        // The run is over without it: no result.
        const closed = !runLive && unreturned;
        push({
          kind: "operation",
          key: `operation:${op.key}`,
          at: joinedAt(
            op.returnedAt ?? (op.phase === "running" ? null : (op.settledAt ?? entry.createdAt)),
            entry.createdAt,
          ),
          operation: op,
          ...(closed ? { noResult: "closed" as const } : {}),
        });
        break;
      }
      case "work": {
        const work = entry.entry;
        // What the Mate asked stands in its card, asked and answered, in its
        // own words; while it waits, the composer asks the person too.
        if (work.inputQuestions !== undefined && work.inputAnswers === undefined) {
          const questions = work.inputQuestions
            .map((question) => (question.question || question.header).trim())
            .filter((question) => question.length > 0);
          if (questions.length > 0) {
            const records = stretch.entries.map((candidate) =>
              candidate.kind !== "work"
                ? {}
                : {
                    requestId: candidate.entry.inputRequestId,
                    question: candidate.entry.inputQuestions?.[0]?.question,
                    answer:
                      candidate.entry.inputAnswers === undefined
                        ? undefined
                        : candidate.entry.inputAnswers
                            .map((given) => recommendedOption(given.answer).words)
                            .join(" · "),
                    answeredBy: candidate.entry.inputAnsweredBy,
                  },
            );
            const standing = askedQuestionStanding(
              records,
              stretch.entries.indexOf(entry),
              runLive,
            );
            if (work.inputRequestId !== undefined) askedHere.add(work.inputRequestId);
            push({
              kind: "question",
              key: `question:${entry.id}`,
              at: entry.createdAt,
              questions,
              askId: work.inputRequestId ?? entry.id,
              standing,
            });
          }
          break;
        }
        if (work.interruption !== undefined || work.sourceActivityKind === CHANGE_REFUSED_KIND) {
          break;
        } else if (work.crewSeam !== undefined) {
          // A session starting afresh is the engine's housekeeping: nothing to read.
          if (drawsNothing({ kind: "crew-seam", seam: work.crewSeam.seam })) break;
          push({
            kind: "crew-seam",
            key: `crew-seam:${entry.id}`,
            at: entry.createdAt,
            seam: work.crewSeam,
            words: work.label,
          });
        } else if (work.sourceActivityKind === "context-compaction") {
          // The engine condensing its context is its housekeeping: nothing to read.
          if (drawsNothing({ kind: "compacted" })) break;
          push({
            kind: "event",
            key: `event:${entry.id}`,
            at: entry.createdAt,
            event: { type: "compaction", label: work.label },
          });
        } else if (work.sourceActivityKind === "runtime.warning") {
          push({ kind: "warning", key: `warning:${entry.id}`, at: entry.createdAt, entry: work });
        } else if (isErrorEntry(entry)) {
          // Pauses and the run's terminal failure already stand outside the log.
          if (!isUsageLimitError(entry) && entry.id !== input.brokeOffEntryId) {
            push({ kind: "error", key: `error:${entry.id}`, at: entry.createdAt, entry: work });
          }
        } else if (work.inputAnswers !== undefined) {
          // A question's card says its answer once told; an answer to none drawn here stands as
          // the person's words.
          if (work.inputRequestId !== undefined && askedHere.has(work.inputRequestId)) break;
          push({
            kind: "person",
            key: `person:${entry.id}`,
            at: entry.createdAt,
            words: work.inputAnswers
              .map((given) => recommendedOption(given.answer).words)
              .join(" · "),
          });
        } else if (work.agentSpawn !== undefined) {
          push({ kind: "helpers", key: `helpers:${entry.id}`, at: entry.createdAt, entry: work });
        } else if (isTaskActivityKind(work.sourceActivityKind)) {
          // A task reporting back is a line where its result reached the run.
          // Its start is the call that launched it, and its progress the bars'.
          // A helper's row stands where it was spawned and takes each report
          // as it comes: its line is where it finished, and one that finished
          // after the run is what woke the next, never a line of this record.
          const finishedAt = work.updatedAt ?? entry.createdAt;
          // A task that names no call and ended while a command still runs
          // may be that command's own: it waits for the command to return,
          // so it never stands a moment as a line and then turns into a step.
          const commandStillRuns =
            runLive &&
            work.taskToolUseId === undefined &&
            stretch.entries.some(
              (candidate) =>
                candidate.kind === "work" &&
                candidate.entry.command !== undefined &&
                candidate.entry.toolLifecycleStatus === "inProgress" &&
                Date.parse(candidate.entry.startedAt ?? candidate.entry.createdAt) <=
                  Date.parse(finishedAt),
            );
          if (
            work.sourceActivityKind === "task.completed" &&
            !commandStillRuns &&
            (input.until === null || Date.parse(finishedAt) <= Date.parse(input.until))
          ) {
            push({ kind: "task", key: `task:${entry.id}`, at: finishedAt, entry: work });
          }
        } else {
          push({ kind: "call", key: `call:${entry.id}`, at: entry.createdAt, entry: work });
        }
        break;
      }
      case "change-notice":
        if (!drawsNotice(entry.event)) break;
        push({
          kind: "event",
          key: `event:${entry.id}`,
          at: entry.createdAt,
          event: { type: "change-notice", event: entry.event },
        });
        break;
      case "release-ended": {
        // Where production stands is never folded into a turn's work: its line stands after the
        // turn, as one no turn owns does.
        const line = {
          kind: "event",
          id: `event:${entry.id}`,
          createdAt: entry.createdAt,
          event: { type: "release", event: entry.event },
        } as const;
        rows.push(line);
        break;
      }
      case "proposed-plan":
        rows.push({
          kind: "proposed-plan",
          id: entry.id,
          createdAt: entry.createdAt,
          proposedPlan: entry.proposedPlan,
        });
        break;
      case "turn-plan":
        push({ kind: "plan", key: `plan:${entry.id}`, at: entry.createdAt, plan: entry.turnPlan });
        break;
      case "generic-call":
        push({ kind: "call", key: `call:${entry.id}`, at: entry.createdAt, entry: entry.entry });
        break;
    }
  }
  // A run's last thinking ended with the run; a live one's is still going.
  flush(stretch.live ? null : stretch.endedAt);
  if (input.pauseRow) rows.push(input.pauseRow);

  const items = placed
    .toSorted(
      (left, right) =>
        Date.parse(left.item.at) - Date.parse(right.item.at) || left.order - right.order,
    )
    .map(({ item }) => item);
  return { items, rows };
}

/** Whether a call returned elsewhere in the thread: `startOfAReturnedCall`'s read of `returned`. */
function returnedRead(entry: TimelineEntry, reading: BatchReading): boolean {
  return (
    (entry.kind === "work" || entry.kind === "generic-call") &&
    entry.entry.toolCallId !== undefined &&
    reading.returned.has(entry.entry.toolCallId)
  );
}

/** Everything `stretchBatch` reads of a run: its entries, and the thread's word on their calls. */
export function batchReads(
  entries: ReadonlyArray<TimelineEntry>,
  reading: BatchReading,
): ReadonlyArray<unknown> {
  const reads: unknown[] = [reading.byTiming, entries.length];
  for (const entry of entries) reads.push(entry, returnedRead(entry, reading));
  return reads;
}

/**
 * Everything `stretchRecord` reads, its pause row aside: the stretch's own
 * entries and clock, the run's, and what the thread says of each of its calls
 * — the commands tracking them, the tasks' and the saved outputs' words, the
 * calls returned elsewhere, the batch. A read added to `stretchRecord` is
 * added here, or a settled run keeps a stale line.
 */
export function recordReads(input: {
  stretch: Stretch;
  answer: MessageEntry | null;
  limitTold: ReadonlySet<object>;
  earlierAnswers: ReadonlyArray<MessageEntry>;
  writing: MessageEntry | null;
  brokeOffEntryId: string | null;
  tracked: TrackedCommands;
  until: string | null;
  reading: BatchReading;
  batch: LiveBatch<BatchEntry>;
}): ReadonlyArray<unknown> {
  const { stretch, tracked } = input;
  const reads: unknown[] = [
    stretch.live,
    stretch.startedAt,
    stretch.endedAt,
    input.answer,
    ...input.limitTold,
    ...input.earlierAnswers,
    input.writing,
    input.brokeOffEntryId,
    input.until,
    input.batch,
    tracked.liveJobs ?? null,
    stretch.entries.length,
  ];
  for (const entry of stretch.entries) {
    reads.push(entry);
    if (entry.kind !== "work" && entry.kind !== "generic-call") continue;
    reads.push(returnedRead(entry, input.reading), ...trackedReadsOf(entry.entry, tracked));
  }
  return reads;
}

/**
 * What a closed card keeps of its folded work (R5): each message the person sent into its run, in
 * order, and the Mate's words that answered it (its next words before their next message), so a
 * question asked while it worked never folds away with its answer. A message the agent moved to
 * its own task is left out, since it stands where it runs.
 */
export function joinedOf(items: ReadonlyArray<RecordItem>): ReadonlyArray<RecordItem> {
  const kept: RecordItem[] = [];
  let asked = false;
  for (const item of items) {
    if (
      item.kind === "person" &&
      item.into !== undefined &&
      item.message !== undefined &&
      item.message.movedBehind !== true
    ) {
      kept.push(item);
      asked = true;
    } else if (asked && item.kind === "note") {
      kept.push(item);
      asked = false;
    }
  }
  return kept;
}

/** Where a card waited for the usage limit, in its record. */
const waitedItem = (item: RecordItem) => item.kind === "event" && item.event.type === "waited";

/** Finish the structural card once, before browser occupancy, folds and motion. */
export function assembleRecordCard(input: {
  items: ReadonlyArray<RecordItem>;
  now: TurnHeaderActivity | null;
  answering: boolean;
  outcome: OutcomeModel | null;
  paging?: EngineCardPaging | null;
  compacting?: boolean;
  liveLines?: ReadonlyMap<string, boolean>;
}) {
  const paging = input.paging ?? null;
  const drawn = selectChatItems(heldLines(input.items, paging), input.liveLines);
  // A wait for the usage limit alone is no work to open: the row where it went on says it.
  const chatItems = drawn.every(({ item }) => waitedItem(item)) ? [] : drawn;
  return {
    chatItems,
    paging,
    hasWork: (paging?.hasWork ?? false) || chatItems.length > 0,
    joined: joinedOf(input.items),
    outcome: withPagedEffort(input.outcome, paging),
    slot: {
      ...slotModelOf({
        now: input.now,
        answering: input.answering,
        compacting: input.compacting ?? false,
        items: input.items,
        ...(input.liveLines === undefined ? {} : { liveLines: input.liveLines }),
      }),
      // Dwell admits finished lines too; a wordless thought must never occupy it.
      record: input.items.filter((item) => chatItemHasLine(item, input.liveLines)),
    },
  };
}
