/**
 * The active version that the service reports (`serviceVersionOf`). If the row omits its name,
 * a retained process can supply it for that same version.
 *
 * @module data/projections/serviceRuns
 */
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import {
  serviceVersionOf,
  type ZeropsServiceDeployedVersion,
} from "../../zerops/serviceVersion.ts";

/** `unread` until its row says; `absent` once that row left its project's listing or is gone. */
export type ServiceRuns = ZeropsServiceDeployedVersion | "unread" | "absent";

export const serviceRuns: Projection<
  { readonly orgId: string; readonly serviceId: string },
  ServiceRuns
> = {
  name: "serviceRuns",
  keyOf: ({ orgId, serviceId }) => `${orgId}/${serviceId}`,
  derive: (read, { serviceId }) => {
    const fact = read.fact("service", serviceId);
    // A service that left the listing is no longer one of its project's (`serviceProject`).
    if (
      fact.kind === "known" &&
      read.index("serviceProject", fact.value.projectId).has(serviceId)
    ) {
      const version = serviceVersionOf(fact.value);
      if (version.kind === "unread") return "unread";
      if (version.kind === "empty" || version.id === undefined)
        return { activeId: null, source: null, name: null };
      const runs = {
        activeId: version.id,
        source: version.source ?? null,
        name: version.name ?? null,
      };
      if (runs.name !== null) return runs;
      // A later attempt changes the service's variables. Its active id can still join the
      // exact version named by a retained process, without using the later attempt's name.
      for (const id of read.index("project", fact.value.projectId)) {
        const process = read.fact("process", id);
        if (
          process.kind === "known" &&
          process.value.serviceStackIds.includes(serviceId) &&
          process.value.appVersion?.id === runs.activeId &&
          process.value.appVersion.name
        )
          return { ...runs, name: process.value.appVersion.name };
      }
      return runs;
    }
    return fact.kind === "unknown" ? "unread" : "absent";
  },
  equals: sameValue,
};
