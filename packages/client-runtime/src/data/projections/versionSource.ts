/**
 * The source of one app version, as its project's active versions state it: `GIT`, `CLI`,
 * or `NONE` for the no-code version a runtime starts with. A version they do not hold is unknown
 * until their list first answers — it may bring it — and after that awaited: it is read by id
 * (`versionScope`), which states it whatever its status, or says the platform does not have it.
 * Every wait ends in an answer or a named failure, never a clock.
 *
 * @module data/projections/versionSource
 */
import { activeScope, versionScope } from "../families/version.ts";
import { linkKeys } from "../model.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import type { VersionSource } from "../../zerops/serviceVersion.ts";

export const versionSource: Projection<
  { readonly orgId: string; readonly projectId: string; readonly versionId: string },
  VersionSource
> = {
  name: "versionSource",
  keyOf: ({ orgId, projectId, versionId }) => `${orgId}/${projectId}/${versionId}`,
  derive: (read, { orgId, projectId, versionId }) => {
    const fact = read.fact("version", versionId);
    if (fact.kind === "known") return { kind: "known", source: fact.value.source };
    const byId = versionScope(orgId, versionId);
    if (read.stream(byId).phase === "refused") return { kind: "not-listed" };
    // Its one row answered, and the family could not read it: the answer's own word.
    if (read.coverage(byId) === "partial") return { kind: "unreadable" };
    const refused = [
      read.stream(linkKeys.zerops(orgId)),
      read.stream(activeScope(orgId, projectId)),
    ].some((stream) => stream.phase === "refused");
    if (refused) return { kind: "refused" };
    return read.coverage(activeScope(orgId, projectId)) === "unknown"
      ? { kind: "unknown" }
      : { kind: "awaited" };
  },
  equals: sameValue,
};
