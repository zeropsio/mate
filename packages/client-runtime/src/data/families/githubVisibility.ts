/** Whether GitHub shows a repository to anyone, read once per address from its public API with no sign-in. */
import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";
interface GithubVisibility {
  readonly address: string;
  /** `hidden`: GitHub answered 404 to a reader with no sign-in, so the repository is private or gone. */
  readonly visibility: "public" | "hidden";
}
declare module "../model.ts" {
  interface FamilyValues {
    readonly githubVisibility: GithubVisibility;
  }
}
export const githubVisibilityFamily: FamilySpec<"githubVisibility"> = {
  family: "githubVisibility",
  // A browser-side read like the location latency sample: no HQ or Mate stream carries it.
  authority: "zerops",
  scope: {
    source: "zerops",
    suffix: "github-visibility",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // A read or failed answer serves a remount: it is never asked again.
    released: "kept",
  },
};
export const githubVisibilityScope = (address: string): ScopeKey =>
  scopeOf(githubVisibilityFamily, "github", address);
