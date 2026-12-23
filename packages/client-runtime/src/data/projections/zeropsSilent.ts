/** Whether Zerops itself is silent, as the account line says it: never by its search alone. */
import { readById } from "../families/index.ts";
import { projectsScope } from "../families/project.ts";
import { linkKeys } from "../model.ts";
import type { Projection } from "../store.ts";
import { hqLinkOf } from "./hqLink.ts";

/**
 * Whether Zerops answers this page nothing it asks: a read by id a reader holds failed twice in a
 * row while HQ answers. Its search says nothing of it: it is late by nature, and nobody waits for
 * it. With HQ silent too it is this browser that is offline, which HQ's own line says.
 */
export const zeropsSilent: Projection<string, boolean> = {
  name: "zeropsSilent",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    hqLinkOf(read, orgId).kind === "live" &&
    // The roster stands from its first plain read: none of it after two attempts is that read failing.
    read
      .unanswered(linkKeys.zerops(orgId))
      .some(
        (scope) =>
          readById(scope) || (scope === projectsScope(orgId) && read.coverage(scope) === "unknown"),
      ),
  equals: Object.is,
};
