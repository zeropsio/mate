/**
 * Adding an environment to a group: what its form chooses before the one start HQ runs — a Mate's birth (`create-birth`) or a stage's or a production's
 * `environment` operation. Every step is HQ's on the person's token; nothing here acts.
 *
 * Production reserves its project and access only: its services arrive with an approved release.
 * Other environments use a tier read from the group repo (`recipeTier.ts`).
 *
 * Pure: no network (rule R1).
 *
 * @module createEnvironment
 */

import type { RecipeTier, ReadTierFacts } from "@t3tools/shared/hqRecipe";

/**
 * Where the new environment's application comes from.
 *
 * - `tier`: a tier of the group repo, as `main` holds it. HQ reads and converts it for the platform.
 * - `none`: no application yet. The agent is the first thing in the
 *   environment and sets the rest up — which is the whole point of having one.
 *
 * There is no third option any more. The group repo is the one place a
 * group's shape is written down (D13); cloning a sibling's export carried
 * service shapes without their build setup, so it produced environments that
 * looked created and could not build.
 */
export type EnvironmentRecipeChoice =
  | {
      readonly kind: "tier";
      readonly tier: RecipeTier;
      readonly revision: string;
      readonly yaml: string;
      readonly tierFacts: ReadTierFacts;
    }
  | { readonly kind: "none" };
