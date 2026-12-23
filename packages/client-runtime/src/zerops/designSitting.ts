/** What a sitting of a design's history did, as its row names it. */
import type { DesignSitting } from "@t3tools/contracts";
import { designFileKind } from "@t3tools/shared/design/format";
import { fileWords, partWords } from "@t3tools/shared/design/naming";
import { countWords, listWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";

const NAMED = 2;

/** `parts/bean-card.html` is Bean card. */
const componentName = (file: string) =>
  partWords(file.replace(/^.*\//u, "").replace(/\.[^.]*$/u, ""));

/**
 * The state it brought back; else the screens it changed, called what they were called then, never
 * what they are today: today they may be others, or gone. Else its components, else what else of the
 * design it changed.
 */
export function sittingWords(
  { files, names, back }: Pick<DesignSitting, "files" | "names" | "back">,
  now: number,
): string {
  if (back !== undefined)
    return `Brought back · as it was ${agoWords(back, now, { style: "sentence" })}`;
  const of = (kind: ReturnType<typeof designFileKind>) =>
    files.filter((file) => designFileKind(file) === kind);
  for (const [kind, noun, named] of [
    ["screen", "screen", (file: string) => names?.[file] ?? fileWords(file)],
    ["part", "component", componentName],
  ] as const) {
    const called = [...new Set(of(kind).map(named))];
    if (called.length === 0) continue;
    return called.length > NAMED + 1
      ? listWords([...called.slice(0, NAMED), countWords(called.length - NAMED, `more ${noun}`)])
      : listWords(called);
  }
  if (of("theme").length > 0) return "Variables";
  if (of("asset").length > 0) return "Pictures";
  return of("manifest").length > 0 ? "Places and notes" : "Details";
}

/**
 * Whose work bringing the state `id` back takes along, by name, each once: whoever drew after it,
 * but the person who asks. What was set aside does not stand, so nothing of it goes.
 */
export const drewSince = (
  sittings: ReadonlyArray<Pick<DesignSitting, "id" | "by" | "beside">>,
  id: string,
  viewer: string | null,
): ReadonlyArray<string> => {
  const at = sittings.findIndex((sitting) => sitting.id === id);
  const later = sittings.slice(0, Math.max(0, at)).filter(({ beside }) => beside !== true);
  return [
    ...new Map(
      later.flatMap(({ by }) =>
        by.flatMap((one) => (one.id === viewer ? [] : [[one.id, one.name] as const])),
      ),
    ).values(),
  ];
};
