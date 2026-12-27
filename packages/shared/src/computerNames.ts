/** What tells two of a Mate's computers apart where they have one name: the page and the Mate say the same. */

/** The fewest letters of an id a command takes for it. */
export const SHORT_ID = 4;

interface Named {
  readonly id: string;
  readonly name: string;
}

/**
 * The start of a computer's id that means no other of them, where another has its name; nothing where
 * its name says which it is. A name is looked at before an id, so it is no computer's name either.
 */
export const idWhereNamedAlike = (
  { id, name }: Named,
  all: ReadonlyArray<Named>,
): string | undefined => {
  const names = all.map((other) => other.name.toLowerCase());
  if (names.filter((other) => other === name.toLowerCase()).length < 2) return undefined;
  let length = SHORT_ID;
  const means = (start: string) =>
    !names.includes(start.toLowerCase()) &&
    !all.some((other) => other.id !== id && other.id.startsWith(start));
  while (length < id.length && !means(id.slice(0, length))) length += 1;
  return id.slice(0, length);
};
