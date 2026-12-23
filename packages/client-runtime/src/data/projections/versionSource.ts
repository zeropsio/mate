/**
 * The source of one app version as its read by id states it (`versionScope`): `GIT`, `CLI`, or
 * `NONE` for the no-code version a runtime starts with. It is asked only for a version no row of
 * its service states the source of. Every wait ends in an answer or a named failure, never a clock.
 *
 * @module data/projections/versionSource
 */
import { versionScope } from "../families/version.ts";
import { linkKeys } from "../model.ts";
import type { Projection } from "../store.ts";
import { streamTrouble } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import type { VersionSource } from "../../zerops/serviceVersion.ts";

export const versionSource: Projection<
  { readonly orgId: string; readonly versionId: string },
  VersionSource
> = {
  name: "versionSource",
  keyOf: ({ orgId, versionId }) => `${orgId}/${versionId}`,
  derive: (read, { orgId, versionId }) => {
    const fact = read.fact("version", versionId);
    if (fact.kind === "known") return { kind: "known", source: fact.value.source };
    const stream = read.stream(versionScope(orgId, versionId));
    if (stream.phase === "refused") return { kind: "not-listed" };
    if (read.stream(linkKeys.zerops(orgId)).phase === "refused") return { kind: "refused" };
    return streamTrouble(stream) === "stopped" ? { kind: "unreadable" } : { kind: "awaited" };
  },
  equals: sameValue,
};
