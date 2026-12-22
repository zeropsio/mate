import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";

/**
 * Sends the one answer to something the agent asks: an approval, a question. From the press on, its
 * id is held in `held`, so no second answer goes, the opposite one included. Only an answer that
 * failed gives it back; one the Mate took stays held until the ask leaves with its own record
 * (`releaseAnswered`), which comes later than the answer to the send. `undefined` where it is already answered.
 */
export async function answerOnce<Id, A, E>(
  held: Set<Id>,
  id: Id,
  /** Draws what is held; called at each change. */
  draw: (held: ReadonlyArray<Id>) => void,
  send: () => Promise<AtomCommandResult<A, E>>,
): Promise<AtomCommandResult<A, E> | undefined> {
  if (held.has(id)) return undefined;
  held.add(id);
  draw([...held]);
  const result = await send();
  if (result._tag === "Failure") {
    held.delete(id);
    draw([...held]);
  }
  return result;
}

/** Gives back what no longer waits: an ask the Mate opens again under its id is answered anew. */
export function releaseAnswered<Id>(
  held: Set<Id>,
  open: ReadonlySet<Id>,
  draw: (held: ReadonlyArray<Id>) => void,
): void {
  const left = [...held].filter((id) => !open.has(id));
  if (left.length === 0) return;
  for (const id of left) held.delete(id);
  draw([...held]);
}
