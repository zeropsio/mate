import { MANIFEST_FILE, withNotesOf } from "@t3tools/shared/design/format";

import type { FileChange } from "../designSession";

/**
 * A step looked at in History made the design's own again: each file as it was then, written over
 * what stands at the press. The talk on the design (`withNotesOf`) stays of now, everybody's
 * notes and replies, as the step looked at showed it; a file that is as it was writes nothing.
 */
export function stepBackChanges(
  then: ReadonlyMap<string, { readonly text: string }>,
  now: ReadonlyMap<string, { readonly text: string }>,
): ReadonlyArray<FileChange> {
  const names = new Set([...now.keys(), ...then.keys()]);
  return [...names].flatMap((file) => {
    const was = then.get(file)?.text ?? null;
    const back = (current: string | null) =>
      file === MANIFEST_FILE ? withNotesOf(was, current) : was;
    const current = now.get(file)?.text ?? null;
    return current === back(current)
      ? []
      : [{ file, apply: back, refused: "It could not be brought back." }];
  });
}
