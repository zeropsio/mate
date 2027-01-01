import {
  ASK_CHANGED_WORDS,
  EDIT_CHANGED_WORDS,
  QUESTION_CHANGED,
  TAKEN_AGAIN,
  TASK_FAILED_AGAIN,
} from "../../zerops/hq/refusals.ts";
import type { TaskSourceWrite } from "./hqTaskSources.ts";

/** A refusal as HQ answers it now, or as it kept it under a press (then without status or words). */
interface BoardRefused {
  readonly code: string;
  readonly reason?: string | undefined;
  readonly status?: number | undefined;
  readonly message?: string;
  /** Where the task went, as HQ stores it (`task_not_taken`). */
  readonly state?: string | undefined;
}

/**
 * HQ's refusal of a write to a task on the Board in words: one no longer where the write needs it
 * (taken by somebody else meanwhile, released, ended) says so. `undefined`: HQ's own words stand.
 * `called` is who holds the task now, where that is another person the reader can name.
 */
export function boardRefusal(
  cause: BoardRefused,
  write: TaskSourceWrite["kind"],
  called?: string,
): string | undefined {
  if (cause.reason === "take_over")
    return called === undefined ? TAKEN_AGAIN : `${called} has it now.`;
  if (cause.reason === "task_not_taken") {
    if (cause.state === "done") return "This task is already done.";
    if (cause.state === "stopped") return "This task was stopped.";
    return "Nobody has this task taken now.";
  }
  if (cause.reason === "failure_moved") return TASK_FAILED_AGAIN;
  if (cause.reason === "task_not_found") return "That task is no longer on the Board.";
  if (cause.reason === "not_task_putter")
    return "Only the person who put this task on the Board lets its Mate try again.";
  if (cause.reason === "task_not_retryable")
    return "This task can't be tried again now. Look at the Board again.";
  if (cause.reason === "too_many_messages")
    return "Its Mate has too many messages waiting. Try again in a while.";
  // A Take into a Mate whose server reads no task of the task's source (a New task, protocol 2).
  if (cause.reason === "mate_cannot_read_source")
    return "That Mate can’t take this task until it is updated.";
  // A Take onto a crew of a Mate whose server starts no crew on a taken task (Board protocol 6).
  if (cause.reason === "mate_cannot_take_crew")
    return "That Mate can’t start a crew on a Board task until it is updated.";
  if (cause.reason === "plan_cycle")
    return "Tasks of this plan wait for each other, so it cannot go on the Board. Ask the Mate to propose it again.";
  if (cause.reason === "plan_key")
    return "A task of this plan has no key of its own, or waits for a task outside the plan and the Board. Ask the Mate to propose it again.";
  if (cause.reason === "need_other_app")
    return "A task of this plan waits for a task of another project.";
  if (cause.reason === "too_many")
    return "A plan puts at most 20 tasks on the Board, each waiting for at most 20.";
  if (cause.reason === "need")
    return "A task here waits for a task this organization does not have.";
  // Another project's Board holds the card's work: its Mate moved since.
  if (cause.reason === "request_reused")
    return write === "task-plan"
      ? "These tasks are already on another project's Board."
      : "This task is already on another project's Board.";
  if (cause.reason === "mate_not_in_app")
    return write === "task-take"
      ? "That Mate is no longer in this project. Take it into another of your Mates."
      : "This Mate is no longer in the project, so it cannot put work on its Board.";
  if (cause.reason === "answers") return "The Mate that proposed this is no longer in Mate.";
  if (cause.reason === "need_not_found") return "That task no longer waits for it.";
  if (cause.reason === "task_not_held") return "This task waits for no other task now.";
  if (write === "task-edit" && cause.reason === "ask_changed") return EDIT_CHANGED_WORDS;
  if (cause.reason === "ask_changed") return ASK_CHANGED_WORDS;
  if (cause.reason === "question_moved") return QUESTION_CHANGED;
  if (cause.reason === "task_not_awaiting") return "This task no longer waits for approval.";
  if (cause.reason === "not_owner_or_admin")
    return "Only an owner or admin accepts or dismisses a task from outside the team.";
  if (cause.reason === "not_need_dropper")
    return "Only the person who put this task on the Board, or an owner or admin, drops what it waits for.";
  // The permission's own words (`hq/refusals`), before a conflict's general ones.
  if (cause.reason === "task_started" || cause.reason === "not_editor") return cause.message;
  if (write === "task-message") return cause.message;
  if (write === "task-edit" && cause.status === 400)
    return "A title holds 1 to 120 characters and a brief 1 to 8,000.";
  if (cause.status === 409) return "That task moved meanwhile. Look at the Board again.";
  return undefined;
}
