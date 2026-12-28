/**
 * Reading a person item's `from` (`ItemFrom`): the few facts the engine asks of where a message
 * came from, each read off its member.
 *
 * @module engine/domain/itemFrom
 */
import type { ItemFrom, MessageAbout } from "@t3tools/contracts";

/** Typed by the person, nothing with it. */
export const TYPED: ItemFrom = { kind: "person" };

/**
 * What a message steered into a sleeping turn keeps of where it came from, as a steer into a
 * running one does: a task's brief, the Draft it is about, a page's mark, a Board press's, a call's,
 * and of a word on a task only that task.
 */
export const steeredFrom = (from: ItemFrom): ItemFrom => {
  switch (from.kind) {
    case "aimed":
      return from.about === undefined &&
        from.panel !== true &&
        from.board !== true &&
        from.call !== true
        ? TYPED
        : {
            kind: "aimed",
            ...(from.panel === true ? { panel: true as const } : {}),
            ...(from.board === true ? { board: true as const } : {}),
            ...(from.call === true ? { call: true as const } : {}),
            ...(from.about === undefined ? {} : { about: from.about }),
          };
    case "task-message":
      return from.taskId === undefined ? TYPED : { kind: "task", taskId: from.taskId };
    default:
      return from;
  }
};

/** Whether a message is a task's: its brief, or a word on it. */
const ofTask = (from: ItemFrom): boolean => from.kind === "task" || from.kind === "task-message";

/**
 * Whether a message joins the order of the work before it and never replaces it: another Mate's,
 * HQ's, or a task's.
 */
export const joinsOrder = (from: ItemFrom): boolean => from.kind === "mate" || ofTask(from);

/**
 * Whether a message brings work of its own, which waits while cut work goes on: a task, a comment,
 * another Mate's ask, a clash or a refused merge. The rest (an answer, checks, a service) may be what the
 * cut work waits for.
 */
export const bringsNewWork = (from: ItemFrom): boolean => {
  if (ofTask(from)) return true;
  if (from.kind !== "mate") return false;
  const { message } = from;
  if (message.kind !== "notice") return message.kind === "ask";
  const { about } = message;
  return "commentId" in about || "conflict" in about || "refused" in about;
};

/** The person's words, aimed at a Draft where `about` names one. */
export const typedAbout = (about: MessageAbout | undefined): ItemFrom =>
  about === undefined ? TYPED : { kind: "aimed", about };
