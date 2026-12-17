/** Change row copy and the delivery of a merged change. */
import {
  type AppProduction,
  type SetupMerged,
  setupMergedWhere,
} from "@t3tools/client-runtime/zerops/phaseWords";

/** Where a merged change went, as its row says it. */
export type MergedChangeWhere =
  /**
   * A change to the setup repository: where it goes by its application's Production and HQ's
   * verdict on its merge, as its card says it (`setupMergedWhere`).
   */
  | {
      readonly kind: "setup";
      readonly production: AppProduction | undefined;
      readonly merged?: SetupMerged | undefined;
    }
  /**
   * The release that took it; `live` where production runs it or a newer release over it; `at`,
   * when that release was made.
   */
  | {
      readonly kind: "released";
      readonly tag: string;
      readonly live: boolean;
      readonly at?: string | undefined;
    }
  | { readonly kind: "live" }
  | { readonly kind: "on-stage" }
  | { readonly kind: "deploying-to-stage" }
  /** The stage's deploy of it failed: it is merged, and the stage does not run it. */
  | { readonly kind: "failed-on-stage" }
  /** Production runs a release, and none took it yet. */
  | { readonly kind: "waits-for-production" }
  /** Nowhere to wait: no production, or production runs no release yet (its own line says so). */
  | { readonly kind: "merged" }
  /**
   * Production is deployed outside Mate (`GroupFlowProduction`'s `outside`): on
   * `main` it waits for no release here. Said as merged: nobody here knows whether it is live.
   */
  | { readonly kind: "on-main" };

/** "Live in v0.1.3", "On stage", "Merged · waits for production", "Merged". */
export function mergedChangeWords(where: MergedChangeWhere): string {
  switch (where.kind) {
    case "setup":
      return setupMergedWhere(where.production, where.merged) ?? "Merged";
    case "released":
      return where.live ? `Live in ${where.tag}` : `In ${where.tag}`;
    case "live":
      return "Live";
    case "on-stage":
      return "On stage";
    case "deploying-to-stage":
      return "Deploying to stage…";
    case "failed-on-stage":
      return "Didn't reach Stage";
    case "waits-for-production":
      return "Merged · waits for production";
    case "merged":
    case "on-main":
      return "Merged";
  }
}

/** A change's row line: whose, then its state — "Juno · Ready to merge"; its state alone unnamed. */
export function changeRowLine(mate: string | undefined, words: string): string {
  return mate === undefined ? words : `${mate} · ${words}`;
}
