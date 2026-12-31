/**
 * Whether a crew's question joins the turn its Mate is at (`crew.deliver`). A crewmate stands still
 * until it is answered, and a Mate's own turn may take a quarter of an hour.
 *
 * @module zerops/crew/engine/askJoins
 */
import type { Principal, RunId } from "@t3tools/contracts";
import type * as Effect from "effect/Effect";

import type { ConversationsShape } from "../../../engine/Conversations.ts";

/** A conversation as its actor holds it. */
export type ConversationState = Effect.Success<ReturnType<ConversationsShape["state"]>>;

/** The person whose turn or crew it is; none for a task's or another Mate's. */
const personBehind = (principal: Principal): string | undefined => {
  if (principal.kind === "person") return principal.subject;
  if (principal.kind === "crew" || principal.kind === "standup") return principal.startedBy;
  return undefined;
};

/**
 * The Mate's running turn that takes the question, or none: it is another person's, the agent's own
 * housekeeping, asleep on the person's answer, being stopped, or its agent hears nothing mid-turn.
 */
export const askJoins = (
  state: Pick<ConversationState, "activeRunId" | "runs" | "session">,
  asker: Principal,
  pictures: number,
): RunId | undefined => {
  const run = state.activeRunId === null ? undefined : state.runs[state.activeRunId];
  if (run === undefined || run.state !== "running") return undefined;
  if (run.maintenance || run.stopAsked !== null) return undefined;
  const person = personBehind(run.principal);
  if (person === undefined || person !== personBehind(asker)) return undefined;
  const { session } = state;
  if (session === null || session.id !== run.sessionId || !session.capabilities.steer)
    return undefined;
  return pictures === 0 || session.capabilities.steerAttachments === true ? run.id : undefined;
};
