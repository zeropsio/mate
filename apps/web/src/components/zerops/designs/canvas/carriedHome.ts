/**
 * Where a copy on the canvas came from, on the clipboard beside its look (`HOME_TYPE`): its
 * design, its page, and for each thing copied its markup, its parent and the brother before it,
 * by their lasting ids, and whether it was cut. Pasted with nothing chosen in the same design,
 * each thing goes home (`homeEdits`), as in Figma: after a cut where it stood among its brothers,
 * after a copy on top of all in its parent; its own x and y come with its markup. Nothing of it is
 * kept anywhere but on the clipboard: two tabs, two people, each paste reads its own.
 */
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import type { DesignSession } from "../designSession";
import { elementOfId, idOfElement } from "../elementIds";

/** How the canvas's clipboard names a copy's home: `CarriedHome` as JSON. */
export const HOME_TYPE = "application/x-design-home";

export interface CarriedHome {
  readonly design: string;
  readonly screen: string;
  readonly cut: boolean;
  readonly things: ReadonlyArray<{
    readonly html: string;
    /** Its parent's lasting id; null for the page's body. */
    readonly parent: string | null;
    /** The nearest brother before it that was not copied with it, by its lasting id; null: first. */
    readonly after: string | null;
  }>;
}

/** The home of `nodes` of `screen`, each with its markup, as `HOME_TYPE` carries it. */
export function copiedHome(
  state: DesignSession,
  screen: string,
  things: ReadonlyArray<{ readonly node: NodeId; readonly html: string }>,
  cut: boolean,
): string | null {
  const tree = state.tree(screen);
  if (!tree) return null;
  const taken = new Set(things.map((thing) => thing.node));
  const id = (node: NodeId | null) =>
    node === null || node === tree.body ? null : idOfElement(state, screen, node);
  const carried = things.map(({ node, html }) => {
    const parent = tree.nodes.get(node)?.parent ?? tree.body;
    const brothers = (tree.nodes.get(parent)?.children ?? []).filter(
      (child) => tree.nodes.get(child)?.tag,
    );
    const before = brothers.slice(0, brothers.indexOf(node)).filter((one) => !taken.has(one));
    return { html, parent: id(parent), after: id(before.at(-1) ?? null) };
  });
  // Without lasting ids nothing can be found again: no home.
  const lost = things.some(({ node }) => idOfElement(state, screen, node) === null);
  if (lost) return null;
  const home: CarriedHome = { design: state.path, screen, cut, things: carried };
  return JSON.stringify(home);
}

/** What `HOME_TYPE` carried, or null when it is not that. */
export function readHome(words: string | undefined): CarriedHome | null {
  if (words === undefined) return null;
  try {
    const read = JSON.parse(words) as Partial<CarriedHome> | null;
    return read !== null &&
      typeof read.design === "string" &&
      typeof read.screen === "string" &&
      typeof read.cut === "boolean" &&
      Array.isArray(read.things) &&
      read.things.every((thing) => typeof thing?.html === "string")
      ? (read as CarriedHome)
      : null;
  } catch {
    return null;
  }
}

/**
 * The edits that put each carried thing back home in this design, as one change, in their order;
 * null where it has no home here (another design, its page gone). Its parent gone, the page's
 * body; the brother before it gone, after a cut first among the brothers.
 */
export function homeEdits(
  state: DesignSession,
  home: CarriedHome,
): { readonly screen: string; readonly edits: ReadonlyArray<ScreenEdit> } | null {
  if (home.design !== state.path) return null;
  const tree = state.tree(home.screen);
  if (!tree) return null;
  // One insert for each run of things going to the same place, in their order.
  const runs: Array<{ parent: NodeId; after: NodeId | null; html: string[] }> = [];
  for (const thing of home.things) {
    const parent =
      thing.parent === null
        ? tree.body
        : (elementOfId(state, home.screen, thing.parent) ?? tree.body);
    const after =
      !home.cut || thing.after === null ? null : elementOfId(state, home.screen, thing.after);
    const last = runs.at(-1);
    if (last && last.parent === parent && last.after === after) last.html.push(thing.html);
    else runs.push({ parent, after, html: [thing.html] });
  }
  const edits: ScreenEdit[] = [];
  // Inserted from the last run back, so a run's place is never moved by one put in before it.
  for (const run of runs.toReversed()) {
    const children = tree.nodes.get(run.parent)?.children ?? [];
    const index = !home.cut
      ? children.length
      : run.after === null || !children.includes(run.after)
        ? 0
        : children.indexOf(run.after) + 1;
    edits.push({ kind: "insert", parent: run.parent, index, html: run.html.join("\n") });
  }
  return { screen: home.screen, edits };
}
