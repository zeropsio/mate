import type { CrewTakeRefused, MateTaskSource } from "@t3tools/contracts";
import { changeRoutePath } from "@t3tools/shared/hqChanges";
import { panelSenderOf } from "~/lib/conversationGrammar";
import type { TimelineEntry } from "../../../session-logic";
import { isImageAttachment } from "../../../types";
import { crewReportOf } from "../../ask/crewRunAsk.logic";
import { noticeMoot } from "../../zerops/MateMessageRow.logic";
import { taskAskHeads } from "../../zerops/taskChapter.logic";
import {
  type ConversationStructure,
  type MessageEntry,
  crewCardOf,
  isResumePrompt,
  readSlashCommand,
  messageReceipt,
  isImageOnlyPlaceholder,
} from "../conversation.logic";
import type { TimelineRowsInput } from "./input";
import type { TurnPauses } from "./pauses.logic";
import type { PersonInto, MessagesTimelineRow } from "./row";

/**
 * A message's delivery in its run's card (R3), from the engine's record of when the agent's model
 * took it, never from what the run did after it: none for one still queued (it stands after the
 * card); taken at that time; else held by the running step while the turn lives, and only sent
 * once it ended untold (an agent that reports no pickup says no more than that).
 */
export function sentInto(
  message: {
    readonly queued?: boolean | undefined;
    readonly takenAt?: string | undefined;
    readonly notDelivered?:
      | {
          readonly state: "refused" | "unknown" | "crew" | "dropped";
          readonly why?: string | undefined;
        }
      | undefined;
    readonly pickupUnreported?: boolean | undefined;
  },
  live: boolean,
): PersonInto | null {
  if (message.queued === true) return null;
  // Refused or of unknown arrival: it says so, never that the agent reads it.
  const not = message.notDelivered;
  if (not?.state === "crew" || not?.state === "dropped") return { kind: not.state };
  if (not !== undefined)
    return not.why === undefined ? { kind: not.state } : { kind: not.state, why: not.why };
  if (message.takenAt !== undefined) return { kind: "taken", at: message.takenAt };
  // Only an agent that reports taking a message may be waited on for it.
  return live && message.pickupUnreported !== true ? { kind: "waiting" } : { kind: "sent" };
}

/** The tasks' briefs in the conversation: which messages are them, and where each task came from. */
export interface TaskBriefs {
  readonly briefIds: ReadonlySet<string>;
  readonly briefTasks: ReadonlyMap<string | null, MateTaskSource>;
  /** Why the crew a task's Take named did not take it, by the task's id. */
  readonly crewRefusals: ReadonlyMap<string | null, CrewTakeRefused>;
  readonly askHeads: ReturnType<typeof taskAskHeads>;
}

export function taskBriefsOf(
  entries: ReadonlyArray<TimelineEntry>,
  input: Pick<TimelineRowsInput, "boardAsks">,
): TaskBriefs {
  // A task's first message is its brief, never drawn: its turn opens with the task's card instead
  // — where it came from, its title, and what its asker wrote (none where the ask had no more
  // text, or its Mate came before asks were kept). An automated Mate works every task in its one
  // conversation, so a card stands at each task's start; a brief sent again for a task already
  // drawn (a task put back in line and taken again) draws nothing. A brief with no task's id is
  // of the conversation's own task, an older server's. A brief still queued behind another task's
  // turn has not started its own: it is the pending message any queued message is, and its card
  // stands at its turn once it is delivered.
  const briefIds = new Set<string>();
  // Each task's source, by HQ's id of it: where what is said of it after came from.
  const briefTasks = new Map<string | null, MateTaskSource>();
  const crewRefusals = new Map<string | null, CrewTakeRefused>();
  for (const entry of entries) {
    if (entry.kind !== "message" || entry.message.task === undefined) continue;
    if (entry.message.queued === true) continue;
    const taskId = entry.message.taskId ?? null;
    // The newest take's answer: an earlier take's crew says nothing of who works on it now.
    if (entry.message.crewRefused === undefined) crewRefusals.delete(taskId);
    else crewRefusals.set(taskId, entry.message.crewRefused);
    if (briefTasks.has(taskId)) continue;
    briefTasks.set(taskId, entry.message.task);
    briefIds.add(entry.id);
  }
  // A task proposed here and taken here is headed by its proposal's card: its brief draws no row.
  const askHeads = taskAskHeads(input.boardAsks ?? [], [...briefTasks.keys()]);
  return { briefIds, briefTasks, crewRefusals, askHeads };
}

/** Draws a message sent to the Mate as what it is: a person's words, a task, a Mate's, a crew's. */
export function personRowsOf(
  input: Pick<TimelineRowsInput, "timelineEntries" | "limit">,
  entries: ReadonlyArray<TimelineEntry>,
  structure: ConversationStructure,
  { briefIds, briefTasks, crewRefusals, askHeads }: TaskBriefs,
  { resumesToldByPause }: TurnPauses,
) {
  // One row per Mate's message: an earlier send of it the conversation took back draws none.
  const lastOfMateMessage = new Map<string, string>();
  const endedChanges = new Set<string>();
  for (const entry of input.timelineEntries) {
    if (entry.kind === "change-notice") {
      const { changeRef, phraseKey } = entry.event;
      if (phraseKey === "merged" || phraseKey === "dropped") {
        endedChanges.add(changeRoutePath(changeRef.appId, changeRef.number));
      }
    }
    const fromMate = entry.kind === "message" ? entry.message.mateMessage : undefined;
    if (fromMate !== undefined) lastOfMateMessage.set(fromMate.id, entry.id);
  }
  const personRow = (
    entry: MessageEntry,
    index: number,
    aside: boolean,
  ): MessagesTimelineRow | null => {
    const { task: source, taskAsk, taskId } = entry.message;
    if (source !== undefined && entry.message.queued !== true) {
      const crewRefused = crewRefusals.get(taskId ?? null);
      return !briefIds.has(entry.id) || (taskId != null && askHeads.has(taskId))
        ? null
        : {
            kind: "task-ask",
            id: entry.id,
            createdAt: entry.createdAt,
            source,
            text: taskAsk ?? "",
            taskId: taskId ?? null,
            images: (entry.message.attachments ?? []).filter(isImageAttachment),
            ...(crewRefused === undefined ? {} : { crewRefused }),
          };
    }
    // A request a panel sent stands as that request, never as the person's own words.
    if (entry.message.fromPanel === true) {
      const { name, words } = panelSenderOf(entry.message.text);
      return {
        kind: "panel-message",
        id: entry.id,
        createdAt: entry.createdAt,
        name,
        by: entry.message.by ?? null,
        text: words,
      };
    }
    const fromMate = entry.message.mateMessage;
    if (fromMate !== undefined) {
      if (lastOfMateMessage.get(fromMate.id) !== entry.id) return null;
      // Settled before its Mate was told: no row, not an empty one that keeps its gap.
      if (fromMate.kind === "notice" && noticeMoot(fromMate.about, fromMate.settled)) return null;
      // The change ended: its box says how, and the repair it asked for is moot.
      if (
        fromMate.kind === "notice" &&
        ("conflict" in fromMate.about || "refused" in fromMate.about)
      ) {
        const { appId, number } = fromMate.about;
        if (endedChanges.has(changeRoutePath(appId, number))) return null;
      }
      return {
        kind: "mate-message",
        id: entry.id,
        createdAt: entry.createdAt,
        item: fromMate,
        text: entry.message.text,
      };
    }
    const heard = entry.message.taskMessage;
    if (heard !== undefined) {
      const taskId = entry.message.taskId ?? null;
      return {
        kind: "task-message",
        id: entry.id,
        createdAt: entry.createdAt,
        message: heard,
        taskId,
        source: briefTasks.get(taskId) ?? null,
      };
    }
    const task = crewCardOf(entry.message);
    if (task !== null) {
      const turnId = entry.message.turnId;
      return {
        kind: "crew-card",
        id: entry.id,
        createdAt: entry.createdAt,
        task,
        ...(turnId === null ? {} : { turnId }),
      };
    }
    if (isResumePrompt(entry.message.text)) {
      if (resumesToldByPause.has(entry.id)) return null;
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        event: { type: "resumed" },
      };
    }
    const report = crewReportOf(entry.message.text);
    if (report !== null) {
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        event: { type: "crew-report", text: report },
      };
    }
    const command = readSlashCommand(entry.message.text);
    if (command !== null && (entry.message.attachments?.length ?? 0) === 0) {
      const stretch = structure.stretchByIndex.get(index);
      return {
        kind: "event",
        id: entry.id,
        createdAt: entry.createdAt,
        // A command no turn owns ran without one and is over.
        event: {
          type: "command",
          command,
          done:
            stretch === undefined ||
            !stretch.live ||
            stretch.entries.some(
              (candidate) =>
                candidate.kind === "work" &&
                candidate.entry.sourceActivityKind === "context-compaction",
            ),
        },
      };
    }
    return {
      kind: "message",
      id: entry.id,
      createdAt: entry.createdAt,
      message: entry.message,
      // What the engine says it waits for comes first; an older one names none, and a message it
      // queued while the limit holds goes when the limit resets.
      // Steered into a turn the person stopped before the Mate read it: never read, said so.
      receipt:
        entry.message.stoppedUnread !== undefined
          ? "stopped"
          : entry.message.unconfirmed === true
            ? "unconfirmed"
            : entry.message.sending === true
              ? "sending"
              : entry.message.waitsFor !== undefined
                ? entry.message.waitsFor.on === "limit"
                  ? "held"
                  : "queued"
                : entry.message.queued === true && input.limit?.kind === "limited"
                  ? "held"
                  : messageReceipt(entry.message, structure, index),
      aside,
      imageOnly: isImageOnlyPlaceholder(entry.message.text),
      showAssistantMeta: false,
    };
  };

  return personRow;
}
