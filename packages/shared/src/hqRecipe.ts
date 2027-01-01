/**
 * An application's recipe in HQ (SPEC §3.2c): the import files its environments and its Mates are
 * made from, one per tier, on the `main` of its recipe repository `<appId>/group` — laid out as main's
 * group repository was: `<n> — <Title>/import.yaml`, with a `README.md` beside each and one at the
 * top. HQ keeps no `environments.yaml`: it holds the environments itself.
 *
 * A Mate proposes the tiers `main` lacks as a change of its own titled {@link RECIPE_PROPOSAL_TITLE};
 * Core lands one that only adds files by itself (HQ's `permissions.ts` `land_recipe`), a person
 * merges one that edits a file, and Core closes an empty one.
 *
 * A person reads each tier, on `main`, in the application's stream (`recipe:<tier>`, `hqStream.ts`)
 * as a {@link RecipeTierResponse}: `absent` when the file is not there or declares no service.
 * A Mate reads its own application's tier at `GET /api/mate/recipe/:tier`, where a tier HQ has not
 * read is a refusal: `503 recipe_pending`, or `413 too_large` past the read's bound.
 *
 * @module hqRecipe
 */
import * as Schema from "effect/Schema";

import { TierFacts } from "./hqTierFacts.ts";
import { Sha } from "./hqChanges.ts";

/**
 * The exact title zcp gives a Mate's proposal of the tiers `main` lacks. The client knows that
 * proposal by it: a part or scale proposal is a recipe change too, and once `main` holds a tier
 * one can stand open beside a proposal of the tiers it still lacks (a Stage's, say).
 */
export const RECIPE_PROPOSAL_TITLE = "Set up the app's environments";

/**
 * What the title of a design's own change starts with. The Mate's server opens it in the recipe
 * repository to merge one design alone, and HQ's rows do not say what a change holds: the client
 * knows it by this.
 */
export const DESIGN_CHANGE_TITLE = "Design: ";

export const RECIPE_TIERS = ["mate", "stage", "production"] as const;
export const RecipeTier = Schema.Literals(RECIPE_TIERS);
export type RecipeTier = typeof RecipeTier.Type;

/** Each tier's import file in the recipe repository: a Mate's, a stage's, a production's. */
export const RECIPE_TIER_PATHS: { readonly [T in RecipeTier]: string } = {
  mate: "0 — AI Agent/import.yaml",
  stage: "3 — Stage/import.yaml",
  production: "4 — Small Production/import.yaml",
};

export const RecipeTierResponse = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("present"),
    importYaml: Schema.String,
    /** The `main` it was read on. */
    mainHead: Sha,
    tierFacts: Schema.optionalKey(TierFacts),
  }),
  Schema.Struct({ state: Schema.Literal("absent") }),
  /** HQ has not read this `main` yet, could not read it, or its file is past the read's bound. */
  Schema.Struct({ state: Schema.Literals(["pending", "unreadable", "too_large"]) }),
]);
export type RecipeTierResponse = typeof RecipeTierResponse.Type;

/** A tier HQ read on `main`: its file, or that there is none. */
export type RecipeTierRead = Extract<RecipeTierResponse, { readonly state: "present" | "absent" }>;
/** Why HQ has no answer for a tier: never "no such tier". */
export type RecipeTierUnread = Exclude<RecipeTierResponse, RecipeTierRead>["state"];

/** The tier a Stage would be made from now, where its recipe moved since its person saw it. */
export interface MovedRecipe {
  readonly revision: string | undefined;
  readonly importYaml: string | undefined;
  readonly tierFacts?: TierFacts | undefined;
}

export type ReadTierFacts = Extract<TierFacts, { readonly corePackage: string }>;

export function readTierFacts(facts: TierFacts | undefined): ReadTierFacts | undefined {
  return facts?.services !== undefined && facts.services.every(({ hostname }) => hostname !== "")
    ? facts
    : undefined;
}
