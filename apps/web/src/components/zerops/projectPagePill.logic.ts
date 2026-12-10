/**
 * Which pill a project's page off the chat stands (navigation I1, I6): the current Mate's pill where
 * the project has one, else the project's own pill with no Mate part, and the level the person
 * stands on for that page. The project's own page (every tab, a Mate's settings) stands on the
 * project, whose press unfolds its places. A place's page and a change's page stand on none of the
 * three levels, so every part's press goes to its level. The Board's page stands on the Board.
 *
 * Pure: `ProjectPagePill` mounts this answer.
 */
import type { PillHere } from "@t3tools/client-runtime/zerops/pillParts";

/** A project's page off the chat that stands the pill. */
export type ProjectPage = "project" | "board" | "place" | "change";

const HERE: Readonly<Record<ProjectPage, PillHere>> = {
  project: "project",
  board: "board",
  place: null,
  change: null,
};

export type ProjectPagePillAnswer<M> =
  | { readonly bar: "mate"; readonly current: M; readonly here: PillHere }
  | { readonly bar: "project"; readonly here: PillHere };

/** @param current the project's current Mate (`useCurrentMate`); undefined where there is none */
export function projectPagePill<M>(
  page: ProjectPage,
  current: M | undefined,
): ProjectPagePillAnswer<M> {
  const here = HERE[page];
  return current === undefined ? { bar: "project", here } : { bar: "mate", current, here };
}
