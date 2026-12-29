/** `mate.name`'s one word: what a Mate is called while nothing names it, on every surface. */
export const MATE_WORD = "Mate";

/**
 * A stopped Mate by name (`matesStopped`): what a surface that reads what HQ kept of it (its runs,
 * its work, its tasks) says in place of it running, on every surface alike.
 */
export const mateStoppedWords = (name: string): string => `${name} is stopped`;

/** A Mate HQ has no link to, by name. */
export const mateOfflineWords = (name: string): string => `${name} is offline`;

/**
 * Who stopped it, as a sentence: "Dispo stopped Ana at 2:14 PM", "Ana stopped itself". `by` is
 * `MateStoppedBy.by`, `when` its moment in the reader's clock.
 */
export function mateStoppedByWords(name: string, by: string, when: string | undefined): string {
  const said =
    by === "itself"
      ? `${name} stopped itself`
      : `${by.charAt(0).toUpperCase()}${by.slice(1)} stopped ${name}`;
  return when === undefined ? said : `${said} ${when}`;
}
