/**
 * The conversation route's `?task=` search (`taskCardReveal.ts` scrolls to it), apart from the
 * reveal so the routes' search parsing loads without the conversation's list.
 */

/** HQ's ids are short; anything else names no task. */
const TASK_ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** The conversation route's search: the task whose card it opens at, if any. */
export function taskCardSearch(raw: Record<string, unknown>): { readonly task?: string } {
  return typeof raw.task === "string" && TASK_ID.test(raw.task) ? { task: raw.task } : {};
}
