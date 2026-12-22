/**
 * Zerops app versions, observed as what each service runs: one project's `ACTIVE` membership
 * paired with its status-unfiltered updates (`registration-formats.jsonl`), registered while a
 * surface draws that project's stop; the organization's whole list is never read at once. Replacing a service's
 * active version arrives as one membership frame (`add:[new], delete:[old]`) and one update frame
 * (old `BACKUP`, new `ACTIVE`), in either order. Leaving the active scope is a
 * version no longer active, nothing about its existence.
 *
 * @module data/families/version
 */
import { appVersionStatusOf } from "../../zerops/platformStatus.ts";
import type { ScopeKey } from "../model.ts";
import type { FamilySpec, ScopeOwner } from "./spec.ts";
import type { VersionValue } from "../../zerops/serviceVersion.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly version: VersionValue;
  }
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

/** The row's `_version`, the platform's ordering of its observations; `null` where it has none. */
const versionOf = (raw: Record<string, unknown>): number | null =>
  typeof raw._version === "number" ? raw._version : null;

function readVersion(raw: unknown): VersionValue | null {
  if (typeof raw !== "object" || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const id = text(row.id);
  const projectId = text(row.projectId);
  const serviceId = text(row.serviceStackId);
  const status = text(row.status);
  if (id === null || projectId === null || serviceId === null || status === null) return null;
  return { id, projectId, serviceId, status: appVersionStatusOf(status), source: text(row.source) };
}

const organization = (orgId: string) => ({ name: "clientId", operator: "eq", value: orgId });
/** One project's active versions: its list and its update stream both. */
const activeOf = ({ orgId, ownerId }: ScopeOwner) => [
  organization(orgId),
  { name: "projectId", operator: "eq", value: ownerId ?? "" },
  { name: "status", operator: "eq", value: "ACTIVE" },
];

/** One project's active versions, read live while a stop of it is drawn. */
export const PROJECT_VERSIONS = "project-versions";

/**
 * Several projects' active versions read together while one surface draws them all: its owner is
 * the projects' ids, sorted and joined with `,`.
 */
export const PROJECTS_VERSIONS = "projects-versions";
/** Several projects' active versions: one list/update pair filtered by the set. */
const activeOfSet = ({ orgId, ownerId }: ScopeOwner) => [
  organization(orgId),
  { name: "projectId", operator: "in", value: (ownerId ?? "").split(",") },
  { name: "status", operator: "eq", value: "ACTIVE" },
];

/** The listing of one version read by id (`GET /app-version/{id}`), held while a stop needs it. */
const BY_ID = "version";

export const versionFamily: FamilySpec<"version"> = {
  family: "version",
  authority: "zerops",
  // Never demanded itself: a project's active versions are its own listing (`PROJECT_VERSIONS`).
  scope: { source: "zerops", suffix: "active", leaving: "removed", demand: "detail" },
  indexes: [
    /**
     * The version each service runs, by service: a row that says `ACTIVE` while the active scope
     * has not let it go. Whichever of the two frames of a replacement comes first, the old one
     * stops counting and the new one starts.
     */
    {
      name: "active",
      keyOf: (value, listed) =>
        value.status === "ACTIVE" && listed !== "removed" ? value.serviceId : null,
    },
  ],
  zerops: {
    entity: "app-version",
    membership: activeOf,
    updates: activeOf,
    decode: (raw) => {
      const value = readVersion(raw);
      return value === null
        ? null
        : { id: value.id, value, version: versionOf(raw as Record<string, unknown>) };
    },
  },
  details: [
    {
      // The project's active versions through a project-filtered list/update pair; Zerops has no
      // GET of them, so a refused pair refuses the listing. A version leaving it is no longer
      // active: its replacement's `BACKUP` is the list's delete, never an update the filter hides.
      suffix: PROJECT_VERSIONS,
      leaving: "removed",
      zerops: { subscription: activeOf },
    },
    {
      // Several projects' active versions (the menu's applications): one pair, never one per
      // project. Refused, its readers ask each project's own listing (`applicationsReads`).
      suffix: PROJECTS_VERSIONS,
      leaving: "removed",
      setOf: PROJECT_VERSIONS,
      zerops: { subscription: activeOfSet },
    },
    {
      /**
       * One version the active versions do not hold — not listed yet, past their page limit, or
       * no longer active — read by id: its source, whatever its status. The platform answers one
       * it does not have with `400 appVersionNotFound` (`m0/vers-probe`), which refuses the read.
       */
      suffix: BY_ID,
      leaving: "removed",
      zerops: {
        path: ({ ownerId }) => `/app-version/${encodeURIComponent(ownerId ?? "")}`,
        items: (answer) =>
          typeof answer === "object" && answer !== null && "id" in answer ? [answer] : undefined,
      },
    },
  ],
};

/** One project's active versions, observed while a surface draws its stop. */
export const activeScope = (orgId: string, projectId: string): ScopeKey =>
  `zerops:${orgId}:${PROJECT_VERSIONS}:${projectId}`;

/** Every set of projects' active versions, by the prefix their scopes share. */
export const projectsVersionsPrefix = (orgId: string) =>
  `zerops:${orgId}:${PROJECTS_VERSIONS}` as const;

/** Several projects' active versions, their ids sorted, observed while one surface draws them. */
export const projectsVersionsScope = (orgId: string, projectIds: ReadonlyArray<string>): ScopeKey =>
  `${projectsVersionsPrefix(orgId)}:${projectIds.join(",")}`;

/** One version read by id, observed while a stop needs it. */
export const versionScope = (orgId: string, versionId: string): ScopeKey =>
  `zerops:${orgId}:${BY_ID}:${versionId}`;
