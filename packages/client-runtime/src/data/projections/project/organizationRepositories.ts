/**
 * Every application's repositories as HQ last listed them, for the screen that draws them all.
 *
 * @module data/projections/project/organizationRepositories
 */
import type { HqAppRepositories } from "@t3tools/shared/hqStream";

import { hqRepositoriesScope, repositoriesDemand } from "../../families/hqRepositories.ts";
import type { Projection } from "../../store.ts";
import type { OrganizationRepositoriesRead } from "./index.ts";
import { sameValue } from "../equal.ts";

export const repositoriesOfOrganization: Projection<string, OrganizationRepositoriesRead> = {
  name: "organizationRepositories",
  keyOf: (orgId) => orgId,
  demand: (_read, orgId) => [repositoriesDemand(orgId)],
  derive: (read, orgId) => {
    const scope = hqRepositoriesScope(orgId);
    const { ids } = read.members(scope);
    const apps: Record<string, HqAppRepositories["repos"]> = {};
    for (const appId of ids) {
      const fact = read.fact("hqRepositories", appId);
      if (fact.kind === "known") apps[appId] = fact.value.repos;
    }
    return {
      apps,
      complete: read.coverage(scope) === "complete" && ids.every((appId) => appId in apps),
      failure: read.stream(scope).fault?.message ?? null,
    };
  },
  equals: sameValue,
};
