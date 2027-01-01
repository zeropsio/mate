import { HISTORY_CUT_KIND } from "@t3tools/client-runtime/data";
import { batchesByTiming } from "@t3tools/shared/liveBatch";
import { trackCommands } from "~/zerops/runSteps/steps";
import type { TimelineEntry, WorkLogEntry } from "../../session-logic";
import {
  type MessageEntry,
  deriveConversationStructure,
  timelineEntryEnd,
  drawsNotice,
} from "./conversation.logic";
import { placeAttached } from "./timelineRows/attached.logic";
import { backgroundRunSummary } from "./timelineRows/backgroundRows.logic";
import { forgetUnused } from "./timelineRows/cache";
import { dropFolded } from "./timelineRows/folds.logic";
import type { TimelineRowsInput } from "./timelineRows/input";
import { isLooseActivity, looseRow } from "./timelineRows/loose.logic";
import { pausesOf } from "./timelineRows/pauses.logic";
import { taskBriefsOf, personRowsOf } from "./timelineRows/personRows.logic";
import { crewErrands } from "./timelineRows/errands.logic";
import { placedRows } from "./timelineRows/placed.logic";
import { batchReadingOf } from "./timelineRows/record.logic";
import { draftsSettledBy, changeRefusalRow } from "./timelineRows/refusals.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { seamWriter } from "./timelineRows/seams.logic";
import { pushTail } from "./timelineRows/tail.logic";
import { turnWriter } from "./timelineRows/turns.logic";

/**
 * The conversation's rows, in the order they are drawn: each turn (`turnWriter`), what no turn owns
 * (`looseRow`), what other parts made in it (`placeAttached`) and its end (`pushTail`); then what
 * two rows say is folded (`dropFolded`) and each row takes its place by its neighbours
 * (`placedRows`). What each kind of row is stands in `./timelineRows`.
 */
export function deriveMessagesTimelineRows(input: TimelineRowsInput): MessagesTimelineRow[] {
  // Where the history import cut: a line at the conversation's top, never a step of the run it
  // was recorded in.
  const cut = input.timelineEntries.find(
    (entry) => entry.kind === "work" && entry.entry.sourceActivityKind === HISTORY_CUT_KIND,
  );
  // A task's brief still waiting for its turn has no place in the story yet (`personStoryAt`): it
  // stands under the working turn as the task next, after everything the turn drew, until its run
  // takes it. The person's own waiting words stand under the working card, the next turn's opener; and so does a brief a usage limit holds, under the pause that holds it.
  const waits = (entry: TimelineEntry): entry is MessageEntry =>
    entry.kind === "message" &&
    entry.message.queued === true &&
    entry.message.role === "user" &&
    entry.message.task !== undefined &&
    input.limit?.kind !== "limited";
  const waiting = input.timelineEntries.filter(waits);
  const entries = input.timelineEntries.filter((entry) => entry !== cut && !waits(entry));
  const drafts = draftsSettledBy(entries);
  const cache = input.cache;
  if (cache !== undefined) cache.generation += 1;
  const reading = batchReadingOf(entries, { byTiming: batchesByTiming(input.provider) });
  const structure = deriveConversationStructure({
    timelineEntries: entries,
    runCards: input.runCards,
    latestTurn: input.latestTurn ?? null,
    runningTurnId: input.runningTurnId ?? null,
    isWorking: input.isWorking,
    activeTurnStartedAt: input.activeTurnStartedAt,
    provider: input.provider,
    ...(input.nowMs === undefined ? {} : { nowMs: input.nowMs }),
  });
  const turnByKey = new Map(structure.turns.map((turn) => [turn.key, turn]));
  // Which tasks are the commands they track: a command's words, and no row of their own.
  const tracked = {
    ...trackCommands(
      entries.flatMap((entry) =>
        entry.kind === "work" || entry.kind === "generic-call" ? [entry.entry] : [],
      ),
    ),
    liveJobs: input.liveJobs ?? null,
  };

  const pauses = pausesOf(structure.turns, input);
  const rows: MessagesTimelineRow[] =
    cut?.kind === "work"
      ? [
          {
            kind: "seam",
            id: "seam:cut",
            createdAt: cut.createdAt,
            seam: "cut",
            words: cut.entry.label,
          },
        ]
      : [];
  const seams = seamWriter(rows, input);
  const briefs = taskBriefsOf(entries, input);
  const personRow = personRowsOf(input, entries, structure, briefs, pauses);
  const emitted = new Set<string>();
  // Each stretch's card, as the rows it drew: its line first.
  const cardRanges: Array<readonly [start: number, end: number]> = [];
  const emitTurn = turnWriter({
    input,
    entries,
    structure,
    rows,
    cardRanges,
    seams,
    briefs,
    pauses,
    personRow,
    reading,
    tracked,
    drafts,
  });
  const loose = (index: number) => isLooseActivity(index, entries, structure, tracked);
  const refusalOf = (entry: TimelineEntry) =>
    changeRefusalRow(entry, input.mate, drafts, input.appId);
  // A settled card the page holds nothing of yet (its lines page in as it opens) has no entry to
  // stand at: it stands after the card before it in its runs' order (the run-card oracle: a wake
  // that only ran commands lost its card on a reload, and with it the word of what woke it).
  const unheld = structure.turns.filter(
    (turn) => !turn.live && turn.span.openerIndex === null && turn.span.entryIndexes.length === 0,
  );
  const emitUnheldBefore = (index: number) => {
    while (unheld.length > 0) {
      const next = unheld[0]!;
      if (next.span.at >= index) return;
      unheld.shift();
      if (emitted.has(next.key)) continue;
      emitted.add(next.key);
      emitTurn(next);
    }
  };
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    emitUnheldBefore(index);
    if (loose(index)) {
      // A run of background work no turn owns: one line, its tasks one click away.
      const run: WorkLogEntry[] = [];
      let cursor = index;
      while (loose(cursor)) {
        run.push((entries[cursor] as Extract<TimelineEntry, { kind: "work" }>).entry);
        cursor += 1;
      }
      seams.before(entry.createdAt, entry.id);
      rows.push({
        kind: "background",
        id: `background:${entry.id}`,
        createdAt: entry.createdAt,
        entries: run,
        ...backgroundRunSummary(run),
      });
      seams.ended(timelineEntryEnd(entries[cursor - 1]!));
      index = cursor - 1;
      continue;
    }
    if (structure.looseIndexes.has(index)) {
      // A command's own task, reporting after its turn: its card tells it (`jobs:`).
      if (
        (entry.kind === "work" || entry.kind === "generic-call") &&
        tracked.trackers.has(entry.entry.id)
      ) {
        continue;
      }
      // A notice the conversation doesn't draw marks no time either.
      if (entry.kind === "change-notice" && !drawsNotice(entry.event)) continue;
      seams.before(
        entry.createdAt,
        entry.id,
        entry.kind === "change-notice" || entry.kind === "release-ended",
      );
      const row = looseRow(entry, index, refusalOf, personRow);
      if (row !== null) rows.push(row);
      seams.ended(timelineEntryEnd(entry));
      continue;
    }
    const stretch = structure.stretchByIndex.get(index);
    if (stretch === undefined) continue;
    const turn = turnByKey.get(stretch.turnKey)!;
    if (emitted.has(turn.key)) continue;
    emitted.add(turn.key);
    emitTurn(turn);
  }
  emitUnheldBefore(Infinity);
  // A live turn that has drawn nothing yet — one a finished background task
  // woke, before its first words — is the conversation's bottom all the same.
  for (const turn of structure.turns) {
    if (!turn.live || emitted.has(turn.key)) continue;
    emitted.add(turn.key);
    emitTurn(turn);
  }
  placeAttached(
    rows,
    cardRanges,
    [
      ...(input.crewRuns ?? []).map((run) => ({
        row: {
          kind: "crew-run" as const,
          id: `crew-run:${run.runId}`,
          createdAt: run.startedAt,
          run,
        },
        itemId: run.itemId,
        taskId: run.taskId,
        live: run.live,
        changedAt: run.landedAt,
      })),
      ...(input.boardPuts ?? []).map((put) => ({
        row: {
          kind: "board-put" as const,
          id: `board-put:${put.taskId}`,
          createdAt: put.createdAt,
          taskId: put.taskId,
        },
        itemId: put.itemId,
        taskId: null,
      })),
    ],
    (input.earlierFrom ?? null) === null,
    // An engine item's id is its run's and its ordinal (`${run}/i/${n}`): the card holding that run.
    (itemId) =>
      Object.entries(input.runCards).find(([, card]) =>
        card.runs.some((each) => itemId.startsWith(`${String(each.id)}/i/`)),
      )?.[0] ?? null,
  );

  pushTail(rows, input, entries, structure, waiting, personRow);
  dropFolded(rows, cardRanges);
  const placed = placedRows(rows, cardRanges, input);
  if (cache !== undefined) forgetUnused(cache);
  // What a crewmate asks its lead is the lead's own work, read whole in its conversation.
  return input.crewmate === true ? placed : crewErrands(placed);
}
