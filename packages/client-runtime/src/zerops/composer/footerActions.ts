import type { providerChrome } from "./sendBlock.ts";

/** Which primary action stands in the composer's footer? */
export function footerPrimary(input: {
  answering: boolean;
  running: boolean;
  sendable: boolean;
}): "answer" | "send" | "stop" | "stop-and-send" {
  if (input.answering) return "answer";
  if (!input.running) return "send";
  return input.sendable ? "stop-and-send" : "stop";
}

/** Is the answer's submit held? */
export function answerHeld(input: {
  unavailable: boolean;
  responding: boolean;
  lastQuestion: boolean;
  complete: boolean;
  canAdvance: boolean;
}): boolean {
  const unanswered = input.lastQuestion ? !input.complete : !input.canAdvance;
  return input.unavailable || input.responding || unanswered;
}

/** Is a send, or a plan's refine or implement, held whatever the draft holds? */
export function sendHeld(input: {
  busy: boolean;
  blocked: boolean;
  connecting: boolean;
  unavailable: boolean;
}): boolean {
  return input.busy || input.blocked || input.connecting || input.unavailable;
}

/** What is away, so that Send cannot go: the environment, the project or the agent? */
export function sendAway(input: {
  environmentUnavailable: boolean;
  projectMissing: boolean;
  provider: ReturnType<typeof providerChrome>;
}): "environment" | "project" | "agent-pending" | "agent" | null {
  if (input.environmentUnavailable) return "environment";
  if (input.projectMissing) return "project";
  if (input.provider === "pending") return "agent-pending";
  if (input.provider === "unavailable") return "agent";
  return null;
}

/**
 * What does Send say of itself where no reason blocks it? While the Mate works, a message the
 * person's follow-up choice queues waits its turn; one they steer with goes into the work.
 */
export function sendSays(input: {
  away: ReturnType<typeof sendAway>;
  connecting: boolean;
  busy: boolean;
  running: boolean;
  followUp: "queue" | "steer";
}): NonNullable<ReturnType<typeof sendAway>> | "connecting" | "sending" | "queue" | "send" {
  if (input.away !== null) return input.away;
  if (input.connecting) return "connecting";
  if (input.busy) return "sending";
  return input.running && input.followUp === "queue" ? "queue" : "send";
}
