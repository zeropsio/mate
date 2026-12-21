/**
 * An application's open changes, with what HQ offers the reader on each: navigation's rows, or,
 * until HQ's navigation is read, the open ones among its detail's records, which carry the same
 * offers. On a cold load the detail of the conversation's application comes a second before the
 * organization's navigation: read off navigation alone, a Draft's card and its number in the text
 * came 0.8 s after the words and pushed them 212 px up.
 *
 * @module data/projections/appOpenChanges
 */
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { hqAppChangesScope, knownAppChanges } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { hqAppDetail } from "./hqAppDetail.ts";

interface AppKey {
  readonly orgId: string;
  readonly appId: string;
}

/** An open change's detail record as navigation's row of it says the same. */
function navigationRowOf({ acceptedVersion, ...change }: HqChange): HqNavigationChange {
  return {
    ...change,
    repos: change.repos.map((repo) => ({ ...repo, hasHead: repo.head !== null })),
    ...(acceptedVersion === undefined
      ? {}
      : {
          acceptedVersion: {
            ...acceptedVersion,
            heads: Object.fromEntries(acceptedVersion.repos.map(({ repo, head }) => [repo, head])),
          },
        }),
  };
}

/** Whether HQ's navigation said which applications have open changes: its word stands from then on. */
export const openChangesListed = (read: ProjectionReads, orgId: string): boolean =>
  read.coverage(hqAppChangesScope(orgId)) !== "unknown";

/**
 * Facts: `project.openChanges`. Question: which changes of the application are open, each as HQ
 * offers it to the reader; `undefined` until HQ said, or where it lists the application nowhere.
 * Demand: navigation, or the application's held detail.
 */
export const appOpenChanges: Projection<AppKey, ReadonlyArray<HqNavigationChange> | undefined> = {
  name: "appOpenChanges",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    if (read.members(hqAppChangesScope(orgId)).ids.includes(appId))
      return knownAppChanges(read, appId)?.changes;
    if (openChangesListed(read, orgId)) return undefined;
    const { changes, openChanges } = read.derived(hqAppDetail, { orgId, appId });
    const open = new Set(openChanges?.map(({ number }) => number));
    return changes?.filter(({ number }) => open.has(number)).map(navigationRowOf);
  },
  equals: sameValue,
};

/** Each application's open changes (`appOpenChanges`), by its id; absent where HQ has said none. */
export const appsOpenChanges: Projection<
  { readonly orgId: string; readonly appIds: ReadonlyArray<string> },
  Readonly<Record<string, ReadonlyArray<HqNavigationChange>>>
> = {
  name: "appsOpenChanges",
  keyOf: ({ orgId, appIds }) => JSON.stringify([orgId, appIds]),
  derive: (read, { orgId, appIds }) =>
    Object.fromEntries(
      appIds.flatMap((appId) => {
        const open = read.derived(appOpenChanges, { orgId, appId });
        return open === undefined ? [] : [[appId, open] as const];
      }),
    ),
  equals: sameValue,
};
