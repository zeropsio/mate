/**
 * One application's flow as `groupFlow` reads it, but for its Mates and its creations under way:
 * its stops — each Stage and Production HQ records, and each project HQ places as one that no
 * environment targets — with what the platform says each runs and where each answers, its open and
 * merged changes and what a release would carry, behind HQ's own gate for the reader. Every surface
 * that draws the application's flow reads this one answer; none joins the stops itself.
 *
 * @module data/projections/applicationFlow
 */
import type { DetailDemand } from "../demand.ts";
import { hqAppsScope } from "../families/hqNavigation.ts";
import { projectsScope } from "../families/project.ts";
import { failedServicesDemand, failedServicesScope } from "../families/service.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { landedRelease } from "./appWork.ts";
import { sameValue } from "./equal.ts";
import { placedInApplication, placementName } from "./hqNavigation.ts";
import { applicationPlaces, placeRoutingsDemand } from "./place/applicationPlaces.ts";
import { platformAccess } from "./platformAccess.ts";
import { projectFlow } from "./projectFlow.ts";
import { projectServices, projectServicesCoverage, projectsServices } from "./services.ts";
import { stopRuns, type StopKey } from "./stopRuns.ts";
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import type { OrganizationRef } from "../../zerops/data/types.ts";
import { ZeropsProjectId } from "../../zerops/data/types.ts";
import { summarizeEnvironmentServices } from "../../zerops/environmentSummary.ts";
import type { Deployment } from "../../zerops/flow/deployment.ts";
import { stopDeploymentOf } from "../../zerops/flow/groupFlow.ts";
import type { GroupEnvironmentTier } from "../../zerops/groupEnvironments.ts";
import type { GroupFlowInput, GroupFlowStopInput } from "../../zerops/groupFlow.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import type { Shown } from "../../zerops/knowledge/known.ts";
import { releaseContentsSummary } from "../../zerops/projectFlow.ts";
import type { ReleaseGate } from "../../zerops/release.ts";

export interface ApplicationFlowKey {
  readonly organization: OrganizationRef;
  readonly appId: string;
  /** The organization's official HQ, whose addresses name its changes. */
  readonly hqAddress: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
}

/** `groupFlow`'s input but its Mates and creations under way, which the surfaces' rows hold. */
export type ApplicationFlow = Omit<GroupFlowInput, "groupId" | "mates" | "pending">;

/** A release is not offered on a flow nobody has read: there is no gate to open. */
const FLOW_NOT_READ: ReleaseGate = {
  allowed: false,
  reason: "This project has not been read yet.",
};

/** The flow of an application HQ does not list, or of no mounted account: nothing to draw yet. */
export const UNREAD_APPLICATION_FLOW: ApplicationFlow = {
  pullRequests: [],
  merged: [],
  mainStages: undefined,
  stops: [],
  release: { gate: FLOW_NOT_READ, suggestion: "", waiting: 0, waitingAtLeast: false, untold: [] },
  mainHasCode: undefined,
  mainHead: undefined,
  unread: [],
  outside: undefined,
};

const UNREAD: Shown<never> = { state: "unread", waitingFor: null };
const WITHHELD: Shown<never> = { state: "withheld", reason: "access-denied", cause: null };

const STOP_TIER: Readonly<Record<string, GroupEnvironmentTier>> = {
  stage: "stage",
  production: "production",
};

const TIER_RANK: Readonly<Record<GroupEnvironmentTier, number>> = { stage: 0, production: 1 };

/** What the stop's project runs is read while the viewer may and it is active; `null` otherwise. */
function stopKeyOf(
  read: ProjectionReads,
  { organization, viewer }: ApplicationFlowKey,
  projectId: string,
): StopKey | null {
  const orgId = organization.organizationId;
  const project = read.fact("project", projectId);
  if (project.kind !== "known" || project.value.status !== "ACTIVE") return null;
  if (read.derived(platformAccess, { orgId, viewer, projectId }).kind !== "allowed") return null;
  return {
    orgId,
    project: { kind: "project", organization, projectId: ZeropsProjectId.make(projectId) },
    detail: false,
  };
}

/**
 * The stops whose runs the reader may read: the project each Stage and Production HQ records
 * targets, then each project HQ places that none targets.
 */
function stopKeysOf(read: ProjectionReads, key: ApplicationFlowKey): Array<StopKey> {
  const orgId = key.organization.organizationId;
  const { environments } = read.derived(appEnvironments, { orgId, appId: key.appId });
  const targeted = new Set<string>(
    (environments ?? []).flatMap(({ target }) =>
      target.kind === "zerops" ? [target.projectId] : [],
    ),
  );
  const placed = placedStops(read, orgId, key.appId).flatMap(({ projectId }) =>
    targeted.has(projectId) ? [] : [projectId],
  );
  return [...targeted, ...placed].flatMap((projectId) => {
    const stop = stopKeyOf(read, key, projectId);
    return stop === null ? [] : [stop];
  });
}

/**
 * What the platform says the stop's project runs; `undefined` where it is never asked: a project it
 * does not list, or one that stands stopped.
 */
function deploymentOf(
  read: ProjectionReads,
  key: ApplicationFlowKey,
  projectId: string,
): Shown<Deployment> | undefined {
  const orgId = key.organization.organizationId;
  const project = read.fact("project", projectId);
  if (project.kind === "deleted") return undefined;
  if (project.kind === "unknown")
    return read.coverage(projectsScope(orgId)) === "complete" ? undefined : UNREAD;
  if (read.derived(platformAccess, { orgId, viewer: key.viewer, projectId }).kind === "denied")
    return WITHHELD;
  if (project.kind === "known" && project.value.status !== "ACTIVE") return undefined;
  const stop = stopKeyOf(read, key, projectId);
  return stop === null ? UNREAD : stopDeploymentOf(read.derived(stopRuns, stop));
}

/** The project's status and its services' standing, as the platform lists them. */
function platformOf(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): Pick<GroupFlowStopInput, "projectStatus" | "services"> {
  const project = read.fact("project", projectId);
  if (project.kind !== "known") return {};
  const services = read.derived(projectServices, { orgId, projectId }).services;
  return {
    projectStatus: project.value.status,
    services: services === undefined ? undefined : summarizeEnvironmentServices(services).statuses,
  };
}

/** The projects HQ places in the application as a Stage or Production, each with its tier. */
function placedStops(read: ProjectionReads, orgId: string, appId: string) {
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known") return [];
  return placedInApplication(read, orgId, appId).flatMap(({ projectId, placement, kind }) => {
    const tier = STOP_TIER[kind];
    return tier === undefined ? [] : [{ projectId, tier, hqName: placement.name }];
  });
}

/** Each stop the application's flow draws: HQ's environments, then projects placed alone. */
function stopsOf(
  read: ProjectionReads,
  key: ApplicationFlowKey,
  flow: ReturnType<typeof projectFlow.derive>,
  addressesOf: (environmentId: string | undefined) => GroupFlowStopInput["addresses"],
): ReadonlyArray<{ readonly stop: GroupFlowStopInput; readonly projectId: string | undefined }> {
  const orgId = key.organization.organizationId;
  const rows = flow?.environments ?? [];
  const targeted = new Set<string>(
    rows.flatMap(({ target }) => (target.kind === "zerops" ? [target.projectId] : [])),
  );
  const app = read.fact("hqApp", key.appId);
  const appName = app.kind === "known" ? app.value.name : "";
  const landed = landedRelease(read, key.appId);
  const recorded = rows.map((row) => {
    const projectId = row.target.kind === "zerops" ? row.target.projectId : undefined;
    return {
      projectId,
      stop: {
        ...(projectId === undefined ? {} : platformOf(read, orgId, projectId)),
        ...(row.tier === "production" && landed !== undefined ? { landed } : {}),
        id: row.id,
        name: row.name,
        tier: row.tier,
        row,
        deployment: projectId === undefined ? undefined : deploymentOf(read, key, projectId),
        addresses: addressesOf(row.id),
      } satisfies GroupFlowStopInput,
    };
  });
  // A project HQ places as a Stage or Production that no environment it records targets: its
  // project alone, while the platform lists it.
  const placed = placedStops(read, orgId, key.appId).flatMap(({ projectId, tier, hqName }) => {
    if (targeted.has(projectId)) return [];
    const project = read.fact("project", projectId);
    if (project.kind === "unknown" || project.kind === "deleted") return [];
    // HQ's name for its place first ("Stage 2"), the platform's project name ("Stage-2") only
    // while HQ names none, so the row does not change its name once HQ answers (#1340).
    const name =
      hqName ??
      (project.kind === "known"
        ? nameUnderApp(project.value.name, appName)
        : (placementName(read, projectId, undefined) ?? projectId));
    return [
      {
        projectId,
        stop: {
          ...platformOf(read, orgId, projectId),
          id: projectId,
          name,
          tier,
          row: undefined,
          deployment: deploymentOf(read, key, projectId),
          addresses: [],
        } satisfies GroupFlowStopInput,
      },
    ];
  });
  return [...recorded, ...placed].sort((a, b) => TIER_RANK[a.stop.tier] - TIER_RANK[b.stop.tier]);
}

/**
 * `groupFlow`'s input of one application but its Mates and creations under way · HQ's application,
 * its placements and environments, the projects' rows and services, the places' doors and what each
 * stop runs (`stopRuns`) · holds what each drawn stop names to read · unread
 * (`UNREAD_APPLICATION_FLOW`) while HQ does not list the application.
 */
export const applicationFlow: Projection<ApplicationFlowKey, ApplicationFlow> = {
  name: "applicationFlow",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => {
    const orgId = key.organization.organizationId;
    const { appId, hqAddress, viewer } = key;
    if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return UNREAD_APPLICATION_FLOW;
    const flow = read.derived(projectFlow, { orgId, appId, hqAddress, viewer });
    const outside = flow?.outside;
    const { places } = read.derived(applicationPlaces, { orgId, appId });
    // A stop's addresses are its place's doors: HQ says which places exist, the projection where each answers.
    const placeDoors = (environmentId: string | undefined) =>
      places?.find((place) => place.environmentId === environmentId)?.doors ?? [];
    const release = flow?.release;
    const summary =
      release === undefined
        ? undefined
        : (release.summary ?? releaseContentsSummary(release.contents));
    return {
      pullRequests: flow?.pullRequests ?? [],
      merged: flow?.merged ?? [],
      mainStages: flow?.ladder.mainStages,
      stops: stopsOf(read, key, flow, placeDoors).map(({ stop }) => stop),
      release:
        release === undefined || summary === undefined
          ? { gate: FLOW_NOT_READ, suggestion: "", waiting: 0, waitingAtLeast: false, untold: [] }
          : {
              gate: release.gate,
              suggestion: release.suggestion,
              waiting: summary.total,
              summary: release.summary,
              waitingAtLeast: summary.atLeast,
              untold: release.untold,
              inFlight: release.inFlight,
            },
      mainHasCode: undefined,
      mainHead: undefined,
      unread: flow?.unreadEnvironments ?? [],
      outside: outside === undefined ? undefined : { addresses: placeDoors(outside.id) },
    };
  },
  equals: sameValue,
  demand: (read, key) => {
    const orgId = key.organization.organizationId;
    const reads: Array<DetailDemand> = [];
    for (const stop of stopKeysOf(read, key)) reads.push(...(stopRuns.demand?.(read, stop) ?? []));
    // A place whose routings are refused to the viewer answers its doors from its project's listing.
    for (const place of read.derived(applicationPlaces, { orgId, appId: key.appId }).places ?? [])
      if (place.projectId !== undefined)
        reads.push(...placeRoutingsDemand(read, { orgId, projectId: place.projectId }));
    return reads;
  },
};

export interface FailingApplications {
  /**
   * How every application's places serve is known where one could be down: the organization's
   * failed services are listed, and each application holding one is read.
   */
  readonly answered: boolean;
  /**
   * The applications whose places are read wherever they stand: each with a failed service in a
   * Stage or Production; every one where the platform refuses to list the failed services.
   */
  readonly appIds: ReadonlyArray<string>;
  /** The platform refuses to list the failed services, so `appIds` is every application. */
  readonly every: boolean;
}

/** Which of these applications may have a place down, though nobody looks at it. */
export const failingApplications: Projection<
  ReadonlyArray<ApplicationFlowKey>,
  FailingApplications
> = {
  name: "failingApplications",
  keyOf: (keys) => JSON.stringify(keys),
  derive: (read, keys) => {
    const orgId = keys[0]?.organization.organizationId;
    if (orgId === undefined) return { answered: true, appIds: [], every: false };
    const scope = failedServicesScope(orgId);
    const refused = read.phase(scope) === "refused";
    if (!refused && read.coverage(scope) === "unknown")
      return { answered: false, appIds: [], every: false };
    const failing = new Set<string>();
    // A service listed before its row is read may be any application's.
    let unread = false;
    for (const id of read.members(scope).ids) {
      const service = read.fact("service", id);
      if (service.kind === "known") failing.add(service.value.projectId);
      else if (service.kind === "unknown") unread = true;
    }
    const stops = keys.flatMap((key) => {
      const projectIds = stopKeysOf(read, key).map(({ project }) => project.projectId);
      return refused || projectIds.some((projectId) => failing.has(projectId))
        ? [{ appId: key.appId, projectIds }]
        : [];
    });
    return {
      answered:
        !unread &&
        stops
          .flatMap(({ projectIds }) => projectIds)
          .every((projectId) => projectServicesCoverage(read, orgId, projectId) !== "unknown"),
      appIds: stops.map(({ appId }) => appId),
      every: refused,
    };
  },
  equals: sameValue,
  demand: (_read, keys) => {
    const orgId = keys[0]?.organization.organizationId;
    return orgId === undefined ? [] : [failedServicesDemand(orgId)];
  },
};

/**
 * What a surface drawing many applications' places holds (the menu): their projects' services as
 * one listing of the set, and what each one's stops name, each read once.
 */
export const applicationsReads: Projection<
  ReadonlyArray<ApplicationFlowKey>,
  ReadonlyArray<DetailDemand>
> = {
  name: "applicationsReads",
  keyOf: (keys) => JSON.stringify(keys),
  derive: (read, keys) => {
    const orgId = keys[0]?.organization.organizationId;
    if (orgId === undefined) return [];
    const projectIds = [
      ...new Set(
        keys.flatMap((key) => stopKeysOf(read, key).map(({ project }) => project.projectId)),
      ),
    ].sort();
    const services = projectsServices.demand?.(read, { orgId, projectIds }) ?? [];
    const reads = new Map(
      keys
        .flatMap((key) => applicationFlow.demand?.(read, key) ?? [])
        .map((demand) => [`${demand.family}:${demand.listing ?? ""}:${demand.ownerId}`, demand]),
    );
    return [...services, ...reads.values()];
  },
  equals: sameValue,
};
