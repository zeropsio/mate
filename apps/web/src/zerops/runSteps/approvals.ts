/**
 * A call its agent has to be allowed, as its run's card says it: the asking and the answer are no
 * lines of their own, and what waits to be allowed runs nothing yet.
 */
import type { WorkLogEntry } from "~/session-logic";
import { stepOf, type TrackedCommands, type WorkStep } from "./steps";

/** An approval asked of the person, or their answer to it. */
export function isApprovalLine(entry: WorkLogEntry): boolean {
  return (
    entry.sourceActivityKind === "approval.requested" ||
    entry.sourceActivityKind === "approval.resolved"
  );
}

/** What an approval asks to do, as the call it becomes: a command by its own words. */
export function askedStep(asked: WorkLogEntry, named: string, tracked: TrackedCommands): WorkStep {
  return stepOf(
    {
      ...asked,
      toolLifecycleStatus: "inProgress",
      ...(asked.requestKind === "command" ? { command: named } : {}),
    },
    tracked,
    true,
  );
}

/** A command that waits to be allowed says what it wants: it runs nothing yet, and no clock does. */
export function wantsToRun(step: WorkStep): WorkStep {
  return step.kind === "command"
    ? { ...step, words: "Wants to run a command", phrase: null, state: "done" }
    : step;
}
