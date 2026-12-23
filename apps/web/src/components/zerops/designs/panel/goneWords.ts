/** What stands in place of a design that is gone while somebody has it open. */
import type { DesignSource } from "../source";
import { names } from "../people/clashLines";

/** Who deleted which design, "you" to the one who did; without a known hand it only says it is gone. */
export function goneWords(
  gone: DesignSource["gone"] | null,
  viewer: string | null,
): { readonly title: string; readonly line: string } {
  const by = gone?.by ?? [];
  const called = gone?.called ?? null;
  if (by.length === 0)
    return {
      title: called === null ? "This design is gone" : `${called} is gone`,
      line: "It was deleted or moved.",
    };
  const own = by.every(({ id }) => id === viewer);
  return {
    title: `${own ? "You" : names(by)} deleted ${called ?? "this design"}`,
    line: "It is gone for everyone in the project.",
  };
}
