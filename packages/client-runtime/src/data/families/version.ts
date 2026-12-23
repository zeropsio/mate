/**
 * The source of one app version (`GIT`, `CLI`, or `NONE` for the no-code version a runtime starts
 * with), read by id (`GET /app-version/{id}`) while a stop runs a version no row states the source
 * of: the plain list of a project's services states it, a pushed row leaves it out. A version's
 * source never changes, so one answer stands. The platform answers a version it does not have with
 * `400 appVersionNotFound` (`m0/vers-probe`), which refuses the read.
 *
 * @module data/families/version
 */
import type { VersionValue } from "../../zerops/serviceVersion.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import type { ProjectionReads } from "../store.ts";
import { sameStatus } from "../../zerops/platformStatus.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly version: VersionValue;
  }
}

/** The version's row as its source says it; `null` for an answer that is no row of a version. */
function readVersion(raw: unknown): VersionValue | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, source } = raw as Readonly<Record<string, unknown>>;
  if (typeof id !== "string" || id === "") return null;
  return { source: typeof source === "string" && source !== "" ? source : null };
}

export const versionFamily: FamilySpec<"version"> = {
  family: "version",
  authority: "zerops",
  scope: { source: "zerops", suffix: "version", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => `/app-version/${encodeURIComponent(ownerId)}`,
    decode: readVersion,
    freshMs: null,
  },
};

/** One version read by id, observed while a stop needs it. */
export const versionScope = (orgId: string, versionId: string): ScopeKey =>
  scopeOf(versionFamily, orgId, versionId);

/**
 * Whether a pushed row says a version's pipeline moved: the process that builds it changed its
 * status, or a service started to run it.
 */
export function versionMoved(
  versionId: string | null,
  row: Row,
  previous: ProjectionReads,
): boolean {
  if (row.family === "process") {
    if (row.value.appVersion?.id !== versionId) return false;
    const held = previous.fact("process", row.id);
    return held.kind !== "known" || !sameStatus(held.value.status, row.value.status);
  }
  if (row.family !== "service" || row.value.activeAppVersion?.id !== versionId) return false;
  const held = previous.fact("service", row.id);
  return held.kind !== "known" || held.value.activeAppVersion?.id !== versionId;
}
