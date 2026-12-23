/**
 * Where a page sits, outermost first — a containment trail, never a way back to wherever the person
 * came from (the owner, 2026-09-19: a first crumb that went to "some random convo" looked like it
 * knew). Overview, then the page's own place: "Overview / Production". The page's pill names its
 * project, so the trail holds no step of it (navigation I8, one way up). Overview opens; the last
 * step is this page.
 *
 * Pure: no React.
 */
import { PROJECTS_PAGE_NAME } from "../projects/projectsView.logic";

/** Where a step of the trail leads; `undefined` on the trail's last step, the page itself. */
type TrailTarget = { readonly kind: "overview" };

interface TrailStep {
  readonly label: string;
  readonly to: TrailTarget | undefined;
}

/**
 * A page's trail. `here` is the page's own name — "Production", a stage's name, a change's number,
 * "Board" — and `undefined` while unread: the trail is then the page of all projects alone, which still opens.
 */
export function pageTrail(input: { readonly here?: string | undefined }): ReadonlyArray<TrailStep> {
  const overview: TrailStep = { label: PROJECTS_PAGE_NAME, to: { kind: "overview" } };
  const { here } = input;
  return here === undefined ? [overview] : [overview, { label: here, to: undefined }];
}
