/**
 * crewReadable — what a crewmate reads on its Mate's machine, the same whatever agent it runs on: the
 * services' code, and the plain folders of the Mate's home, where the Mate or the person puts files
 * for the crew. Never an entry of either that begins with a dot: in the code's root those are the crew
 * home, zcp's state and the kept pictures, in the home the agents' sign-ins, logs and settings.
 *
 * The gate judges each read of an agent's file tools by it (`crewReadClosed`), and Codex, whose
 * crewmates that only read do so with commands, holds them to it in its sandbox (`crewReadable`).
 *
 * @module crewReadable
 */
import type { ThreadToolProfile } from "../../spi/threadToolPolicy.ts";

export interface CrewReadRoots {
  /** The Mate's tree: the services' code and the crewmates' copies in it. */
  readonly codeRoot: string;
  /** The home of the account the Mate and its agents run as. */
  readonly home: string;
}

const rootsOf = ({ codeRoot, home }: CrewReadRoots) => [codeRoot, home];

/** The root a path lies below and the root's own entry it lies in, or nothing outside both. */
const entryOf = (path: string, roots: CrewReadRoots) => {
  const root = rootsOf(roots).find((each) => path.startsWith(`${each}/`));
  return root === undefined
    ? undefined
    : { root, name: path.slice(root.length + 1).split("/")[0]! };
};

/**
 * What closes a normalized absolute path to every crewmate: a hidden entry of a root, by its path,
 * or its lying outside both, a root itself included, as what is read below it holds its hidden
 * entries too. `undefined` where a crewmate may read it.
 */
export const crewReadClosed = (
  path: string,
  roots: CrewReadRoots,
): { readonly hidden: string } | "outside" | undefined => {
  const entry = entryOf(path, roots);
  if (entry === undefined) return "outside";
  return entry.name.startsWith(".") ? { hidden: `${entry.root}/${entry.name}` } : undefined;
};

/** A path in a plain folder of the home, which is on the Mate's machine alone. */
export const inMateHome = (path: string, roots: CrewReadRoots): boolean =>
  entryOf(path, roots)?.root === roots.home && crewReadClosed(path, roots) === undefined;

/** The same rule as a sandbox takes it: each hidden entry there is now, by its path (`entriesOf`). */
export const crewReadable = (
  roots: CrewReadRoots,
  entriesOf: (folder: string) => ReadonlyArray<string>,
): NonNullable<ThreadToolProfile["reads"]> => ({
  under: rootsOf(roots),
  never: rootsOf(roots).flatMap((root) =>
    entriesOf(root)
      .filter((name) => name.startsWith("."))
      .map((name) => `${root}/${name}`),
  ),
});
