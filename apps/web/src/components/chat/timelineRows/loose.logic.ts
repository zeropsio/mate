import { drawsNothing } from "~/lib/conversationGrammar";
import type { TrackedCommands } from "~/zerops/runSteps/steps";
import type { TimelineEntry } from "../../../session-logic";
import { type ConversationStructure, isUserMessageEntry, drawsNotice } from "../conversation.logic";
import { isTaskActivityKind } from "./backgroundRows.logic";
import { crewSeamRow } from "./crewRows.logic";
import { personRowsOf } from "./personRows.logic";
import { isErrorEntry } from "./record.logic";
import type { MessagesTimelineRowBody, MessagesTimelineRow } from "./row";

/** Whether an entry no turn owns is background activity, gathered on one line with its neighbours. */
export function isLooseActivity(
  index: number,
  entries: ReadonlyArray<TimelineEntry>,
  structure: ConversationStructure,
  tracked: TrackedCommands,
): boolean {
  // Work no turn owns — background tasks finishing after their turn ended —
  // is gathered, a task that failed included, unless it is something to show
  // on its own: an error that stopped the Mate, an answer, a compaction.

  const candidate = entries[index];
  return (
    candidate !== undefined &&
    structure.looseIndexes.has(index) &&
    (candidate.kind === "work" || candidate.kind === "generic-call") &&
    (candidate.entry.tone !== "error" || isTaskActivityKind(candidate.entry.sourceActivityKind)) &&
    candidate.entry.questionAnswer === undefined &&
    candidate.entry.sourceActivityKind !== "context-compaction" &&
    candidate.entry.crewSeam === undefined &&
    // A command's own task is told on its command's card (`jobs:`), never loose.
    !tracked.trackers.has(candidate.entry.id)
  );
}

/** An entry no turn owns, drawn as what it is; none for one that says nothing here. */
export function looseRow(
  entry: TimelineEntry,
  index: number,
  refusalOf: (entry: TimelineEntry) => MessagesTimelineRowBody | null,
  personRow: ReturnType<typeof personRowsOf>,
): MessagesTimelineRow | null {
  const refusal = refusalOf(entry);
  if (refusal !== null) {
    return refusal;
  } else if (isUserMessageEntry(entry)) {
    return personRow(entry, index, false);
  } else if (entry.kind === "message" && entry.message.role === "assistant") {
    // A message no turn owns (a notice from before turns were recorded): the Mate's words all the same.
    return {
      kind: "message",
      id: entry.id,
      createdAt: entry.createdAt,
      message: entry.message,
      receipt: null,
      aside: false,
      imageOnly: false,
      showAssistantMeta: !entry.message.streaming,
    };
  } else if (entry.kind === "change-notice" && drawsNotice(entry.event)) {
    return {
      kind: "event",
      id: `event:${entry.id}`,
      createdAt: entry.createdAt,
      event: { type: "change-notice", event: entry.event },
    };
  } else if (entry.kind === "release-ended") {
    return {
      kind: "event",
      id: `event:${entry.id}`,
      createdAt: entry.createdAt,
      event: { type: "release", event: entry.event },
    };
  } else if (entry.kind === "work" && entry.entry.crewSeam !== undefined) {
    return drawsNothing({ kind: "crew-seam", seam: entry.entry.crewSeam.seam })
      ? null
      : crewSeamRow(entry.id, entry.entry, entry.entry.crewSeam);
  } else if (entry.kind === "work" && isErrorEntry(entry)) {
    return { kind: "error", id: entry.id, createdAt: entry.createdAt, entry: entry.entry };
  } else if (entry.kind === "operation" && entry.operation.changeRefused == null) {
    // An operation no turn owns has no line to open: its card is all there is.
    return {
      kind: "operation",
      id: `card:${entry.operation.key}`,
      createdAt: entry.createdAt,
      operation: entry.operation,
    };
  } else if (entry.kind === "proposed-plan") {
    return {
      kind: "proposed-plan",
      id: entry.id,
      createdAt: entry.createdAt,
      proposedPlan: entry.proposedPlan,
    };
  } else if (entry.kind === "work" || entry.kind === "generic-call") {
    return {
      kind: "work",
      id: entry.id,
      createdAt: entry.createdAt,
      groupedEntries: [entry.entry],
      isExpandedToolGroupEntry: false,
    };
  }
  return null;
}
