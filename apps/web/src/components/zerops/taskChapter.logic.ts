/**
 * A task's chapter heading in its conversation (`TaskChapterView`): the one press it offers beside
 * where the task stands, its next act. Everything else the reader may do with it waits behind ···.
 */
import type { TaskSession } from "~/zerops/taskSession.logic";

/**
 * The heading's one press: Review, once the task has an open change — its change in Mate where the
 * reader can open it, else its pull request on GitHub while that is open; Mark done, once its Mate
 * answered it without a change and the reader took it. Nothing to press while its Mate works,
 * waits on an answer (the ask in the conversation is where it is answered) or once it is done.
 */
export type TaskChapterPress =
  | { readonly kind: "change" }
  | { readonly kind: "pull-request"; readonly url: string }
  | { readonly kind: "done" }
  | null;

export function taskChapterPress(
  session: Pick<TaskSession, "status" | "change" | "pullRequest" | "answered">,
  canOpenChange: boolean,
  canMarkDone = false,
): TaskChapterPress {
  if (session.answered === true && canMarkDone) return { kind: "done" };
  if (session.status !== "review") return null;
  if (session.change !== null && canOpenChange) return { kind: "change" };
  const pullRequest = session.pullRequest;
  if (pullRequest !== null && pullRequest.state === "open")
    return { kind: "pull-request", url: pullRequest.url };
  return null;
}
