/**
 * Zerops services: every service of the organization, each as the platform's rows say it,
 * observed by one registration pair for the whole organization — never one read per project. A
 * push folds into the row held (`merge`): the recorded update frames carry a service's identity and
 * status alone. A service that leaves the organization's listing stays one of its project's until
 * its owner says it is gone (its not-found) or not the viewer's (403): one listing that omits it
 * deletes nothing.
 *
 * @module data/families/service
 */
import { projectProcessEnded } from "./process.ts";
import { SERVICE_DOWN_WORDS, serviceStatusOf } from "../../zerops/platformStatus.ts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ServiceValue } from "../../zerops/projectServices.ts";
import type { ScopeKey } from "../model.ts";
import { scopeOf, type DetailListing, type FamilySpec, type ScopeOwner } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly service: ServiceValue;
  }
}

/** Only evidence consumed by service projections crosses into account memory. */
const optionalString = Schema.optionalKey(Schema.String);
const optionalNullableString = Schema.optionalKey(Schema.NullOr(Schema.String));
const optionalNumber = Schema.optionalKey(Schema.NullOr(Schema.Finite));
const GitIntegration = Schema.Struct({
  isActive: Schema.optionalKey(Schema.Boolean),
  eventType: optionalString,
  branchName: optionalNullableString,
  tagName: optionalNullableString,
  commit: optionalNullableString,
  repositoryFullName: optionalNullableString,
});
const Resource = Schema.Struct({
  cpuCoreCount: optionalNumber,
  memoryGBytes: optionalNumber,
  diskGBytes: optionalNumber,
});
const Row = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  name: Schema.String,
  status: Schema.String,
  clientId: optionalString,
  _version: optionalNumber,
  isSystem: Schema.optionalKey(Schema.Boolean),
  subdomainAccess: Schema.optionalKey(Schema.Boolean),
  ports: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        port: Schema.Finite,
        protocol: optionalString,
        scheme: optionalString,
        httpSupport: Schema.optionalKey(Schema.Boolean),
        httpRouting: Schema.optionalKey(Schema.Boolean),
        portRouting: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  ),
  serviceStackTypeInfo: Schema.optionalKey(
    Schema.Struct({
      serviceStackTypeName: optionalString,
      serviceStackTypeCategory: optionalString,
    }),
  ),
  base: optionalString,
  versionNumber: optionalString,
  mode: optionalNullableString,
  created: optionalString,
  lastUpdate: optionalString,
  activeAppVersion: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        id: optionalString,
        name: optionalNullableString,
        status: optionalString,
        source: optionalString,
        created: optionalString,
        lastUpdate: optionalString,
        activationDate: optionalNullableString,
        githubIntegration: Schema.optionalKey(Schema.NullOr(GitIntegration)),
        gitlabIntegration: Schema.optionalKey(Schema.NullOr(GitIntegration)),
        publicGitSource: Schema.optionalKey(
          Schema.NullOr(
            Schema.Struct({
              branchName: optionalNullableString,
              repositoryUrl: optionalNullableString,
            }),
          ),
        ),
      }),
    ),
  ),
  githubIntegration: Schema.optionalKey(Schema.NullOr(GitIntegration)),
  gitlabIntegration: Schema.optionalKey(Schema.NullOr(GitIntegration)),
  currentAutoscaling: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        verticalAutoscaling: Schema.optionalKey(
          Schema.NullOr(
            Schema.Struct({
              minResource: Schema.optionalKey(Schema.NullOr(Resource)),
              maxResource: Schema.optionalKey(Schema.NullOr(Resource)),
              cpuMode: optionalNullableString,
              startCpuCoreCount: optionalNumber,
            }),
          ),
        ),
        horizontalAutoscaling: Schema.optionalKey(
          Schema.NullOr(
            Schema.Struct({
              minContainerCount: optionalNumber,
              maxContainerCount: optionalNumber,
            }),
          ),
        ),
      }),
    ),
  ),
  userData: Schema.optionalKey(Schema.Unknown),
});
const decodeRow = Schema.decodeUnknownOption(Row);
const Variable = Schema.Struct({ key: Schema.String, content: optionalNullableString });
const decodeVariable = Schema.decodeUnknownOption(Variable);

/** Deploy labels belong to listing evidence; full variables have their own demanded family. */
const KEPT_VARIABLES: ReadonlySet<string> = new Set(["appVersionId", "appVersionName"]);

function valueOf(row: typeof Row.Type): ServiceValue {
  const { _version: _ignored, userData, status, ...rest } = row;
  const fields = { ...rest, status: serviceStatusOf(status) };
  if (!Array.isArray(userData)) return fields;
  const kept = userData.flatMap((entry: unknown) => {
    const variable = Option.getOrUndefined(decodeVariable(entry));
    return variable !== undefined && KEPT_VARIABLES.has(variable.key)
      ? [{ key: variable.key, content: variable.content ?? null }]
      : [];
  });
  return { ...fields, userData: kept };
}

const said = (value: string | null | undefined): string | undefined => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? undefined : trimmed;
};

/**
 * The version a row says the service runs, with its source and its name where the row says them:
 * the version's own name, else the row's `appVersionName` while `appVersionId` is that version (`runsOf`).
 */
function activeVersionOf(
  value: ServiceValue,
):
  | { readonly id: string; readonly name: string | undefined; readonly source: string | undefined }
  | undefined {
  const id = said(value.activeAppVersion?.id);
  if (id === undefined) return undefined;
  const variable = (key: string) =>
    said(value.userData?.find((entry) => entry.key === key)?.content);
  return {
    id,
    source: said(value.activeAppVersion?.source),
    name:
      said(value.activeAppVersion?.name) ??
      (variable("appVersionId") === id ? variable("appVersionName") : undefined),
  };
}

/**
 * A row's variables name the build the service last started, so a deploy under way — a release, or
 * one HQ sends again — takes the name of the version it still runs out of the row: what production
 * runs would read as untold until that deploy ends. A version's name never changes, and an
 * earlier row of this service said it of this version: it stays on the active version while the
 * row names the same one.
 *
 * A pushed row names the version by its id alone, where the plain list also states its source: that
 * stays with the version the same way. A new version whose source no row states keeps which one it
 * replaced (`versionBefore`), so a service that ran nothing still runs nothing until it is read.
 */
function keepSaidOfActive(held: ServiceValue | undefined, pushed: ServiceValue): ServiceValue {
  const { versionBefore: _merged, ...row } = pushed;
  const now = activeVersionOf(row);
  const before = held === undefined ? undefined : activeVersionOf(held);
  if (row.activeAppVersion == null || now === undefined || before === undefined) return row;
  if (now.id !== before.id)
    return now.source === undefined
      ? { ...row, versionBefore: { id: before.id, source: before.source ?? null } }
      : row;
  const name = now.name ?? before.name;
  const source = now.source ?? before.source;
  return {
    ...row,
    activeAppVersion: {
      ...row.activeAppVersion,
      ...(now.name === undefined && name !== undefined ? { name } : {}),
      ...(source === undefined ? {} : { source }),
    },
    ...(source === undefined && held?.versionBefore !== undefined
      ? { versionBefore: held.versionBefore }
      : {}),
  };
}

const organization = (orgId: string) => [{ name: "clientId", operator: "eq", value: orgId }];
/**
 * The organization's Mate containers: what its Mate listing reads (`selectCandidates`), a fifth
 * of its services' bytes. A project's other services are its own listing's (`PROJECT_SERVICES`).
 */
const containers = (orgId: string) => [
  ...organization(orgId),
  { name: "serviceStackTypeId", operator: "eq", value: "zcp" },
];

const ClientRow = Schema.Struct({ clientId: Schema.optionalKey(Schema.NullOr(Schema.String)) });
const decodeClient = Schema.decodeUnknownOption(ClientRow);

/** The route's project's services read ahead of the organization's listing. */
export const ROUTE_SERVICES = "route-services";
/** One project's services, every kind, read while a screen draws them. */
export const PROJECT_SERVICES = "project-services";
export const projectServicesDemand = (projectId: string) =>
  ({ family: "service", listing: PROJECT_SERVICES, ownerId: projectId }) as const;
/**
 * Several projects' services, every kind, read together while one surface draws them all: its
 * owner is the projects' ids, sorted and joined with `,`.
 */
export const PROJECTS_SERVICES = "projects-services";
/**
 * The organization's services the platform marks failed (`SERVICE_DOWN_WORDS`), wherever they are:
 * what says a place nobody looks at may be down. Its owner is the organization.
 */
export const FAILED_SERVICES = "failed-services";
export const failedServicesDemand = (orgId: string) =>
  ({ family: "service", listing: FAILED_SERVICES, ownerId: orgId }) as const;

/** Every service of one project, as Zerops lists them under the project. */
export const projectServicesPath = (projectId: string): string =>
  `/project/${encodeURIComponent(projectId)}/service-stack?limit=500`;

/** That answer's rows: under `list`, not the search's `items` (measured 2026-09-18). */
function listedRows(answer: unknown): ReadonlyArray<unknown> | undefined {
  if (typeof answer !== "object" || answer === null) return undefined;
  if ("list" in answer && Array.isArray(answer.list)) return answer.list;
  return "items" in answer && Array.isArray(answer.items) ? answer.items : undefined;
}

const Listed = Schema.Struct({
  id: Schema.NonEmptyString,
  isSystem: Schema.optionalKey(Schema.Boolean),
});
const decodeListed = Schema.decodeUnknownOption(Listed);

/** The ids of the project's own services in that answer; `undefined` for one it cannot read. */
export function listedServices(answer: unknown): ReadonlyArray<string> | undefined {
  const ids: string[] = [];
  for (const row of listedRows(answer) ?? [null]) {
    const service = Option.getOrUndefined(decodeListed(row));
    if (service === undefined) return undefined;
    if (service.isSystem !== true) ids.push(service.id);
  }
  return ids;
}

/** One project's services: each row is the project's, named or not. */
const projectListing: Pick<DetailListing["zerops"], "path" | "items"> = {
  path: ({ ownerId }) => projectServicesPath(ownerId ?? ""),
  items: (answer, owner) =>
    listedRows(answer)?.map((row: unknown) =>
      typeof row === "object" && row !== null ? { projectId: owner?.ownerId, ...row } : row,
    ),
};

const serviceById = {
  path: ({ ownerId }: ScopeOwner) => `/service-stack/${encodeURIComponent(ownerId ?? "")}`,
  items: (answer: unknown) =>
    typeof answer === "object" && answer !== null && "id" in answer ? [answer] : undefined,
};

export const serviceFamily: FamilySpec<"service"> = {
  family: "service",
  authority: "zerops",
  scope: {
    source: "zerops",
    suffix: "services",
    leaving: "absent-unverified",
    demand: "navigation",
  },
  indexes: [
    /** The services each project has: one its owner proved deleted is dropped with its fact. */
    { name: "serviceProject", keyOf: (value) => value.projectId },
  ],
  merge: (held, pushed) => ({ ...held, ...pushed }),
  keepUnsaid: (held, row) => keepSaidOfActive(held, row),
  // A row read by its id carries no `_version`: Zerops' own `lastUpdate` orders it.
  readIsNewer: (held, read) =>
    read.lastUpdate !== undefined &&
    (held.lastUpdate === undefined || Date.parse(read.lastUpdate) > Date.parse(held.lastUpdate)),
  details: [
    {
      // One service's own row, read while a screen demands it: the record after its address was
      // turned on, which no push is promised to bring (8c076ec029).
      suffix: "service",
      leaving: "absent-unverified",
      member: true,
      zerops: serviceById,
    },
    {
      // The route's project's services, read ahead of the organization's listing
      // (`DetailListing.ahead`): where the route's Mate is served, while the platform's socket
      // logs in and the organization's whole search is under way. The project's own listing takes
      // it over: the organization's names only Mate containers, and says nothing of the rest.
      suffix: ROUTE_SERVICES,
      leaving: "absent-unverified",
      ahead: true,
      aheadOf: PROJECT_SERVICES,
      zerops: projectListing,
    },
    {
      // One project's services, every kind, read while a screen draws them: the organization's
      // listing holds only its Mate containers. Read plainly, then live through a project-filtered
      // list/update pair.
      suffix: PROJECT_SERVICES,
      leaving: "absent-unverified",
      zerops: {
        ...projectListing,
        subscription: ({ orgId, ownerId }) => [
          ...organization(orgId),
          { name: "projectId", operator: "eq", value: ownerId },
        ],
        refreshOn: ({ ownerId }, row, previous) => projectProcessEnded(ownerId, row, previous),
      },
    },
    {
      // Several projects' services read together (the menu's applications): each project's plain
      // read, then one list/update pair filtered by the set, never one per project. Refused, its
      // readers ask each project's own listing (`projectsServices`).
      suffix: PROJECTS_SERVICES,
      leaving: "absent-unverified",
      setOf: PROJECT_SERVICES,
      zerops: {
        subscription: ({ orgId, ownerId }) => [
          ...organization(orgId),
          { name: "projectId", operator: "in", value: (ownerId ?? "").split(",") },
        ],
        refreshOn: ({ ownerId }, row, previous) =>
          (ownerId ?? "").split(",").some((id) => projectProcessEnded(id, row, previous)),
      },
    },
    {
      // The failed services of the whole organization, as one list/update pair filtered by status:
      // Zerops adds a service as it fails and takes it away as it recovers (measured 2026-12-23).
      suffix: FAILED_SERVICES,
      leaving: "absent-unverified",
      zerops: {
        subscription: ({ orgId }) => [
          ...organization(orgId),
          { name: "status", operator: "in", value: SERVICE_DOWN_WORDS },
        ],
      },
    },
  ],
  zerops: {
    entity: "service-stack",
    goneForGood: true,
    membership: ({ orgId }) => containers(orgId),
    updates: ({ orgId }) => containers(orgId),
    decode: (raw) =>
      Option.match(decodeRow(raw), {
        onNone: () => null,
        onSome: (row) => ({
          id: row.id,
          value: valueOf(row),
          version: row._version ?? null,
        }),
      }),
    verifyPath: (id) => `/service-stack/${encodeURIComponent(id)}`,
    organizationOf: (answer) =>
      Option.match(decodeClient(answer), {
        onNone: () => null,
        onSome: (row) => row.clientId ?? null,
      }),
  },
};

export const servicesScope = (orgId: string): ScopeKey => scopeOf(serviceFamily, orgId);

/** The route's project's services, read ahead of the organization's listing. */
export const routeServicesScope = (orgId: string, projectId: string): ScopeKey =>
  `zerops:${orgId}:${ROUTE_SERVICES}:${projectId}`;

/** What every set of projects' services listing (`PROJECTS_SERVICES`) is keyed under. */
export const projectsServicesPrefix = (orgId: string) =>
  `zerops:${orgId}:${PROJECTS_SERVICES}` as const;

/** Several projects' services read as one listing (`PROJECTS_SERVICES`), by their sorted ids. */
export const projectsServicesScope = (orgId: string, projectIds: ReadonlyArray<string>): ScopeKey =>
  `${projectsServicesPrefix(orgId)}:${projectIds.join(",")}`;

/** The organization's failed services' listing (`FAILED_SERVICES`). */
export const failedServicesScope = (orgId: string): ScopeKey =>
  `zerops:${orgId}:${FAILED_SERVICES}:${orgId}`;

/** One project's own services listing, every kind (`PROJECT_SERVICES`). */
export const projectServicesScope = (orgId: string, projectId: string): ScopeKey =>
  `zerops:${orgId}:${PROJECT_SERVICES}:${projectId}`;
