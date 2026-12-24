import { headedTask } from "./chapters.logic";
import type { MessagesTimelineRow, RowGap } from "./row";

export function isPersonRow(row: MessagesTimelineRow): boolean {
  return (row.kind === "message" && row.message.role === "user") || row.kind === "queued-message";
}

/** A person's message with a line of its standing under its bubble. */
function linedUnder(row: MessagesTimelineRow): boolean {
  return (
    row.kind === "message" &&
    (row.receipt === "queued" ||
      row.receipt === "held" ||
      row.receipt === "unconfirmed" ||
      row.receipt === "stopped")
  );
}

function closesTurn(row: MessagesTimelineRow): boolean {
  return (row.kind === "message" && row.message.role === "assistant") || row.kind === "outcome";
}

/** The Mate talking to the person: its line of copy and time keeps room under it already. */
export function isMateProse(row: MessagesTimelineRow): boolean {
  return row.kind === "message" && row.message.role === "assistant";
}

/** Words whose copy line ends them: no work card stands between it and the row under them. */
function endsInCopyLine(row: MessagesTimelineRow): boolean {
  return isMateProse(row) && !(row.kind === "message" && (row.report?.cards?.length ?? 0) > 0);
}

/**
 * What stands where the person's message would, opening a run nobody typed:
 * a command, a resume, the task handed to a crewmate, the crew's report, what woke the Mate
 * (`woke:` — background work no run owns is a line of its own, not an opener).
 */
/** Something opened in the conversation: a task's heading, the person's words, or a run's start. */
export function opens(row: MessagesTimelineRow): boolean {
  return headedTask(row) !== null || isPersonRow(row) || opensRun(row);
}

export function opensRun(row: MessagesTimelineRow): boolean {
  return (
    (row.kind === "background" && row.id.startsWith("woke:")) ||
    row.kind === "crew-card" ||
    row.kind === "task-message" ||
    row.kind === "mate-message" ||
    row.kind === "panel-message" ||
    row.kind === "task-ask" ||
    (row.kind === "event" &&
      (row.event.type === "command" ||
        row.event.type === "resumed" ||
        row.event.type === "crew-report"))
  );
}

/** The room that opens a new turn under `previous`: after an answer, its copy line is part of it. */
/** A line of the project's flow: what happened to a change (accepted, asked, merged, dropped). */
function isChangeNotice(row: MessagesTimelineRow): boolean {
  return row.kind === "event" && row.event.type === "change-notice";
}

/** A crew's line saying what became of a task: its work went in, or closed with nothing to add. */
function isTaskOutcome(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && (row.seam.seam === "landed" || row.seam.seam === "closed");
}

/** A save's note drawn as a rule across the column (`foldCrewNotes` leaves it where no date is near). */
export function isCrewRule(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && row.seam.seam === "saved";
}

function turnAfter(previous: MessagesTimelineRow): RowGap {
  return endsInCopyLine(previous) ? "turn-after-words" : "turn";
}

/** Where a crewmate's conversation went on in a new session (engine `session-rotated`). */
export function isRestartRow(row: MessagesTimelineRow): boolean {
  return row.kind === "crew-seam" && row.seam.seam === "stint";
}

export function rowGap(
  previous: MessagesTimelineRow | undefined,
  row: MessagesTimelineRow,
): RowGap {
  if (previous === undefined) return "none";
  // The lead's hand-out is the lead's turn: what follows it opens the next one.
  if (previous.kind === "crew-card" && previous.handOut === true)
    return row.kind === "record" || row.kind === "work-line" ? "run" : "turn";
  // A task waiting its turn hangs under the work before it, as the next to start.
  if (row.kind === "up-next") return "folded";
  // A crew's run is a card of its own, a turn's air from the work over it; right under its task's
  // heading it hugs the heading, as the Mate's own card does.
  if (row.kind === "crew-run")
    return previous.kind === "task-ask" || previous.kind === "board-request"
      ? "chapter-run"
      : turnAfter(previous);
  // What runs alongside hangs from the record; the record starts its card,
  // as a run's line with no chat does.
  if (row.kind === "working") return "tight";
  // A restart heads the turn under it as an event does: under the day's line it is a part of
  // what that line dates, never a second seam a turn's air away from it.
  if (isRestartRow(row) && previous.kind === "seam") return "part";
  // A save's note that found no dated line to stand on is a rule of its own: a seam.
  const rule = row.kind === "seam" || isCrewRule(row);
  const underRule = previous.kind === "seam" || isCrewRule(previous);
  // A crew's other lines (its conversation began anew, unsaved work was kept, what became of a
  // task whose answer is out of reach) stand together: under a rule they are a part of what it
  // opens, under another such line the next line of the group, under the answer they follow from
  // in its copy line's room. A turn's air over each one left every line adrift on its own.
  if (row.kind === "crew-seam" && !rule) {
    if (underRule) return "part";
    if (previous.kind === "crew-seam") return "line";
    if (isTaskOutcome(row) && closesTurn(previous))
      return endsInCopyLine(previous) ? "none" : "part";
    return turnAfter(previous);
  }
  // A seam opens the turn under it: a turn's air above it, a part's under it.
  if (rule) return underRule ? "turn-seam" : turnAfter(previous);
  // What follows a rule is a part of what the rule opens. A crew's event line is no rule: a
  // task's heading after it keeps its chapter's air, as after any event.
  if (previous.kind === "seam") return isMateProse(row) ? "part-words" : "part";
  if (previous.kind === "crew-seam" && row.kind !== "crew-card")
    return isMateProse(row) ? "part-words" : "part";
  if (isPersonRow(row)) {
    // A message's line under its bubble (queued, held, not confirmed) hugs that bubble: the next
    // message keeps a line's room from it, or it reads as that line's.
    if (isPersonRow(previous)) return linedUnder(previous) ? "line" : "tight";
    // A message waiting to be sent goes into the run on screen, and what the
    // person said into a run nobody typed is that run's: parts of its turn.
    if (opensRun(previous) || (row.kind === "queued-message" && !isMateProse(previous)))
      return "part";
    return turnAfter(previous);
  }
  // The answer is the turn's last part: under its Mate's name line, or the words it answers.
  if (isMateProse(row)) {
    if (isMateProse(previous)) return "block";
    // A finished run's result, or what it sent to the background, stands under its Mate's name
    // line: the words follow as under the line itself, which already named their Mate (an opened
    // card keeps its room under its own edge, `TimelineRowFrame`).
    return previous.kind === "record" ||
      previous.kind === "work-line" ||
      previous.kind === "outcome" ||
      previous.kind === "background"
      ? "speaker-words"
      : "part-words";
  }
  if (row.kind === "record" || row.kind === "work-line") {
    // The card under the words that started its run is a part of their turn;
    // a run nobody wrote to start opens a turn of its own.
    // A task's heading hugs the work under it: the card starts close under the heading's line.
    if (previous.kind === "task-ask" || previous.kind === "crew-card") return "chapter-run";
    if (isPersonRow(previous) || opensRun(previous)) return "speaker";
    return endsInCopyLine(previous) ? "run-after-words" : "run";
  }
  // Another Mate's answer to this Mate's message folds into the turn that asked it.
  if (
    row.kind === "mate-message" &&
    row.item.kind === "answer" &&
    row.item.inReplyTo !== undefined &&
    isMateProse(previous)
  )
    return endsInCopyLine(previous) ? "turn-after-words-folded" : "part";
  // A task's chapter opens with the same air over its heading whatever ends the chapter before:
  // under words, their copy line is part of it; under a change's card no line stands.
  if (row.kind === "task-ask" || row.kind === "crew-card")
    return endsInCopyLine(previous) ? "chapter-words" : "chapter";
  if (opensRun(row)) return isPersonRow(previous) ? "part" : turnAfter(previous);
  // The work a turn began stands under it, as a change's card stands under its answer.
  if (row.kind === "draftless-work" || row.kind === "builder-piece") return "part";
  // A page the Mate published is a part of its turn, as its answer under it is.
  if (row.kind === "page") return previous.kind === "page" ? "block" : "part";
  // A change HQ refused, said under the answer, is that turn's: the words' copy line is its room,
  // and under the work's card it is a part of its own.
  if (row.kind === "event" && row.id.startsWith("refused:") && isMateProse(previous))
    return endsInCopyLine(previous) ? "none" : "part";
  // What happened to a task's run with no words (it never started) stands where its words would.
  if (row.kind === "event" && (previous.kind === "task-ask" || previous.kind === "crew-card"))
    return "part";
  // What happened to a change (accepted, merged, dropped) follows from the turn above it, so it
  // stands under that turn: in the copy line's room under words, a part's room under anything
  // else, and a line from the step before it. A turn's room on both sides left one grey line
  // adrift between two turns; what opens the next turn keeps its turn's room under it.
  if (isChangeNotice(row)) {
    if (isChangeNotice(previous)) return "line";
    return endsInCopyLine(previous) ? "none" : "part";
  }
  // Something that happened outside the turn before it (a change landing, a release, a command,
  // a failure of the next run) stands a turn's room from it, as anything that opens a turn does.
  if (row.kind === "event") return turnAfter(previous);
  if (closesTurn(previous)) return row.kind === "outcome" ? "line" : "block";
  // The result hangs from its heading or its record: they read as one.
  if (row.kind === "outcome" && (previous.kind === "work-line" || previous.kind === "record"))
    return "tight";
  return "line";
}
