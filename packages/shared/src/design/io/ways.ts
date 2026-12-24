/**
 * The ways out of a design's pages, and the order pages lead to each other: how a person walks
 * through them, which their names say nothing of.
 */
import { isStartPage, startFirst } from "../format.ts";
import { screenOf } from "./play.ts";

/** Every address a page's presses and links name (`href`, `data-go`, `data-open`, `data-else`, `data-else-open`), in its order. */
export function waysNamed(page: string): ReadonlyArray<string> {
  return [
    ...page.matchAll(
      /\s(?:href|data-go|data-open|data-else|data-else-open)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu,
    ),
  ].map((found) => found[1] ?? found[2] ?? found[3] ?? "");
}

/** A page's text with the components it uses in their places, whose links are the page's too. */
const withParts = (
  text: string,
  partOf: (name: string) => string | null,
  inside: ReadonlyArray<string> = [],
): string =>
  text.replace(/<x-([\w-]+)/giu, (tag, name: string) => {
    const part = inside.includes(name) ? null : partOf(name);
    return part === null ? tag : `${withParts(part, partOf, [...inside, name])}${tag}`;
  });

/**
 * Pages that came together, in the order they lead to each other: the start page first, else the
 * one no other leads to, else the one from which most are reached; then what its links name, as
 * it names them, and on from there. What nothing leads to keeps its place after them.
 */
export function inWayOrder(
  files: ReadonlyArray<string>,
  /** A file of the design (`home.html`, `parts/nav.html`); null for none. */
  textOf: (file: string) => string | null,
): ReadonlyArray<string> {
  const ways = new Map(
    files.map((file) => {
      const page = withParts(textOf(file) ?? "", (name) => textOf(`parts/${name}.html`));
      const to = waysNamed(page).flatMap((way) => screenOf(way, files) ?? []);
      return [file, [...new Set(to)].filter((each) => each !== file)] as const;
    }),
  );
  const from = (start: string, seen: ReadonlySet<string>) => {
    const walked = [start];
    for (const file of walked)
      for (const next of ways.get(file) ?? [])
        if (!seen.has(next) && !walked.includes(next)) walked.push(next);
    return walked;
  };
  const led = new Set([...ways.values()].flat());
  if (led.size === 0) return startFirst(files);
  const order = new Set<string>();
  while (order.size < files.length) {
    const rest = files.filter((file) => !order.has(file));
    const reach = (file: string) => from(file, order).length;
    const start =
      rest.find(isStartPage) ??
      rest.find((file) => !led.has(file) && reach(file) > 1) ??
      rest.reduce((best, file) => (reach(file) > reach(best) ? file : best));
    for (const file of from(start, order)) order.add(file);
  }
  return [...order];
}
