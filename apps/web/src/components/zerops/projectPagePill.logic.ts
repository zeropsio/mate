/**
 * Which pill a project's page off the chat stands (navigation I1, I6): the current Mate's pill where
 * the project has one, else the project's own pill with no Mate part, and the level the person
 * stands on for that page. The project's own page (every tab, a Mate's settings) stands on the
 * project. A place's page, a change's page and its Delete page stand on neither, so every part's
 * press goes to its page. The Board's page has no pill: its line holds its close alone.
 *
 * Pure: `ProjectPagePill` mounts this answer.
 */
import type { BarHere } from "@t3tools/client-runtime/zerops/mateBar";

/** A project's page off the chat that stands the pill. */
export type ProjectPage = "project" | "place" | "change" | "delete";

const HERE: Readonly<Record<ProjectPage, BarHere>> = {
  project: "project",
  place: null,
  change: null,
  delete: null,
};

export type ProjectPagePillAnswer<M> =
  | { readonly bar: "mate"; readonly current: M; readonly here: BarHere }
  | { readonly bar: "project"; readonly here: BarHere };

/** @param current the project's current Mate (`useCurrentMate`); undefined where there is none */
export function projectPagePill<M>(
  page: ProjectPage,
  current: M | undefined,
): ProjectPagePillAnswer<M> {
  const here = HERE[page];
  return current === undefined ? { bar: "project", here } : { bar: "mate", current, here };
}
