/**
 * Every application's repositories in brief as HQ's `repositories` scope says them (mate-hq
 * spec/live.md): one question for a screen that lists them all, read only while it is drawn. One
 * application's own surfaces read its `app-detail`.
 *
 * @module data/families/hqRepositories
 */
import { HqAppRepositories } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqRepositories: HqAppRepositories;
  }
}

export const hqRepositoriesFamily: FamilySpec<"hqRepositories"> = {
  family: "hqRepositories",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-repositories",
    leaving: "removed",
    demand: "detail",
    // Kept through a release: Code shown again draws the repositories while HQ says them again.
    released: "kept",
  },
  hq: organizationRecords("repositories", "repos:", Schema.decodeUnknownOption(HqAppRepositories)),
};

/** The organization is the scope's one owner. */
export const hqRepositoriesScope = (orgId: string): ScopeKey =>
  scopeOf(hqRepositoriesFamily, orgId, orgId);

export const repositoriesDemand = (orgId: string) =>
  ({ family: "hqRepositories", ownerId: orgId }) as const;
