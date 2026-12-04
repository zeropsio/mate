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
import { HQ_OFFER_SET_UP_MATE, type HqOffers } from "@t3tools/shared/hqOffers";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type {
  HqMateWork,
  HqNavigationChange,
  HqNavigationEnvironment,
} from "@t3tools/shared/hqStream";
import { changeWorkKey, type HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  applicationOffers,
  environmentOffers,
  gitEnvironmentOffers,
  organizationOffers,
  placeableOffers,
  placementOffers,
  type ApplicationFacts,
} from "@t3tools/shared/zeropsOffers";
import { isMateKind } from "@t3tools/shared/zeropsRoles";

import type { HqMate, HqStructure } from "../../zerops/hq/client.ts";
import { namedWorkAskKind, standingRow } from "../../zerops/standingTable.ts";
import {
  hqAppsScope,
  hqStatusScope,
  placementsScope,
  type HqAppValue,
  type HqOrganizationValue,
  type HqPersonFacts,
  type HqStatusValue,
  type PlacementValue,
} from "../families/hqNavigation.ts";
import { hqProtocolOf, supportsHqCore } from "../families/hqProtocol.ts";
import { projectsScope } from "../families/project.ts";
import { linkKeys } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { retryDelayMs, STREAM_POLICY } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import { zeropsPeople, type ZeropsPerson } from "./zeropsPeople.ts";

import {
  applicationFacts,
  applicationProjects,
  decided,
  livePermissionFacts,
} from "./permissionFacts.ts";
import { scopeFreshness, scopeSlow } from "./freshness.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";
import { hqLinkOf, type HqLink } from "./hqLink.ts";
import { hqMateLink } from "./hqMates.ts";
import type { RosterRead } from "./projects.ts";

export type HqNavigationPeople = Readonly<
  Record<string, Pick<ZeropsPerson, "name" | "called" | "clientUserId">>
>;

export interface HqNavigationRead extends Pick<ScopeFreshness, "unavailableReason"> {
  /** The viewer's link to HQ (`hqLink`): the one word on whether HQ answers now. */
  readonly link: HqLink;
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
  /** HQ's connection holds, and it is still working on its first answer: slow, not down. */
  readonly slow: boolean;
  /** A caught-up Core has not proved support for the navigation facts this client needs. */
  readonly updateRequired: boolean;
  readonly coreBuild: string | undefined;
}

export interface HqDeliveryNavigationRead extends HqNavigationRead {
  /** Additive delivery reader; protected facts, including Git, without invented project addresses. */
  readonly deliveryEnvironments: Readonly<Record<string, NonNullable<HqAppValue["environments"]>>>;
}

export const hqNavigation = {
  name: "hqNavigation",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => navigationOf(read, orgId, true),
  equals: sameValue,
} satisfies Projection<string, HqDeliveryNavigationRead>;

/** Work reports HQ returned on the application's visible placements. */
export const hqAppMateWork: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<string, { readonly work: HqMateWork; readonly linked: boolean }>>
> = {
  name: "hqAppMateWork",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const app = read.fact("hqApp", appId);
    if (app.kind !== "known") return {};
    const projects = new Set(app.value.projectIds);
    return Object.fromEntries(
      listed(read, "placement", placementsScope(orgId)).flatMap(({ id, value }) => {
        if (app.value.projectIds === undefined ? value.appId !== appId : !projects.has(id))
          return [];
        const legacy = value.mate?.work;
        const legacyWork = legacy != null && "lines" in legacy ? legacy : undefined;
        // Its inventory apart from its placement (`mateInventory`); an older HQ's in its work.
        const inventory = read.fact("mateInventory", id);
        const work =
          inventory.kind === "known" && inventory.value.work !== null
            ? inventory.value.work
            : legacyWork;
        if (work === undefined) return [];
        const linked = hqMateLink.derive(read, { orgId, projectId: id }) === "live";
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
    const app = read.fact("hqApp", appId);
    const environment =
      app.kind === "known"
        ? app.value.environments?.find((candidate) => candidate.id === environmentId)
        : undefined;
    if (environment === undefined) return undefined;
    if (environment.target.kind === "git")
      return decided(livePermissionFacts(read, orgId), [], gitEnvironmentOffers);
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
function listed<F extends "hqApp" | "placement">(
  read: ProjectionReads,
  family: F,
  scope: Parameters<ProjectionReads["members"]>[0],
) {
  return read.members(scope).ids.flatMap((id) => {
    const fact = read.fact(family, id);
    return fact.kind === "known" ? [{ id, value: fact.value }] : [];
  });
}

/** A Mate's record as the old surfaces read it: what HQ leaves unsaid is absent. */
function mateOf(
  mate: NonNullable<PlacementValue["mate"]>,
  /** Who last signed each of its agents in, by login, as HQ keeps it after sign-out too. */
  signers: PlacementValue["everSignedIn"],
  legacyWork?: HqNavigationChange,
): HqMate {
  const { work } = mate;
  return {
    ...(mate.face === undefined ? {} : { face: mate.face }),
    madeBy: mate.madeBy,
    standupRequestedBy: mate.standupRequestedBy,
    ...(mate.birthId === undefined ? {} : { birthId: mate.birthId }),
    ...(mate.importProcessId === undefined ? {} : { importProcessId: mate.importProcessId }),
    ...(mate.automated === undefined ? {} : { automated: mate.automated }),
    ...(mate.preview === undefined ? {} : { preview: mate.preview }),
    ...(mate.task === undefined ? {} : { task: mate.task }),
    ...(mate.taken === undefined ? {} : { taken: mate.taken }),
    ...(work === null || (work !== undefined && "key" in work) ? { work } : {}),
    ...(legacyWork === undefined ? {} : { legacyWork }),
    // Who last signed each of its agents in, as HQ's record keeps it (`Mine` without an owner).
    ...(signers === undefined || Object.keys(signers).length === 0 ? {} : { signers }),
  };
}

/** Use HQ's explicit asks and change order while its Work selection is unavailable. */
export function legacyNavigationWork(app: HqAppValue) {
  const asks: Record<string, HqWorkAsk> = Object.fromEntries(
    (app.asksYou ?? []).map(({ taskId, askedAt }) => [
      `t:${taskId}`,
      { kind: "answer", since: askedAt },
    ]),
  );
  const lines = new Map<string, HqNavigationChange>();
  for (const change of app.changes ?? []) {
    const ask = namedWorkAskKind(change);
    if (ask !== undefined)
      asks[changeWorkKey(change.repo, change.number)] = { kind: ask, since: change.updatedAt };
    const projectId = change.mateProjectId;
    if (projectId == null || change.repo === RECIPE_REPO) continue;
    const previous = lines.get(projectId);
    if (previous !== undefined && (previous.asks || !change.asks)) continue;
    if (standingRow(change) !== undefined) lines.set(projectId, change);
  }
  return { asks, lines };
}

/**
 * An application's Zerops stage and production with their deploys, each with what the person may
 * do with it; none where HQ sent none this build can read.
 */
function environmentsOfApp(
  environments: HqAppValue["environments"],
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
        return can === undefined ? environment : { ...environment, can };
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
const offersSetUp = (placement: PlacementValue) =>
  placement.offers?.includes(HQ_OFFER_SET_UP_MATE) === true;

function structureOf(
  read: ProjectionReads,
  orgId: string,
  organization: HqOrganizationValue | null,
): HqStructure | null {
  if (
    read.coverage(hqAppsScope(orgId)) !== "complete" &&
    read.members(hqAppsScope(orgId)).ids.length === 0
  )
    return null;
  const placements = new Map(
    listed(read, "placement", placementsScope(orgId)).map(({ id, value }) => [id, value]),
  );
  // What the person may do with each, from their own live read of Zerops (`zeropsOffers`).
  const facts = livePermissionFacts(read, orgId);
  const placementCan = (projectId: string, kind: string, app: ApplicationFacts) =>
    decided(facts, [projectId, ...app.projectIds], (live) =>
      placementOffers(live, { projectId, kind }, app),
    );
  const ungroupedApp: ApplicationFacts = { projectIds: [], placements: [], production: null };
  return {
    ...(organization === null ? {} : offered(decided(facts, [], organizationOffers))),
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
      const legacyWork = app.asks === undefined ? legacyNavigationWork(app) : undefined;
      const projects = (
        app.projectIds ??
        [...placements].flatMap(([projectId, placed]) => (placed.appId === id ? [projectId] : []))
      ).flatMap((projectId) => {
        const placement = placements.get(projectId);
        return placement === undefined
          ? []
          : [{ projectId, placement, kind: placement.kind ?? "unknown" }];
      });
      const appFacts: ApplicationFacts = applicationFacts(app, projects);
      // HQ's offer takes the place of Add only where no other Mate of the application needs it.
      const setUpOffered =
        projects.some((row) => offersSetUp(row.placement)) &&
        !projects.some((row) => isMateKind(row.kind) && !offersSetUp(row.placement));
      return {
        id,
        name: app.name ?? "Unknown",
        ...(setUpOffered ? { setUpOffered: true as const } : {}),
        ...offered(
          decided(facts, applicationProjects(appFacts), (live) =>
            applicationOffers(live, appFacts),
          ),
        ),
        ...(app.problems === undefined ? {} : { problems: app.problems }),
        ...(app.operation === undefined ? {} : { operation: app.operation }),
        // Deleting: as HQ lists it, then each project the person's own Zerops list shows deleting.
        ...(app.contents === undefined
          ? {}
          : {
              contents: {
                ...app.contents,
                deletingProjectIds: [
                  ...new Set([
                    ...app.contents.deletingProjectIds,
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
        ...(app.births === undefined ? {} : { births: app.births }),
        asks: app.asks ?? legacyWork?.asks,
        ...(app.releaseOffer === undefined ? {} : { releaseOffer: app.releaseOffer }),
        ...(app.intake === undefined ? {} : { intake: app.intake }),
        ...(app.mergers == null ? {} : { mergers: app.mergers }),
        ...(app.draftMode === undefined ? {} : { draftMode: app.draftMode }),
        ...(app.automaticSteps === undefined ? {} : { automaticSteps: app.automaticSteps }),
        ...(app.newWorkStart === undefined ? {} : { newWorkStart: app.newWorkStart }),
        ...(app.hiddenEnvironments === undefined
          ? {}
          : { hiddenEnvironments: app.hiddenEnvironments }),
        ...environmentsOfApp(app.environments, (projectId, tier) =>
          decided(facts, [projectId, ...appFacts.projectIds], (live) =>
            environmentOffers(live, { projectId, tier }, appFacts),
          ),
        ),
        projects: projects.map(({ projectId, placement, kind }) => ({
          projectId,
          name: placementName(read, projectId, placement.name),
          kind,
          mate:
            placement.mate == null
              ? placement.mate
              : mateOf(placement.mate, placement.everSignedIn, legacyWork?.lines.get(projectId)),
          ...(placement.operation === undefined ? {} : { operation: placement.operation }),
          ...(placement.offers === undefined ? {} : { offers: placement.offers }),
          ...offered(placementCan(projectId, kind, appFacts)),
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
              mate: mateOf(placement.mate, placement.everSignedIn),
              ...(placement.operation === undefined ? {} : { operation: placement.operation }),
              ...(placement.offers === undefined ? {} : { offers: placement.offers }),
              ...offered(placementCan(projectId, placement.kind ?? "mate", ungroupedApp)),
            },
          ],
    ),
  };
}

function navigationOf(
  read: ProjectionReads,
  orgId: string,
  includePeople: boolean,
): HqDeliveryNavigationRead {
  const scope = hqAppsScope(orgId);
  const { complete, reconnecting, unavailableReason } = scopeFreshness(read, scope);
  const organizationFact = read.fact("hqOrganization", orgId);
  const organization = organizationFact.kind === "known" ? organizationFact.value : null;
  const phase = read.stream(scope).phase;
  const link = read.stream(linkKeys.hq(orgId));
  const refused = [link, read.stream(scope)].find((stream) => stream.phase === "refused");
  const declared = hqProtocolOf(read, orgId);
  return {
    updateRequired: declared !== null && !supportsHqCore(declared),
    coreBuild: declared?.build,
    structure: structureOf(read, orgId, organization),
    deliveryEnvironments: Object.fromEntries(
      listed(read, "hqApp", scope).flatMap(({ id, value }) =>
        value.environments === undefined ? [] : [[id, value.environments]],
      ),
    ),
    organization,
    people: includePeople
      ? Object.fromEntries(
          [...zeropsPeople(read, orgId)].map(([id, { name, called, clientUserId }]) => [
            id,
            { name, called, clientUserId },
          ]),
        )
      : {},
    read: complete ? "read" : phase === "idle" || phase === "paused" ? "unread" : "reading",
    refusal: refused?.fault?.message ?? null,
    link: hqLinkOf(read, orgId),
    retrying: !complete && reconnecting,
    capped:
      !complete &&
      link.phase === "recovering" &&
      retryDelayMs(link.failures, 1) >= STREAM_POLICY.backoffCapMs,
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
} satisfies Projection<string, HqDeliveryNavigationRead>;

/**
 * Whether HQ's navigation has answered for the organization: read, refused, its retries capped
 * before a first answer, or its Core told to update. Until then its names and groups may still
 * come: a surface that draws them holds on, within its own patience.
 */
export function hqNavigationAnswered(
  navigation: Pick<HqNavigationRead, "read" | "refusal" | "capped" | "updateRequired">,
): boolean {
  return (
    navigation.read === "read" ||
    navigation.refusal !== null ||
    navigation.capped ||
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
  Readonly<Record<string, NonNullable<HqAppValue["changes"]>>>
> = {
  name: "hqAppChanges",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      listed(read, "hqApp", hqAppsScope(orgId)).flatMap(({ id, value }) =>
        value.changes === undefined ? [] : [[id, value.changes]],
      ),
    ),
  equals: sameValue,
};
