/**
 * Which files each address opens with, from the build's own graph: the route's code and its layouts', and
 * the conversation's where it draws one, with everything they import beyond the start-up script.
 * `scripts/pageFiles.ts` puts the list into the built page, and `pageFiles.ts` asks for them.
 */
import { CONVERSATION_MODULES, DRAWS_CONVERSATION, LEADS_TO } from "../firstScreen.routes.ts";
import type { PageFiles } from "./pageFiles.ts";

export interface PageChunk {
  readonly fileName: string;
  /** The module it was split off for, from the web's folder. */
  readonly of: string | null;
  readonly isEntry: boolean;
  readonly imports: ReadonlyArray<string>;
}

const ROUTE_FILE = /^src\/routes\/([^/]+)\.tsx$/u;

/** A route's id by its file's name, as the router's generator reads it. */
const routeIdOf = (name: string) => `/${name.replaceAll(".", "/")}`.replace(/\/index$/u, "/");

/** The address a route id stands for: `$` for a parameter, `*` for the rest. */
const addressOf = (id: string) =>
  id
    .split("/")
    .filter((segment) => segment !== "" && !segment.startsWith("_"))
    .map((segment) =>
      segment === "$" ? "*" : segment.startsWith("$") ? "$" : segment.replace(/_$/u, ""),
    )
    .join("/");

/** A plain segment stands before a parameter, and that before the rest. */
const rank = (address: string) =>
  address
    .split("/")
    .map((segment) => (segment === "*" ? "2" : segment === "$" ? "1" : "0"))
    .join("");

export function addressFilesOf(
  routeFiles: ReadonlyArray<string>,
  chunks: ReadonlyArray<PageChunk>,
): PageFiles {
  const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const reach = (roots: ReadonlyArray<string>, without: ReadonlySet<string>) => {
    const reached = new Set(roots.filter((file) => !without.has(file)));
    // A set's values are walked in the order they were added, those added on the way too.
    for (const file of reached)
      for (const next of byFile.get(file)?.imports ?? []) if (!without.has(next)) reached.add(next);
    return reached;
  };
  const startup = reach(
    chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName),
    new Set(),
  );
  const chunksOf = (module: string) =>
    chunks
      .filter(({ of }) => of !== null && of.replace(/\?.*$/su, "") === module)
      .map(({ fileName }) => fileName);
  const names = routeFiles.flatMap((file) => ROUTE_FILE.exec(file)?.[1] ?? []);
  const nameOf = new Map(names.map((name) => [routeIdOf(name), name]));
  const conversation = CONVERSATION_MODULES.flatMap((module) => {
    const found = chunksOf(module);
    if (found.length === 0) throw new Error(`The build has no chunk of ${module}`);
    return found;
  });

  const files: string[] = [];
  const numberOf = new Map<string, number>();
  const pages: Array<readonly [string, ReadonlyArray<number>]> = [];
  for (const id of nameOf.keys()) {
    // A layout without an address of its own is opened by the routes under it.
    if (/\/_[^/]*$/u.test(id) || id === "/__root") continue;
    const drawn = LEADS_TO[id] ?? id;
    const name = nameOf.get(drawn);
    if (name === undefined) throw new Error(`The build has no route ${drawn}`);
    const parts = name.split(".");
    const roots = [
      ...parts.flatMap((_, at) => chunksOf(`src/routes/${parts.slice(0, at + 1).join(".")}.tsx`)),
      ...(DRAWS_CONVERSATION.has(drawn) ? conversation : []),
    ];
    const opened = [...reach(roots, startup)].map((file) => {
      const known = numberOf.get(file) ?? files.push(file.replace(/^assets\/|\.js$/gu, "")) - 1;
      numberOf.set(file, known);
      return known;
    });
    if (opened.length > 0) pages.push([addressOf(id), opened]);
  }
  return {
    files,
    pages: pages.toSorted(([left], [right]) => (rank(left) < rank(right) ? -1 : 1)),
  };
}
