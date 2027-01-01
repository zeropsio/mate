/**
 * The request id of a person's press on one subject (a project's start, a Mate's face). HQ answers
 * a repeated id with the operation it already holds, whatever that press's body was, so a subject
 * keeps one attempt: the same body while its outcome is open goes under its id again, and any other
 * body is a new press that replaces it.
 */
import type { OperationProgress } from "@t3tools/client-runtime/data";

export interface PressAttempt {
  readonly body: string;
  readonly id: string;
}

export function pressAttemptFor(
  held: PressAttempt | null | undefined,
  body: string,
  newId: () => string,
  open: (id: string) => boolean = () => true,
): PressAttempt {
  return held?.body === body && open(held.id) ? held : { body, id: newId() };
}

export function refusedStart(progress: OperationProgress, id: string, held: string | undefined) {
  return progress.stage === "refused" && !progress.notSent && held === id;
}

export function forgetRemoval(
  ids: Map<string, string>,
  target: string,
  deleteProject: boolean,
  id: string,
  progress: OperationProgress,
) {
  const key = removalKey(target, deleteProject);
  if (refusedStart(progress, id, ids.get(key))) ids.delete(key);
}

export const removalKey = (target: string, deleteProject: boolean) =>
  `${target}:${String(deleteProject)}`;
