/**
 * The organization as HQ's navigation says it, for the surfaces that place projects: its
 * applications with the projects HQ places in each, the Mates it holds in none, the presses it
 * holds, the people its records name, and how its HQ stands — each read from the store's facts and
 * the navigation's own streams — with what the person may do with each, decided over their own live
 * read of Zerops (`permissionFacts`). A record HQ removed is in none of it. An application's detail (releases, recipes, changes) and its
 * environments are no part of the navigation.
 *
 * @module data/projections/hqNavigation
 */
import { mateDetailOwner, mateInventoryRead, mateRunsRead } from "../families/hqMateDetail.ts";
import { setUpOffer } from "../../zerops/hq/projectPress.ts";
import { currentScope, organizationMay } from "./projectPress.ts";
import { hqStructuresScope, hqAppDeploysScope } from "../families/hqNavigation.ts";
import type { HqOffers } from "@t3tools/shared/hqOffers";
import type { HqMateWork, HqNavigationEnvironment, HqProjectMay } from "@t3tools/shared/hqStream";
import {
  applicationOffers,
  applicationOffersBeforeProjects,
  environmentOffers,
  gitEnvironmentOffers,
  mateProjectOffers,
  placeableOffers,
  placementOffers,
  type ApplicationFacts,
} from "@t3tools/shared/zeropsOffers";
import { isMateKind } from "@t3tools/shared/zeropsRoles";

import type { HqMate, HqStructure } from "../../zerops/hq/client.ts";
import {
  hqAppsScope,
  hqStatusScope,
  placementsScope,
  hqAppChangesScope,
  knownAppChanges,
  knownAppReleases,
  knownStructure,
  type HqAppChangesValue,
  type HqStructureValue,
  type HqOrganizationValue,
  type HqPersonFacts,
  type HqStatusValue,
  type PlacementValue,
  knownAppDeploys,
  knownAppBoard,
} from "../families/hqNavigation.ts";
import { environmentsWithJobs, type EnvironmentsWithJobs } from "../families/hqAppDeliveries.ts";
import { hqProtocolOf, supportsHqCore } from "../families/hqProtocol.ts";
import { projectsScope } from "../families/project.ts";
import { linkKeys } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { retryDelayMs, STREAM_POLICY } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import {
  applicationRights,
  applicationRightsBeforeStructure,
  environmentRights,
  gitEnvironmentRights,
  lastOrganizationMay,
  mayOf,
  placementRights,
} from "./hqRights.ts";
import { zeropsPeople, type ZeropsPerson } from "./zeropsPeople.ts";

import {
  applicationFacts,
  applicationProjects,
  decided,
  livePermissionFacts,
  organizationOfferStates,
  projectPermissionFacts,
} from "./permissionFacts.ts";
import { scopeFreshness, scopeSlow } from "./freshness.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";
import { hqAwayAnswer, hqFirstAnswerFailing, hqLineOf, hqLinkOf, type HqLink } from "./hqLink.ts";
import { hqMateLink } from "./hqMates.ts";
import type { RosterRead } from "./projects.ts";

export type HqNavigationPeople = Readonly<
  Record<string, Pick<ZeropsPerson, "name" | "called" | "clientUserId" | "avatarUrl">>
>;

export interface HqNavigationRead extends Pick<ScopeFreshness, "unavailableReason"> {
  /** The viewer's link to HQ (`hqLink`): the one word on whether HQ answers now. */
  readonly link: HqLink;
  /** HQ's stream is lost: a write now is answered at once, unsent (`hqAwayAnswer`). */
  readonly writesHeld: boolean;
  /** `null` until HQ's navigation said anything of the organization's applications. */
  readonly structure: HqStructure | null;
  readonly organization: HqOrganizationValue | null;
  /** The organization's people by Zerops user id (`ZeropsPerson`). */
  readonly people: HqNavigationPeople;
  /** Where the navigation's read stands: not asked for, its first catchup under way, or read. */
  readonly read: RosterRead;
  /** HQ's own word on why it refused the navigation, while it does. */
  readonly refusal: string | null;
  /**
   * Its first answer has not come and its attempts are failing. This and the next two say only
   * how HQ's first answer comes; once it answered, HQ away is the link's to say.
   */
  readonly retrying: boolean;
  /** HQ never answered, and its retries are as far apart as they get. */
  readonly capped: boolean;
  /**
   * HQ never answered, and its attempts keep failing past a first try's grace: the menu's
   * `unreachable` (`hqFirstAnswerFailing`), long before the retries cap.
   */
  readonly unreachable: boolean;
  /** HQ's connection holds, and it is still working on its first answer: slow, not down. */
  readonly slow: boolean;
  /** A caught-up Core has not proved support for the navigation facts this client needs. */
  readonly updateRequired: boolean;
  readonly coreBuild: string | undefined;
}

export const hqNavigation = {
  name: "hqNavigation",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => navigationOf(read, orgId, true),
  equals: sameValue,
} satisfies Projection<string, HqNavigationRead>;

/** Work reports HQ returned on the application's visible placements. */
export const hqAppMateWork: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<string, { readonly work: HqMateWork; readonly linked: boolean }>>
> = {
  name: "hqAppMateWork",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const structure = read.fact("hqStructure", appId);
    if (structure.kind !== "known") return {};
    const { projectIds } = structure.value;
    const projects = new Set(projectIds);
    return Object.fromEntries(
      listed(read, "placement", placementsScope(orgId)).flatMap(({ id, value }) => {
        if (projectIds === undefined ? value.appId !== appId : !projects.has(id)) return [];
        const work = mateInventoryRead(read, id)?.work;
        if (work == null) return [];
        const linked = read.derived(hqMateLink, { orgId, projectId: id }) === "live";
        return [[id, { work, linked }]];
      }),
    );
  },
  equals: sameValue,
};

/**
 * What the person may do with one of an application's environments: a Zerops one as the structure
 * decides it, a Git one by the structure's writers (`gitEnvironmentOffers`). `undefined` while
 * unknown.
 */
export const hqEnvironmentOffers = {
  name: "hqEnvironmentOffers",
  keyOf: ({ orgId, appId, environmentId }) => `${orgId}/${appId}/${environmentId}`,
  derive: (read, { orgId, appId, environmentId }) => {
    const environment = knownAppDeploys(read, appId)?.environments?.find(
      (candidate) => candidate.id === environmentId,
    );
    if (environment === undefined) return undefined;
    if (environment.target.kind === "git") {
      const org = lastOrganizationMay(read, orgId);
      return org === undefined
        ? decided(livePermissionFacts(read, orgId), [], gitEnvironmentOffers)
        : gitEnvironmentRights(org);
    }
    return hqNavigation
      .derive(read, orgId)
      .structure?.apps.find((candidate) => candidate.id === appId)
      ?.environments?.find((candidate) => candidate.id === environmentId)?.can;
  },
  equals: sameValue,
} satisfies Projection<
  { readonly orgId: string; readonly appId: string; readonly environmentId: string },
  HqOffers | undefined
>;

/** The ids a navigation scope lists, each with its value. */
function listed<F extends "hqApp" | "hqAppChanges" | "placement">(
  read: ProjectionReads,
  family: F,
  scope: Parameters<ProjectionReads["members"]>[0],
) {
  return read.members(scope).ids.flatMap((id) => {
    const fact = read.fact(family, id);
    return fact.kind === "known" ? [{ id, value: fact.value }] : [];
  });
}

/**
 * A Mate's record as the old surfaces read it, what runs for it read from its own parts
 * (`mateParts`): what HQ leaves unsaid is absent.
 */
function mateOf(
  read: ProjectionReads,
  projectId: string,
  mate: NonNullable<PlacementValue["mate"]>,
  org: HqProjectMay | undefined,
  current: boolean,
): HqMate {
  const { work, open } = mate;
  const parts = mateRunsRead(read, projectId);
  const may = current ? mayOf(org, mate.may) : undefined;
  return {
    ...(mate.face === undefined ? {} : { face: mate.face }),
    ...(may ? { may } : {}),
    madeBy: mate.madeBy,
    standupRequestedBy: mate.standupRequestedBy,
    ...(mate.birthId === undefined ? {} : { birthId: mate.birthId }),
    ...(mate.importProcessId === undefined ? {} : { importProcessId: mate.importProcessId }),
    ...(mate.automated === undefined ? {} : { automated: mate.automated }),
    // Its parts unread or saying none, its record says nothing of what runs for it.
    ...(parts.known && parts.runs !== undefined ? { runs: parts.runs } : {}),
    ...(mate.task === undefined ? {} : { task: mate.task }),
    ...(work === undefined ? {} : { work }),
    ...(open === undefined ? {} : { open }),
    ...(mate.stage === undefined ? {} : { stage: mate.stage }),
    ...(mate.serviceAsks === undefined ? {} : { serviceAsks: mate.serviceAsks }),
    ...(mate.keyRefused === true ? { keyRefused: true as const } : {}),
    ...(mate.keyWithoutProject === true ? { keyWithoutProject: true as const } : {}),
    ...(mate.answersServices === true ? { answersServices: true as const } : {}),
    ...(mate.failedServices === undefined ? {} : { failedServices: mate.failedServices }),
    ...(mate.elsewhereSince === undefined ? {} : { elsewhereSince: mate.elsewhereSince }),
  };
}

/**
 * An application's Zerops stage and production with their deploys, each with what the person may
 * do with it; none where HQ sent none this build can read.
 */
function environmentsOfApp(
  environments: EnvironmentsWithJobs["environments"],
  navigation: ReturnType<typeof knownAppDeploys>,
  offers: (projectId: string, tier: "stage" | "production") => HqOffers | undefined,
): Pick<HqStructure["apps"][number], "environments"> {
  if (environments === undefined) return {};
  // Git and an outside production have no outward project DTO.
  return {
    environments: environments
      .filter((row): row is HqNavigationEnvironment => row.target.kind === "zerops")
      .map((environment) => {
        const can =
          environment.target.kind === "zerops"
            ? offers(environment.target.projectId, environment.tier)
            : undefined;
        const source = navigation?.environments?.find((entry) => entry.id === environment.id);
        const { may: _may, ...row } = environment;
        return {
          ...row,
          ...(can ? { can } : {}),
          ...(source && "may" in source && source.may ? { may: source.may } : {}),
        };
      }),
  };
}

const offered = (can: HqOffers | undefined) => (can === undefined ? {} : { can });

/**
 * A project as the person's own Zerops list reads it, joined by id to HQ's row. Until that list
 * holds it (not read yet, no access) its name is absent and it is not deleting.
 */
const rosterOf = (read: ProjectionReads, projectId: string) => read.fact("project", projectId);

/** The Mate's name HQ holds, else the project's in the person's own Zerops list. */
export function placementName(
  read: ProjectionReads,
  projectId: string,
  hqName: string | undefined,
) {
  if (hqName !== undefined) return hqName;
  const roster = rosterOf(read, projectId);
  return roster.kind === "known" && roster.value.name !== "" ? roster.value.name : undefined;
}

/** A name drawn by a surface, including where neither owner named the project. */
export const shownProjectName = (name: string | undefined): string => name ?? "Unknown";

/** Whether HQ offers the reader Set up Mate on this project. */
const offersSetUp = (placement: PlacementValue) => setUpOffer(placement).setUpOffered === true;

/** The projects HQ places in an application, each with its placement and its kind there. */
export function applicationPlacements(
  id: string,
  structure: Pick<HqStructureValue, "projectIds"> | undefined,
  placements: ReadonlyMap<string, PlacementValue>,
) {
  return (
    structure?.projectIds ??
    [...placements].flatMap(([projectId, placed]) => (placed.appId === id ? [projectId] : []))
  ).flatMap((projectId) => {
    const placement = placements.get(projectId);
    return placement === undefined
      ? []
      : [{ projectId, placement, kind: placement.kind ?? "unknown" }];
  });
}

/**
 * The organization's placements by project, listed once for every application that reads its own:
 * listed again for each, a switch of Mates went through all of them twice per application.
 */
const placementsByProject: Projection<string, ReadonlyMap<string, PlacementValue>> = {
  name: "placementsByProject",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    new Map(listed(read, "placement", placementsScope(orgId)).map(({ id, value }) => [id, value])),
  equals: (before, after) =>
    before.size === after.size &&
    [...before].every(([id, value]) => sameValue(value, after.get(id))),
};

/** The projects HQ places in one application, from the organization's placements as listed. */
export function placedInApplication(read: ProjectionReads, orgId: string, appId: string) {
  return applicationPlacements(
    appId,
    knownStructure(read, appId),
    read.derived(placementsByProject, orgId),
  );
}

/**
 * What HQ says the reader may do in a project placed in `appId`: nothing while the project stands
 * elsewhere by now, so a list late on its move lends no right to its former application.
 */
const placementMay = (placement: PlacementValue | undefined, appId: string | null) =>
  placement?.appId !== undefined && placement.appId !== appId ? undefined : placement?.may;

/**
 * What the person may do with an application as HQ says it, or, from an HQ that sends no list,
 * as their own Zerops read decides it (`applicationCan`).
 */
export function applicationOffersOf(
  read: ProjectionReads,
  orgId: string,
  facts: ReturnType<typeof livePermissionFacts>,
  structure: HqStructureValue | undefined,
  appFacts: ApplicationFacts,
): HqOffers | undefined {
  const org = lastOrganizationMay(read, orgId);
  const may = structure && mayOf(org, structure.may);
  if (may !== undefined) return applicationRights(org ?? [], may, appFacts.putLive);
  return org === undefined ? applicationCan(facts, structure, appFacts) : undefined;
}

/**
 * What the person may do with an application (`applicationOffers`), once its inputs are read: its
 * `structure:` record (the projects it holds, who merges) and those projects. `undefined` while any
 * is awaited, so a verb not read yet is never drawn as refused; a record decided without a verb is
 * HQ's settled omission.
 */
export const applicationCan = (
  facts: ReturnType<typeof livePermissionFacts>,
  structure: HqStructureValue | undefined,
  appFacts: ApplicationFacts,
) =>
  structure === undefined
    ? undefined
    : decided(facts, applicationProjects(appFacts), (live) => applicationOffers(live, appFacts));

function structureOf(read: ProjectionReads, orgId: string): HqStructure | null {
  if (
    read.coverage(hqAppsScope(orgId)) !== "complete" &&
    read.members(hqAppsScope(orgId)).ids.length === 0
  )
    return null;
  const structureLive = currentScope(read, hqStructuresScope(orgId));
  const projectsLive = currentScope(read, placementsScope(orgId));
  const deploysLive = currentScope(read, hqAppDeploysScope(orgId));
  const orgMay = organizationMay(read, orgId);
  const placements = new Map(
    listed(read, "placement", placementsScope(orgId)).map(({ id, value }) => [id, value]),
  );
  // What the person may do with each, from their own live read of Zerops (`zeropsOffers`).
  const facts = livePermissionFacts(read, orgId);
  // A Mate's own verbs wait for its project alone, never for the rest of the organization.
  const ownFacts = projectPermissionFacts(read, orgId);
  const org = lastOrganizationMay(read, orgId);
  const placementCan = (
    projectId: string,
    kind: string,
    app: ApplicationFacts,
    placement: PlacementValue,
    appId: string | null,
  ) => {
    const web =
      decided(facts, [projectId, ...app.projectIds], (live) =>
        placementOffers(live, { projectId, kind }, app),
      ) ??
      (isMateKind(kind)
        ? decided(ownFacts, [projectId], (live) => mateProjectOffers(live, projectId, kind))
        : undefined);
    return org === undefined && placement.may === undefined
      ? web
      : placementRights(placementMay(placement, appId), kind, web);
  };
  const ungroupedApp: ApplicationFacts = { projectIds: [], placements: [], production: null };
  // The organization's verbs from the person's Zerops membership alone (`organizationOfferStates`).
  const organization = read.derived(organizationOfferStates, orgId);
  return {
    ...(orgMay === undefined ? {} : { may: orgMay }),
    ...(organization.kind === "known" ? { can: organization.can } : {}),
    // Placeable: in the person's own live Zerops list, with no row in HQ's read structure.
    ...(facts === undefined || read.coverage(placementsScope(orgId)) !== "complete"
      ? {}
      : {
          placeable: Object.fromEntries(
            read.members(projectsScope(orgId)).ids.flatMap((projectId) => {
              if (placements.has(projectId)) return [];
              const can = decided(facts, [projectId], (live) => placeableOffers(live, projectId));
              return can === undefined ? [] : [[projectId, can]];
            }),
          ),
        }),
    apps: listed(read, "hqApp", hqAppsScope(orgId)).map(({ id, value: app }) => {
      // Its structure fields from its own `structure:<appId>`, absent until that is read.
      const known = knownStructure(read, id);
      const structure = known ?? {};
      const told = knownAppChanges(read, id);
      const releases = knownAppReleases(read, id);
      const deploys = knownAppDeploys(read, id);
      const board = knownAppBoard(read, id);
      const projects = applicationPlacements(id, structure, placements);
      const appFacts: ApplicationFacts = applicationFacts(deploys, structure, projects, releases);
      // HQ's offer takes the place of Add only where no other Mate of the application needs it.
      const setUpOffered =
        projectsLive &&
        projects.some((row) => offersSetUp(row.placement)) &&
        !projects.some((row) => row.placement.mate != null && !offersSetUp(row.placement));
      const can = applicationOffersOf(read, orgId, facts, known, appFacts);
      const may = structureLive && known !== undefined ? mayOf(org, known.may) : undefined;
      return {
        id,
        name: app.name ?? "Unknown",
        ...(may ? { may } : {}),
        ...(setUpOffered ? { setUpOffered: true as const } : {}),
        ...offered(can),
        ...(can !== undefined
          ? {}
          : org !== undefined
            ? { canBeforeProjects: applicationRightsBeforeStructure(org, appFacts.putLive) }
            : ownFacts === undefined
              ? {}
              : { canBeforeProjects: applicationOffersBeforeProjects(ownFacts, appFacts) }),
        ...(releases?.problems === undefined ? {} : { problems: releases.problems }),
        ...(structure.operation === undefined ? {} : { operation: structure.operation }),
        // Deleting: as HQ lists it, then each project the person's own Zerops list shows deleting.
        ...(structure.contents === undefined
          ? {}
          : {
              contents: {
                ...structure.contents,
                deletingProjectIds: [
                  ...new Set([
                    ...structure.contents.deletingProjectIds,
                    ...projects.flatMap(({ projectId }) => {
                      const roster = rosterOf(read, projectId);
                      return roster.kind === "known" && roster.value.status === "DELETING"
                        ? [projectId]
                        : [];
                    }),
                  ]),
                ],
              },
            }),
        ...(structure.births === undefined ? {} : { births: structure.births }),
        ...(told?.asks === undefined ? {} : { asks: told.asks }),
        ...(releases?.releaseOffer === undefined ? {} : { releaseOffer: releases.releaseOffer }),
        ...(board?.intake === undefined ? {} : { intake: board.intake }),
        ...(structure.mergers == null ? {} : { mergers: structure.mergers }),
        ...(structure.newWorkStart === undefined ? {} : { newWorkStart: structure.newWorkStart }),
        ...(structure.dropDeletesBranch === undefined
          ? {}
          : { dropDeletesBranch: structure.dropDeletesBranch }),
        ...(structure.hiddenEnvironments === undefined
          ? {}
          : { hiddenEnvironments: structure.hiddenEnvironments }),
        ...(structure.places === undefined ? {} : { places: structure.places }),
        // A production's deploy reads who merges: decided once the structure is read.
        ...environmentsOfApp(
          environmentsWithJobs(read, id)?.environments,
          deploysLive ? deploys : undefined,
          (projectId, tier) => {
            const placement = placements.get(projectId);
            return org === undefined && placement?.may === undefined
              ? decided(
                  known === undefined ? undefined : facts,
                  [projectId, ...appFacts.projectIds],
                  (live) => environmentOffers(live, { projectId, tier }, appFacts),
                )
              : environmentRights(placementMay(placement, id));
          },
        ),
        projects: projects.map(({ projectId, placement, kind }) => ({
          projectId,
          name: placementName(read, projectId, placement.name),
          kind,
          mate:
            placement.mate == null
              ? placement.mate
              : mateOf(read, projectId, placement.mate, org, projectsLive),
          ...(projectsLive && placementMay(placement, id)
            ? { may: placementMay(placement, id) }
            : {}),
          ...(placement.operation === undefined ? {} : { operation: placement.operation }),
          ...(placement.offers === undefined ? {} : { offers: placement.offers }),
          ...offered(placementCan(projectId, kind, appFacts, placement, id)),
        })),
      };
    }),
    ungrouped: [...placements].flatMap(([projectId, placement]) =>
      placement.appId !== null || placement.mate == null
        ? []
        : [
            {
              projectId,
              name: placementName(read, projectId, placement.name),
              mate: mateOf(read, projectId, placement.mate, org, projectsLive),
              ...(projectsLive && placement.may ? { may: placement.may } : {}),
              ...(placement.operation === undefined ? {} : { operation: placement.operation }),
              ...(placement.offers === undefined ? {} : { offers: placement.offers }),
              ...offered(
                placementCan(projectId, placement.kind ?? "mate", ungroupedApp, placement, null),
              ),
            },
          ],
    ),
  };
}

/**
 * HQ's structure of the organization (`structureOf`), derived once for both navigations and only
 * when what it reads moves: a step of HQ's stream, which the navigation's standing reads, leaves it.
 */
export const hqNavigationStructure = {
  name: "hqNavigationStructure",
  keyOf: (orgId) => orgId,
  derive: structureOf,
  equals: sameValue,
} satisfies Projection<string, HqStructure | null>;

function navigationOf(
  read: ProjectionReads,
  orgId: string,
  includePeople: boolean,
): HqNavigationRead {
  const scope = hqAppsScope(orgId);
  const { complete, reconnecting, unavailableReason } = scopeFreshness(read, scope);
  const organizationFact = read.fact("hqOrganization", orgId);
  const organization = organizationFact.kind === "known" ? organizationFact.value : null;
  const phase = read.phase(scope);
  const link = read.stream(linkKeys.hq(orgId));
  const refused = [link, read.stream(scope)].find((stream) => stream.phase === "refused");
  const declared = hqProtocolOf(read, orgId);
  return {
    updateRequired: declared !== null && !supportsHqCore(declared),
    coreBuild: declared?.build,
    structure: read.derived(hqNavigationStructure, orgId),
    organization,
    people: includePeople
      ? Object.fromEntries(
          [...zeropsPeople(read, orgId)].map(([id, { name, called, clientUserId, avatarUrl }]) => [
            id,
            { name, called, clientUserId, avatarUrl },
          ]),
        )
      : {},
    read: complete ? "read" : phase === "idle" || phase === "paused" ? "unread" : "reading",
    refusal: refused?.fault?.message ?? null,
    link: hqLinkOf(read, orgId),
    writesHeld: hqAwayAnswer(hqLineOf(read, orgId)) !== null,
    retrying: !complete && reconnecting,
    capped:
      !complete &&
      link.phase === "recovering" &&
      retryDelayMs(link.failures, 1) >= STREAM_POLICY.backoffCapMs,
    unreachable: !complete && hqFirstAnswerFailing(read, orgId),
    slow: !complete && scopeSlow(read, scope),
    ...(unavailableReason === undefined ? {} : { unavailableReason }),
  };
}
/** Structure and navigation standing have no dependency on individual people. */
export const hqMenuNavigation = {
  name: "hqMenuNavigation",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => navigationOf(read, orgId, false),
  equals: sameValue,
} satisfies Projection<string, HqNavigationRead>;

/**
 * Whether HQ's navigation has answered for the organization: read, refused, failing past a first
 * try's grace before a first answer (`unreachable`, as the menu says it) or its retries capped, or
 * its Core told to update. Until then its names and groups may still
 * come: a surface that draws them holds on, within its own patience.
 */
export function hqNavigationAnswered(
  navigation: Pick<
    HqNavigationRead,
    "read" | "refusal" | "capped" | "unreachable" | "updateRequired"
  >,
): boolean {
  return (
    navigation.read === "read" ||
    navigation.refusal !== null ||
    navigation.capped ||
    navigation.unreachable ||
    navigation.updateRequired
  );
}

/**
 * What HQ computed of the reader for each project it places, by project: whether it is theirs
 * (*Mine*), whether it waits on them, and how much of it they have not seen. Apart from the
 * navigation: it moves with every result a Mate publishes.
 */
export const hqPersonFacts: Projection<string, Readonly<Record<string, HqPersonFacts>>> = {
  name: "hqPersonFacts",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      listed(read, "placement", placementsScope(orgId)).flatMap(({ id, value }) =>
        value.person === undefined ? [] : [[id, value.person]],
      ),
    ),
  equals: sameValue,
};

/** How the organization's HQ stands, as its navigation says it; `null` before it said. */
export const hqStatus: Projection<string, HqStatusValue | null> = {
  name: "hqStatus",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const fact = read.fact("hqStatus", orgId);
    return fact.kind === "known" && read.members(hqStatusScope(orgId)).ids.includes(orgId)
      ? fact.value
      : null;
  },
  equals: sameValue,
};

/**
 * Each application's open changes as HQ's navigation says them, for the menu's change rows: what
 * the menu draws and orders, never a change's contents. An application whose record holds no
 * readable changes (unsaid, or one this build cannot decode) is absent: not told yet.
 */
export const hqAppChanges: Projection<
  string,
  Readonly<Record<string, NonNullable<HqAppChangesValue["changes"]>>>
> = {
  name: "hqAppChanges",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      listed(read, "hqAppChanges", hqAppChangesScope(orgId)).flatMap(({ id, value }) =>
        value.changes === undefined ? [] : [[id, value.changes]],
      ),
    ),
  equals: sameValue,
};

/**
 * The `mate-detail` owners of each Mate HQ places in these applications (`mateDetailOwner`): what a
 * surface drawing the applications' change cards and previews holds while drawn.
 */
export const appMateDetailOwners: Projection<
  { readonly orgId: string; readonly appIds: ReadonlyArray<string> },
  ReadonlyArray<string>
> = {
  name: "appMateDetailOwners",
  keyOf: ({ orgId, appIds }) => `${orgId}/${appIds.join(",")}`,
  derive: (read, { orgId, appIds }) => {
    const apps = new Set(appIds);
    return listed(read, "placement", placementsScope(orgId)).flatMap(({ id, value }) =>
      value.mate == null || value.appId == null || !apps.has(value.appId)
        ? []
        : [mateDetailOwner(id, value.appId)],
    );
  },
  equals: sameValue,
};
