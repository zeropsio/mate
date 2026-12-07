import { EventId, TurnId, type OrchestrationThreadActivity } from "@t3tools/contracts";

export const helperTurn = TurnId.make("turn-with-two-helper-calls");

const task = (
  sequence: number,
  kind: "task.started" | "task.progress" | "task.updated" | "task.completed",
  taskId: string,
  payload: Record<string, unknown>,
  turnId = helperTurn,
): OrchestrationThreadActivity => ({
  id: EventId.make(`${kind}:${taskId}`),
  tone: "info",
  kind,
  summary: taskId,
  payload: { agentKind: "agent", taskType: "local_agent", taskId, ...payload },
  turnId,
  sequence,
  createdAt: `2026-12-07T10:00:${String(sequence).padStart(2, "0")}.000Z`,
});

export const helperLaunches = [
  task(3, "task.started", "research", {
    toolUseId: "spawn-payments",
    title: "Research the payments API",
  }),
  task(4, "task.started", "tests", {
    toolUseId: "spawn-payments",
    title: "Write the tests",
    prompt: "Cover the payment retry path, including the migration used by the dev database.",
  }),
  task(6, "task.started", "migration", {
    toolUseId: "spawn-migration",
    title: "Check the migration",
  }),
] as const;

export const helperWait = task(8, "task.updated", "tests", { status: "waiting" });
export const helperFailure = task(
  10,
  "task.completed",
  "research",
  { status: "failed", error: "The payments sandbox returned 403." },
  TurnId.make("late-helper-report"),
);

/** A helper "Write the tests" starts: its row is the helper's (agentId), not a call of the Mate's. */
export const helperOfHelper = task(7, "task.started", "fixtures", {
  title: "Seed the test fixtures",
  agentId: "tests",
});

/** Its progress, arriving without the parent's stamp. */
export const helperOfHelperProgress = task(9, "task.progress", "fixtures", {
  summary: "Seeding the payments table",
});
