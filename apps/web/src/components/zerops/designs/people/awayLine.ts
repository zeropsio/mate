/**
 * What changed while the person was away, said once as they open the design again: the screens
 * the project saved since they last left it, by whom, and those taken away. Their own saves are no
 * news to them, nor is what was saved just after they left: it was on their canvas as they did. A
 * screen nobody is named for (a save of places alone) is said without names.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { fileWords } from "@t3tools/shared/design/naming";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** The longest a design drawn on waits to be saved. */
const SAVED_WITHIN_MS = 20_000;

export interface AwaySave {
  readonly file: string;
  readonly at: string;
  readonly by: ReadonlyArray<{ readonly kind: string; readonly id: string; readonly name: string }>;
}

export function awayLine(input: {
  readonly last: ReadonlyArray<AwaySave>;
  /** When the person last left the design; undefined on a first visit, which says nothing. */
  readonly since: string | undefined;
  readonly viewer: string | null;
  /** What a screen is called among the others; null for one the design no longer has. */
  readonly nameOf: (file: string) => string | null;
}): string | null {
  const since = input.since;
  if (since === undefined) return null;
  const changed: string[] = [];
  const removed: string[] = [];
  const who = new Set<string>();
  for (const save of input.last) {
    const seen = Date.parse(save.at) <= Date.parse(since) + SAVED_WITHIN_MS;
    if (seen || designFileKind(save.file) !== "screen") continue;
    const others = save.by.filter((one) => !(one.kind === "person" && one.id === input.viewer));
    if (save.by.length > 0 && others.length === 0) continue;
    for (const one of others) who.add(one.name);
    const name = input.nameOf(save.file);
    if (name === null) removed.push(fileWords(save.file));
    else changed.push(name);
  }
  if (changed.length === 0 && removed.length === 0) return null;
  const by = who.size === 0 ? "" : ` by ${listWords([...who])}`;
  const parts = [
    ...(changed.length === 0 ? [] : [`${listWords(changed)} changed`]),
    ...(removed.length === 0
      ? []
      : [`${listWords(removed)} ${oneOrMany(removed.length, "was", "were")} taken away`]),
  ];
  return `While you were away: ${listWords(parts)}${by}.`;
}
