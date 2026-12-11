/**
 * *Put back* on a task the Mate took, as the crew card presses it on its Up next: the task goes
 * back on the Board at HQ, and HQ's word has the Mate's crew that holds it let go. One step: the
 * crew is never asked again.
 */
import { useBoardTaskWrites } from "../useTaskSourceSettings";

/** Puts the task back; `null` once HQ took it back, else HQ's refusal in its words. */
export type TaskPutBack = (taskId: string) => Promise<string | null>;

/** `appId`: the Mate's application (`useMateAppId`). `null` while its Board cannot be written. */
export function useTaskPutBack(appId: string | null): TaskPutBack | null {
  const writes = useBoardTaskWrites(appId);
  if (writes === null) return null;
  return async (taskId) => {
    const back = await writes.release(taskId);
    return back.kind === "done" ? null : back.words;
  };
}
