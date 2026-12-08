/**
 * What a project's places are doing as this tab watches them (D′): the facts the environment tag
 * on the project's row speaks from (`SidebarProjectSites.logic.ts`), and what this tab watched
 * land, which stands on the tag for {@link LANDING_MS}.
 *
 * Pure: no clock of its own, no platform globals.
 */
import type { GitDelivery, StopComing } from "@t3tools/client-runtime/zerops";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";

import type { ChipState, ProductionChip } from "@t3tools/client-runtime/data/projections/place";

/** How long "is live" and "is up" stand on the tag before it folds. */
export const LANDING_MS = 4_000;

/** What the tag is made of, besides what only this tab saw land (`HeadingLanding`). */
export interface HeadingLineInput {
  /** `undefined` where the project has no production, nor one on its way. */
  readonly production:
    | {
        readonly projectId: string | undefined;
        readonly git?: GitDelivery | undefined;
        /** Its pill, as the heading draws it; `undefined` while unread. */
        readonly chip: ProductionChip | undefined;
        readonly coming: StopComing | undefined;
        /** A build or deploy of it runs now, as Zerops says (`runningWork`). */
        readonly building: boolean;
      }
    | undefined;
  readonly stages: ReadonlyArray<{
    readonly git?: GitDelivery | undefined;
    readonly projectId: string;
    readonly name: string;
    readonly coming: StopComing | undefined;
    /** It serves: a deploy ran and it has a public address (`stopServes`). */
    readonly serves: boolean;
    /** A build or deploy of it runs now, as Zerops says (`runningWork`). */
    readonly building: boolean;
  }>;
}

/** What this tab watched land, standing on the tag for {@link LANDING_MS}. */
export type HeadingLanding =
  | { readonly kind: "live"; readonly version: string }
  | { readonly kind: "up"; readonly name: string };

/** "Stage", or the stage's own name where the project has several. */
export const stageWord = (stages: ReadonlyArray<unknown>, name: string) =>
  stages.length > 1 ? environmentTitle("stage", name) : "Stage";

/** Production's pill states that serve something a release was cut from. */
const RELEASED: ReadonlySet<ChipState> = new Set(["ok", "waiting"]);

/**
 * What landed between two readings, as this tab watched it: a release on its way now served
 * ("v2.4.0 is live"), production's first build serving ("v0.1.0 is live"), a stage that was
 * coming up now serving ("Stage is up"). Nothing where this tab did not see it on its way.
 */
export function headingLanding(
  before: HeadingLineInput | undefined,
  after: HeadingLineInput,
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
      return { kind: "up", name: stageWord(after.stages, stage.name) };
    }
  }
  return undefined;
}
