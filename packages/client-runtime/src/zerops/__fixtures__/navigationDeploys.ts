import { readNavigationEnvironments } from "../hq/environments.ts";

/**
 * Navigation's `deploys:<appId>` environments as the web reads them from whole ones: each with its
 * jobs' brief beside them, the outside production last. Design flows seed it from the same whole
 * environments their `app-deploys` rows carry.
 */
export function navigationEnvironmentsOf(environments: ReadonlyArray<unknown>) {
  const { environments: read, outside } = readNavigationEnvironments(environments);
  return [...read, ...(outside === undefined ? [] : [outside])];
}
