import { recordedPersonId, type Principal, type RunId, type RunTrigger } from "@t3tools/contracts";
import type { ConversationState } from "./state.ts";

export const person = (principal: Principal): string | null => {
  switch (principal.kind) {
    case "person":
      if (principal.askedBy !== undefined) return principal.askedBy;
      return recordedPersonId(principal.subject);
    case "mate":
      return principal.askedBy || null;
    case "crew":
      // The person who started the crew need not have asked for this work.
      return principal.askedBy ?? null;
    default:
      return null;
  }
};

export const afterWords = (askedBy: string | null, by: Principal): string | null =>
  by.kind === "engine" || person(by) === askedBy ? askedBy : null;

const sharedAsker = (
  state: ConversationState,
  runs: ReadonlyArray<RunId | null>,
): string | null => {
  const first = runs[0];
  if (first == null) return null;
  const asker = state.runs[first]?.askedBy;
  return asker != null && runs.every((id) => id !== null && state.runs[id]?.askedBy === asker)
    ? asker
    : null;
};

export const askedByReports = (
  state: ConversationState,
  at: number,
  fromWork: boolean,
): string | null => {
  if (!fromWork) return null;
  // A schedule that fired, or is due by now, can wake the same turn.
  if (state.firedWake?.kind === "agent-schedule") return null;
  if (Object.values(state.wakes).some((wake) => wake.kind === "agent-schedule" && wake.dueAt <= at))
    return null;
  return sharedAsker(state, state.reportsDue);
};

export interface RunCause {
  readonly principal: Principal;
  readonly joins: RunId | null;
  readonly steered?: RunId;
  readonly lostRuns?: ReadonlyArray<RunId | null>;
}

export const askedBy = (
  state: ConversationState,
  at: number,
  trigger: RunTrigger,
  cause: RunCause,
): string | null => {
  if (trigger.kind === "person") return person(cause.principal);
  if (trigger.kind !== "wake" || cause.joins === null) return null;
  const joined = state.runs[cause.joins]?.askedBy ?? null;
  switch (trigger.cause) {
    case "agent-schedule":
    case "standup":
    case "draft-merged":
      return null;
    case "self":
      if (cause.steered === cause.joins) return joined;
      if (state.reportsDue[0] !== cause.joins) return null;
      return askedByReports(state, at, !!trigger.wokenBy?.length);
    case "lost-work":
      return sharedAsker(state, cause.lostRuns ?? []);
    default:
      return joined;
  }
};
