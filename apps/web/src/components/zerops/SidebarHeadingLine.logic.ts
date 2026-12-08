/**
 * What this tab watched land on a project's places (D′), which stands on the places tag of the
 * project's row (`SidebarProjectSites.tsx`) for {@link LANDING_MS} while the tag is calm. What each
 * place is doing is its tag's (`projectSites`).
 *
 * Pure: no clock of its own, no platform globals.
 */
import type { ChipState } from "@t3tools/client-runtime/data/projections/place";
import type { SitesLine } from "@t3tools/client-runtime/data/projections/project";

/** How long "is live" and "is up" stand on the tag before it folds. */
export const LANDING_MS = 4_000;

/** What this tab watched land, standing on the tag for {@link LANDING_MS}. */
export type HeadingLanding =
  | { readonly kind: "live"; readonly version: string }
  | { readonly kind: "up"; readonly name: string };

/** Production's pill states that serve something a release was cut from. */
const RELEASED: ReadonlySet<ChipState> = new Set(["ok", "waiting"]);

/**
 * What landed between two readings, as this tab watched it: a release on its way now served
 * ("v2.4.0 is live"), production's first build serving ("v0.1.0 is live"), a stage that was
 * coming up now serving ("Stage is up"). Nothing where this tab did not see it on its way.
 */
export function headingLanding(
  before: SitesLine | undefined,
  after: SitesLine,
): HeadingLanding | undefined {
  if (before === undefined) return undefined;
  const was = before.production;
  const now = after.production?.chip;
  if (
    after.production?.git === undefined &&
    now !== undefined &&
    RELEASED.has(now.state) &&
    now.version !== undefined
  ) {
    if (was?.chip?.state === "releasing" || was?.coming?.kind === "coming") {
      return { kind: "live", version: now.version };
    }
  }
  for (const stage of after.stages) {
    // Up only where it serves: a coming-up window that ended is not a landing.
    if (stage.git !== undefined || stage.coming !== undefined || !stage.serves) continue;
    const earlier = before.stages.find((entry) => entry.projectId === stage.projectId);
    if (earlier?.coming?.kind === "coming") {
      return { kind: "up", name: stage.word };
    }
  }
  return undefined;
}
