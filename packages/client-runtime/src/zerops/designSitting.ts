/** What a sitting of a design's history touched, as its row names it. */
import { designFileKind } from "@t3tools/shared/design/format";
import { partWords } from "@t3tools/shared/design/naming";
import { countWords, listWords } from "@t3tools/shared/listWords";

const NAMED = 2;

/** `parts/bean-card.html` is Bean card. */
const componentName = (file: string) =>
  partWords(file.replace(/^.*\//u, "").replace(/\.[^.]*$/u, ""));

/** Its screens by name (`nameOf`), else its components, else what else of the design it was. */
export function sittingWords(
  files: ReadonlyArray<string>,
  nameOf: (screen: string) => string,
): string {
  const of = (kind: ReturnType<typeof designFileKind>) =>
    files.filter((file) => designFileKind(file) === kind);
  for (const [kind, noun, named] of [
    ["screen", "screen", nameOf],
    ["part", "component", componentName],
  ] as const) {
    const names = [...new Set(of(kind).map(named))];
    if (names.length === 0) continue;
    return names.length > NAMED + 1
      ? listWords([...names.slice(0, NAMED), countWords(names.length - NAMED, `more ${noun}`)])
      : listWords(names);
  }
  if (of("theme").length > 0) return "Variables";
  if (of("asset").length > 0) return "Pictures";
  return of("manifest").length > 0 ? "Places and notes" : "Details";
}
