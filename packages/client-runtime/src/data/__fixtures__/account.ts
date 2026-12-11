/**
 * Inputs that bring an account's streams up and its scopes to a committed baseline, the way the
 * adapters would: for projection and publication tests that start from a known account.
 */
import { linkKeys, type AccountState, type LinkKey, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { graceSince, STREAM_POLICY, type StreamEvent } from "../streamMachine.ts";
import { runningScope } from "../families/process.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import { projectsScope, type ProjectValue } from "../families/project.ts";
import { activeScope } from "../families/version.ts";
import type { VersionValue } from "../../zerops/serviceVersion.ts";
import { projectServicesScope, servicesScope } from "../families/service.ts";
import { isZcpService } from "../../zerops/containerAddress.ts";
import type { ServiceValue } from "../../zerops/projectServices.ts";
import {
  makeOrganizationRef,
  makeZeropsApiOrigin,
  ZeropsAccountId,
} from "../../zerops/data/types.ts";

export const ORG = "org";

const fixtureAccount = {
  apiOrigin: makeZeropsApiOrigin("https://api.example.test"),
  accountId: ZeropsAccountId.make("harness"),
};

export const fixtureOrganization = (orgId: string) => makeOrganizationRef(fixtureAccount, orgId);

const event = (key: LinkKey | ScopeKey, streamEvent: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event: streamEvent,
});

/** A link demanded and open, and each scope's first attempt baselined and live. */
export function liveScopes(
  link: LinkKey,
  scopes: ReadonlyArray<{
    readonly scope: ScopeKey;
    readonly via: "zerops-realtime";
    readonly members: ReadonlyArray<string>;
    readonly rows: ReadonlyArray<Row>;
  }>,
): ReadonlyArray<AccountInput> {
  return [
    event(link, { kind: "demand", demanded: true }),
    event(link, { kind: "handshake" }),
    event(link, { kind: "baseline-committed" }),
    ...scopes.flatMap(({ scope, via, members, rows }): AccountInput[] => [
      event(scope, { kind: "demand", demanded: true }),
      event(scope, { kind: "attempt" }),
      event(scope, { kind: "handshake" }),
      { kind: "baseline-begin", scope, generation: 1 },
      { kind: "baseline-commit", scope, generation: 1, via, members, rows },
      event(scope, { kind: "baseline-committed" }),
    ]),
  ];
}

/** A process as its whole row reads: what a test does not name is a plain deploy. */
export const processValue = (
  patch: Pick<ProcessValue, "id" | "projectId"> & Partial<ProcessValue>,
): ProcessValue => ({
  serviceStackIds: [],
  status: "RUNNING",
  actionName: "stack.deploy",
  created: "2026-10-05T18:49:08Z",
  ...patch,
});

export const zeropsVersion = (version: number) => ({ kind: "zerops" as const, version });

/** A project as its whole row reads: what a test does not name is an active one. */
export const projectValue = (
  patch: Pick<ProjectValue, "id"> & Partial<ProjectValue>,
): ProjectValue => ({ name: patch.id, status: "ACTIVE", clientId: ORG, ...patch });

/** An organization's roster read and live: these projects, as their rows read. */
export function liveProjects(
  orgId: string,
  projects: ReadonlyArray<Readonly<Record<string, unknown>> & { readonly id: string }>,
): ReadonlyArray<AccountInput> {
  return liveScopes(linkKeys.zerops(orgId), [
    {
      scope: projectsScope(orgId),
      via: "zerops-realtime",
      members: projects.map((project) => project.id),
      rows: projects.map((project) => ({
        family: "project",
        id: project.id,
        value: projectValue({ clientId: orgId, ...project }),
        revision: zeropsVersion(1),
      })),
    },
  ]);
}

/** An app version as its whole row reads: what a test does not name is an active Git deploy. */
export const versionValue = (
  patch: Pick<VersionValue, "id" | "serviceId"> & Partial<VersionValue>,
): VersionValue => ({ projectId: "p1", status: "ACTIVE", source: "GIT", ...patch });

/** An organization's services read and live: these services, as their rows read. */
export function liveServices(
  orgId: string,
  services: ReadonlyArray<
    Readonly<Record<string, unknown>> & { readonly id: string; readonly projectId: string }
  >,
): ReadonlyArray<AccountInput> {
  return liveScopes(
    linkKeys.zerops(orgId),
    serviceListings(orgId, services.map(serviceValue)).map(({ scope, services: listed }) => ({
      scope,
      via: "zerops-realtime" as const,
      members: listed.map((service) => service.id),
      rows: listed.map((service) => ({
        family: "service" as const,
        id: service.id,
        value: service,
        revision: zeropsVersion(1),
      })),
    })),
  );
}

/**
 * Services as their listings hold them: the organization's names its Mates' containers alone,
 * each project's own names all of that project's services — none for a project of `projectIds`
 * that runs none.
 */
export function serviceListings(
  orgId: string,
  services: ReadonlyArray<ServiceValue>,
  projectIds: ReadonlyArray<string> = [],
): ReadonlyArray<{ readonly scope: ScopeKey; readonly services: ReadonlyArray<ServiceValue> }> {
  const projects = [...new Set([...projectIds, ...services.map((service) => service.projectId)])];
  return [
    { scope: servicesScope(orgId), services: services.filter(isZcpService) },
    ...projects.map((projectId) => ({
      scope: projectServicesScope(orgId, projectId),
      services: services.filter((service) => service.projectId === projectId),
    })),
  ];
}

/** A service as its whole row reads: what a test does not name is an active runtime. */
const serviceValue = (
  patch: Pick<ServiceValue, "id" | "projectId"> & Partial<ServiceValue>,
): ServiceValue => ({ name: patch.id, status: "ACTIVE", ...patch });

/**
 * The organization's link live: its roster, its running work and, where named, its active versions
 * and its services.
 */
export function liveZerops(input: {
  readonly running: ReadonlyArray<Parameters<typeof processValue>[0]>;
  readonly projects?: ReadonlyArray<Parameters<typeof projectValue>[0]>;
  readonly active?: ReadonlyArray<Parameters<typeof versionValue>[0]>;
  readonly services?: ReadonlyArray<Parameters<typeof serviceValue>[0]>;
}): ReadonlyArray<AccountInput> {
  const projects = input.projects ?? [];
  return liveScopes(linkKeys.zerops(ORG), [
    {
      scope: projectsScope(ORG),
      via: "zerops-realtime",
      members: projects.map((project) => project.id),
      rows: projects.map((project) => ({
        family: "project",
        id: project.id,
        value: projectValue(project),
        revision: zeropsVersion(1),
      })),
    },
    {
      scope: runningScope(ORG),
      via: "zerops-realtime",
      members: input.running.map((process) => process.id),
      rows: input.running.map((process) => ({
        family: "process",
        id: process.id,
        value: processValue(process),
        revision: zeropsVersion(1),
      })),
    },
    ...(input.active === undefined
      ? []
      : [...new Set(input.active.map((version) => versionValue(version).projectId))].map(
          (projectId) => {
            const listed = (input.active ?? [])
              .map(versionValue)
              .filter((v) => v.projectId === projectId);
            return {
              scope: activeScope(ORG, projectId),
              via: "zerops-realtime" as const,
              members: listed.map((version) => version.id),
              rows: listed.map((version) => ({
                family: "version" as const,
                id: version.id,
                value: version,
                revision: zeropsVersion(1),
              })),
            };
          },
        )),
    ...(input.services === undefined
      ? []
      : serviceListings(
          ORG,
          input.services.map(serviceValue),
          projects.map((project) => project.id),
        ).map(({ scope, services: listed }) => ({
          scope,
          via: "zerops-realtime" as const,
          members: listed.map((service) => service.id),
          rows: listed.map((service) => ({
            family: "service" as const,
            id: service.id,
            value: service,
            revision: zeropsVersion(1),
          })),
        }))),
  ]);
}

/** What tells each stream in its grace — held, or first trying — it ran out, as the store's clock would. */
export const graceOver = (state: AccountState): ReadonlyArray<AccountInput> =>
  [...state.streams].flatMap(([key, stream]) => {
    const since = graceSince(stream);
    return since === undefined
      ? []
      : [
          {
            kind: "stream" as const,
            key,
            now: since + STREAM_POLICY.reconnectGraceMs,
            event: { kind: "grace-over" as const, since },
          },
        ];
  });

/** The account once each grace ran out: a stream still not live is now down. */
export const pastGrace = (state: AccountState): AccountState =>
  graceOver(state).reduce((next, input) => reduceAccount(next, input).state, state);
