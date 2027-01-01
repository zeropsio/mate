/**
 * *Put back* on a task the Mate took, as the crew card presses it on its Up next: the task goes
 * back on the Board at HQ, and HQ's word has the Mate's crew that holds it let go. One step: the
 * crew is never asked again.
 */
import { useBoardOffers } from "../useBoardTasks";
import { useBoardTaskWrites, type BoardTaskWrites } from "../useTaskSourceSettings";

/**
 * Puts the task back, of the `take` the crew holds where it names one; `null` once HQ took it
 * back, else HQ's refusal in its words.
 */
export type TaskPutBack = (taskId: string, take?: number) => Promise<string | null>;

/** `null` until the Board (`tasks`) is read: a press carries the state the reader saw. */
export function taskPutBackOf(
  writes: Pick<BoardTaskWrites, "release"> | null,
  tasks: Readonly<Record<string, { readonly basis?: string | undefined }>> | undefined,
): TaskPutBack | null {
  if (writes === null || tasks === undefined) return null;
  return async (taskId, take) => {
    const back = await writes.release(
      taskId,
      take === undefined ? tasks[taskId]?.basis : String(take),
    );
    return back.kind === "done" ? null : back.words;
  };
}

/** `appId`: the Mate's application (`useMateAppId`). */
export function useTaskPutBack(appId: string | null): TaskPutBack | null {
  return taskPutBackOf(useBoardTaskWrites(appId), useBoardOffers(appId)?.tasks);
}
