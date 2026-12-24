/** What a sitting of a design's history did, as its row names it. */
import type { DesignSitting } from "@t3tools/contracts";
import { designFileKind, desktopOf, versionOfFile } from "@t3tools/shared/design/format";
import { fileWords, partWords } from "@t3tools/shared/design/naming";
import { countWords, listWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";

const NAMED = 2;

/** `parts/bean-card.html` is Bean card. */
const componentName = (file: string) =>
  partWords(file.replace(/^.*\//u, "").replace(/\.[^.]*$/u, ""));

type Named = Pick<DesignSitting, "files" | "names">;

/**
 * Where a sitting drew: the screens it changed, called what they were called then, never what they
 * are today: today they may be others, or gone. A version and a phone or tablet page beside its
 * screen are that screen's. Else its components, else what else of the design.
 */
export function whereWords({ files, names }: Named): string {
  const of = (kind: ReturnType<typeof designFileKind>) =>
    files.filter((file) => designFileKind(file) === kind);
  const all = new Set(files);
  const screenName = (file: string) => {
    const page = desktopOf(file, all) ?? file;
    const base = versionOfFile(page)?.base;
    if (base === undefined) return names?.[page] ?? fileWords(page);
    // A version is titled "Home · Farmers Market": its screen is the first half.
    return names?.[base] ?? names?.[page]?.split(" · ")[0] ?? fileWords(base);
  };
  for (const [kind, noun, named] of [
    ["screen", "page", screenName],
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
  // Where pages stand and the notes on them are the canvas's own.
  return of("manifest").length > 0 ? "Canvas" : "Details";
}

type Row = Named & Pick<DesignSitting, "at" | "back" | "what">;

/** The sitting whose state one brought back; a state brought back before is the one it stands for. */
function broughtFrom(sitting: Row, all: ReadonlyArray<Row>): Row | undefined {
  let from = sitting;
  // A state is older than its bring-back, and stands under it.
  let under = all.slice(all.indexOf(sitting) + 1);
  while (from.back !== undefined) {
    const at = under.findIndex((row) => row.at === from.back);
    if (at === -1) return undefined;
    from = under[at]!;
    under = under.slice(at + 1);
  }
  return from;
}

/**
 * What a sitting did: what stands different after it, or of which one it brought the state back.
 * The first a design has drew all there is: Drawn, its screens named under it.
 */
export function sittingWords(sitting: Row, all: ReadonlyArray<Row>, now: number): string {
  const { back } = sitting;
  if (back === undefined)
    return sitting.what ?? (sitting === all.at(-1) ? "Drawn" : whereWords(sitting));
  const from = broughtFrom(sitting, all);
  return `Brought back · ${from === undefined ? `as it was ${agoWords(back, now, { style: "sentence" })}` : (from.what ?? whereWords(from))}`;
}

/**
 * Whose work bringing the state `id` back takes along, by name, each once: whoever drew after it,
 * but the person who asks. What was set aside does not stand, so nothing of it goes, and notes
 * stay as they are.
 */
export const drewSince = (
  sittings: ReadonlyArray<Pick<DesignSitting, "id" | "by" | "beside" | "files">>,
  id: string,
  viewer: string | null,
): ReadonlyArray<string> => {
  const at = sittings.findIndex((sitting) => sitting.id === id);
  const later = sittings
    .slice(0, Math.max(0, at))
    .filter(
      ({ beside, files }) =>
        beside !== true && files.some((file) => designFileKind(file) !== "manifest"),
    );
  return [
    ...new Map(
      later.flatMap(({ by }) =>
        by.flatMap((one) => (one.id === viewer ? [] : [[one.id, one.name] as const])),
      ),
    ).values(),
  ];
};
