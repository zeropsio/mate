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
 * What a message steered into a sleeping turn keeps of where it came from, as it always kept: a
 * task's brief, the Draft it is about, and of a word on a task only that task. A page's or a Board
 * press's mark stays with a queued message alone.
 */
export const steeredFrom = (from: ItemFrom): ItemFrom => {
  switch (from.kind) {
    case "aimed":
      return from.about === undefined ? TYPED : { kind: "aimed", about: from.about };
    case "task-message":
      return from.taskId === undefined ? TYPED : { kind: "task", taskId: from.taskId };
    default:
      return from;
  }
};

/** The person's words, aimed at a Draft where `about` names one. */
export const typedAbout = (about: MessageAbout | undefined): ItemFrom =>
  about === undefined ? TYPED : { kind: "aimed", about };
