import {
  connectionCatalogDisplayUrl,
  type EnvironmentConnectionPresentation,
} from "@t3tools/client-runtime/connection";
import {
  projectKeyOf,
  ZeropsProjectId,
  type ProjectRef,
} from "@t3tools/client-runtime/zerops/data";
import {
  placeListing,
  placeProjects,
  type HqMates,
  type HqPlacement,
} from "@t3tools/client-runtime/zerops/hq";
import type { Known, Shown } from "@t3tools/client-runtime/zerops/knowledge";
import {
  admittedOnly,
  takenBotNames,
  type TakenBotNames,
  heldCandidates,
  type CandidateRow,
} from "@t3tools/client-runtime/zerops/projections";
import type { EnvironmentId } from "@t3tools/contracts";
import { mainThreadOf } from "@t3tools/shared/hqMates";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import {
  inventoryTopology,
  EMPTY_PROJECT_TOPOLOGY_SNAPSHOT,
  type ProjectTopologySnapshot,
  accountReadsAtom,
  inventoryContents,
  type InventoryContents,
  inventoryPlacements,
  inventoryPlacementStatus,
  mateListingsAtom,
  routePreviewAtom,
  shownHqMatesAtom,
  shownHqNavigationAtom,
  shownHqStatusAtom,
  shownProjectsAtom,
  type HqNavigationPeople,
  type HqNavigationRead,
  shownHqMenuNavigationAtom,
} from "@t3tools/client-runtime/data";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { HqStanding } from "../zerops/accountHq";
import { readMateMemory, type MateMemory } from "../zerops/mateIdentityMemory";
import {
  registeredZeropsOrigins,
  rowEnvironment,
} from "@t3tools/client-runtime/zerops/environmentOrigins";
export { zeropsFeeds } from "../zerops/feeds";
import { findInventoryProjectRef, type InventoryProjection } from "@t3tools/client-runtime/data";
import { environmentPresentations } from "./presentation";

/**
 * `deriveZeropsThreadModel`, re-exported from thread state alongside the
 * other Zerops derivations this module owns. Not an Effect `Atom` in its
 * own right — the model has no subscription to hold: it is a pure
 * projection of activities (already local component state) and the
 * lifecycle feed (`useZeropsLifecycle`), so the caller memoizes it on
 * reference identity the same way it memoizes every other thread
 * derivation (`useMemo`), rather than this module owning a second copy of
 * that state behind an atom.
 */
export { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";

/**
 * HQ's navigation of the organization in view (`@t3tools/client-runtime/data` `hqNavigation`): its
 * applications and where HQ places each project, as the account's store holds them.
 */
export const hqNavigationAtom = shownHqMenuNavigationAtom;
export type HqNavigationView = HqNavigationRead & { readonly orgId: string | null };

/**
 * How many tasks wait for an application's automated Mates to be free, as HQ's navigation says
 * it: 0 where it takes none, or HQ has not said. One number per application, so a row redraws
 * only when its own count moves.
 */
export const appTasksWaitingAtom = Atom.family((appId: string) =>
  Atom.make(
    (get): number =>
      get(hqNavigationAtom).structure?.apps.find((app) => app.id === appId)?.intake?.waiting ?? 0,
  ).pipe(Atom.withLabel(`zerops:tasks-waiting:${appId}`)),
);

/** Whether an application takes tasks from GitHub issues, as HQ's navigation says it. */
export const appTakesIssuesAtom = Atom.family((appId: string) =>
  Atom.make(
    (get): boolean =>
      get(hqNavigationAtom).structure?.apps.find((app) => app.id === appId)?.intake != null,
  ).pipe(Atom.withLabel(`zerops:takes-issues:${appId}`)),
);

const HQ_STANDING_UNKNOWN: HqStanding = { kind: "unknown" };

/**
 * Where the organization in view's HQ stands, as its navigation last said it (SPEC §4): serving —
 * with the Core it runs and its parts — or refusing this person; no read of its own, nothing on a
 * timer.
 */
export const hqStandingAtom = Atom.make((get): HqStanding => {
  const navigation = get(shownHqNavigationAtom);
  // Refused exactly when the navigation's refusal is set: both read its link, then its scope.
  if (navigation.unavailableReason !== undefined)
    return { kind: "refused", reason: navigation.unavailableReason };
  const organization = navigation.organization;
  const status = get(shownHqStatusAtom);
  if (organization === null || status === null) return HQ_STANDING_UNKNOWN;
  return {
    kind: "healthy",
    build: organization.build,
    parts: status.parts,
  };
}).pipe(Atom.withLabel("zerops:hq-standing"));

/**
 * Where HQ places each project of the organization in view, as last known; null while nothing
 * is known of its structure — placement is unread, not ungrouped. An open birth or a setup press
 * places nothing (`placementsOf`): each is the menu's member (`menuTree`).
 */
export const hqPlacementsAtom = Atom.make((get): ReadonlyMap<string, HqPlacement> | null => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? null
    : get(account.data.project(inventoryPlacements, account.orgId));
}).pipe(Atom.withLabel("zerops:hq-placements"));

/** Coverage of HQ placement; an app baseline alone cannot prove an ungrouped row. */
export const hqPlacementStatusAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? { complete: false, live: false, reconnecting: false }
    : get(account.data.project(inventoryPlacementStatus, account.orgId));
}).pipe(Atom.withLabel("zerops:hq-placement-status"));

/**
 * The Mates the reader may observe, as HQ relays them (`hqMates`): each by its project, its
 * presence and its overview's sections.
 */
export interface HqMatesView {
  readonly organizationId: string;
  readonly mates: HqMates;
}

/** The Mates of the organization in view, as HQ last told them; null without one in view. */
export const hqMatesAtom = Atom.make((get): HqMatesView | null => {
  const orgId = get(accountReadsAtom)?.orgId ?? null;
  if (orgId === null) return null;
  const { mates } = get(shownHqMatesAtom);
  return { organizationId: orgId, mates: new Map(Object.entries(mates)) };
}).pipe(Atom.withLabel("zerops:hq-mates"));

/** The project whose Mate HQ says serves `environmentId`, in `view`; null where HQ names none. */
export function hqProjectOf(view: HqMatesView | null, environmentId: EnvironmentId): string | null {
  for (const [projectId, mate] of view?.mates ?? []) {
    if (mate.identity?.environmentId === environmentId) return projectId;
  }
  return null;
}

/**
 * `hqProjectOf`, else the project the last visit remembered for the environment: navigation names
 * a Mate and its project before the overview names its environment, and a conversation's route
 * holds only the environment.
 */
export function hqProjectOrRemembered(
  view: HqMatesView | null,
  environmentId: EnvironmentId,
  memory: MateMemory = readMateMemory(),
): string | null {
  return hqProjectOf(view, environmentId) ?? memory[environmentId]?.projectId ?? null;
}

/** `hqProjectOrRemembered` for one environment: re-read only when HQ moves the project it names. */
export const hqProjectAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => hqProjectOrRemembered(get(hqMatesAtom), environmentId)).pipe(
    Atom.withLabel(`zerops:hq-project:${environmentId}`),
  ),
);

/** The people HQ named for the organization in view, by Zerops user id; null while none are. */
export const hqPeopleAtom = Atom.make((get): HqNavigationPeople | null => {
  const navigation = get(shownHqNavigationAtom);
  return navigation.read === "unread" ? null : navigation.people;
}).pipe(Atom.withLabel("zerops:hq-people"));

const NO_PLACEMENTS: ReadonlyMap<string, HqPlacement> = new Map();

/** The inventory projection, read directly from the mounted account's facts. */
export const inventoryReadAtom = Atom.make((get): InventoryContents | null => {
  const account = get(accountReadsAtom);
  if (account === null || account.organization === null) return null;
  const { data, organization, viewer } = account;
  return get(data.project(inventoryContents, { organization, viewer }));
}).pipe(Atom.withLabel("data:inventory"));

/** One environment this renderer registered, as the connection catalog presents it. */
export interface ZeropsEnvironmentEntry {
  readonly environmentId: EnvironmentId;
  readonly displayUrl: string | null;
  readonly connection: EnvironmentConnectionPresentation;
  /**
   * The Zerops project its own descriptor states (`zerops.projectId`): null for a server that runs
   * outside Zerops, undefined while its server has not answered.
   */
  readonly zeropsProjectId: string | null | undefined;
}

/** Every registered environment: the environments atom the listing, names and Mates join. */
export const zeropsEnvironmentsAtom = Atom.make((get): ReadonlyArray<ZeropsEnvironmentEntry> =>
  [...get(environmentPresentations.presentationsAtom)].map(([environmentId, presentation]) => ({
    environmentId,
    displayUrl: connectionCatalogDisplayUrl(presentation.entry),
    connection: presentation.connection,
    zeropsProjectId:
      presentation.serverConfig === null
        ? undefined
        : (presentation.serverConfig.environment.zerops?.projectId ?? null),
  })),
).pipe(Atom.withLabel("zerops:environments"));

const UNREAD: Known<never> = { state: "unread", waitingFor: null };

/**
 * The active organization's listing as the account reads it (`mateListingsAtom`: its projects as
 * the account's store lists them, their services as the runtime reads them), each project where HQ
 * places it, with the test a row's project must pass to be shown: unread until the account has
 * an organization selected, and withheld whole while its access lapses (§3.1). The rows and the
 * names each read it their own way.
 */
const shownListingAtom = Atom.make(
  (
    get,
  ): {
    readonly listing: Shown<ReadonlyArray<CandidateRow>>;
    readonly admits: (row: CandidateRow) => boolean;
  } => {
    const organization = get(accountReadsAtom)?.organization ?? null;
    const inventory = get(inventoryReadAtom);
    if (organization === null || inventory === null) {
      return { listing: UNREAD, admits: NONE };
    }
    const listed = get(mateListingsAtom).find(
      ({ organizationId }) => organizationId === organization.organizationId,
    );
    const placements = get(hqPlacementsAtom) ?? NO_PLACEMENTS;
    // The project family holds each project's grants; HQ owns its placement.
    return {
      // Each project where HQ places it (ADR 0002): its group, its kind, its Mate's face.
      listing: placeListing(listed?.listing ?? UNREAD, placements),
      admits: (row) => {
        const key = projectKeyOf({
          kind: "project",
          organization,
          projectId: ZeropsProjectId.make(row.project.id),
        });
        return inventory.projectRefs.has(key) && inventory.authority.get(key)?.kind !== "withheld";
      },
    };
  },
).pipe(Atom.withLabel("zerops:shown-listing"));

const NONE = (): boolean => false;

/**
 * The active organization's Mate rows (DESIGN §2.B B4): its listing with only the rows of projects
 * the inventory admits, and withholding applied here, at the read (§3.1, §4.2 G12): without the
 * rows of a project the grant withholds alone, which leaves the listing partial. Derived, so
 * nothing it held outlives the account.
 */
export const mateRowsAtom = Atom.make((get): Shown<ReadonlyArray<CandidateRow>> => {
  const { listing, admits } = get(shownListingAtom);
  // Placed anew on every HQ answer: each row the answer left as it was stays the row it was, and
  // an answer that moved none moves no reader.
  return shareEqual(
    Option.getOrUndefined(get.self<Shown<ReadonlyArray<CandidateRow>>>()),
    listing.state === "known" ? admittedOnly(listing, admits) : listing,
  );
}).pipe(Atom.withLabel("zerops:mate-rows"));

/**
 * One project's Mate row from the reads made of it alone (`routePreviewAtom`), placed and admitted as
 * the listing's rows are and with their keys: a page that names its project needs no other project
 * read first. Undefined until those reads answer.
 */
export const projectMateRowAtom = Atom.family((projectId: string) =>
  Atom.make((get): CandidateRow | undefined => {
    const row = get(routePreviewAtom(projectId))?.rows[0];
    if (row === undefined || !get(shownListingAtom).admits(row)) return undefined;
    const [project] = placeProjects([row.project], get(hqPlacementsAtom) ?? NO_PLACEMENTS);
    return project === undefined ? undefined : { ...row, project };
  }).pipe(Atom.withEquality(sameValue), Atom.withLabel(`zerops:project-mate-row:${projectId}`)),
);

/**
 * Whether the rows lack anything still on its way for this person: the roster is whole, and every
 * project it lists that has no row is one this person can never see (`projectsNeverSeen`: the
 * grant withholds it, NO_ACCESS, a denial confirmed).
 */
export const candidateListingWholeAtom = Atom.make((get): boolean => {
  const organization = get(accountReadsAtom)?.organization ?? null;
  const inventory = get(inventoryReadAtom);
  if (inventory === null || organization === null) return false;
  const rows = get(mateRowsAtom);
  const roster = get(shownProjectsAtom);
  if (rows.state !== "known" || roster.orgId !== organization.organizationId || !roster.complete)
    return false;
  const shown = new Set(heldCandidates(rows).rows.map((row) => row.project.id));
  const neverSeen = (projectId: string) =>
    inventory.authority.get(
      projectKeyOf({ kind: "project", organization, projectId: ZeropsProjectId.make(projectId) }),
    )?.kind === "withheld";
  return roster.projects.every((project) => shown.has(project.id) || neverSeen(project.id));
}).pipe(Atom.withLabel("zerops:candidate-listing-whole"));

/** The names the active organization's Mates go by, from HQ's placements alone (`takenBotNames`). */
export const takenBotNamesAtom = Atom.make((get): TakenBotNames =>
  takenBotNames(get(hqPlacementsAtom)),
).pipe(Atom.withLabel("zerops:taken-bot-names"));

/**
 * The derived half of the environment → project index (DESIGN §2.C C3): the project each
 * registered environment's descriptor states, and the one each listing row that reaches an
 * environment belongs to, or the one HQ says its Mate serves. A registration record is the third
 * source (`environmentProjectRef`).
 */
export interface EnvironmentProjects {
  readonly described: ReadonlyMap<EnvironmentId, string>;
  readonly listed: ReadonlyMap<EnvironmentId, string>;
}

export const environmentProjectsAtom = Atom.make((get): EnvironmentProjects => {
  const environments = get(zeropsEnvironmentsAtom);
  const described = new Map<EnvironmentId, string>();
  for (const environment of environments) {
    if (typeof environment.zeropsProjectId === "string")
      described.set(environment.environmentId, environment.zeropsProjectId);
  }
  const registered = registeredZeropsOrigins(environments);
  const listed = new Map<EnvironmentId, string>();
  for (const row of heldCandidates(get(mateRowsAtom)).rows) {
    const environmentId = rowEnvironment(row, registered);
    if (environmentId !== undefined && !listed.has(environmentId))
      listed.set(environmentId, row.project.id);
  }
  for (const [projectId, { identity }] of get(hqMatesAtom)?.mates ?? []) {
    const environmentId = identity?.environmentId;
    if (environmentId !== undefined && !listed.has(environmentId))
      listed.set(environmentId, projectId);
  }
  return { described, listed };
}).pipe(
  Atom.withEquality<EnvironmentProjects>(
    (a, b) =>
      sameValue([...a.described], [...b.described]) && sameValue([...a.listed], [...b.listed]),
  ),
  Atom.withLabel("zerops:environment-projects"),
);

/**
 * The project an environment belongs to (C3): its descriptor's word first, then the Mate this tab
 * read serving it, then a listing row that reaches it or HQ's word — each resolved to the
 * inventory's one operable reference. Null while none of them places it in a project the inventory holds.
 */
export function environmentProjectRef(input: {
  readonly environmentId: EnvironmentId;
  readonly mate: { readonly projectId: string; readonly orgId: string | null } | undefined;
  readonly located: EnvironmentProjects;
  readonly inventory: Pick<InventoryProjection, "projectRefs">;
}): ProjectRef | null {
  const described = input.located.described.get(input.environmentId);
  const remembered = input.mate ?? null;
  const listed = input.located.listed.get(input.environmentId);
  return (
    (described === undefined ? null : findInventoryProjectRef(input.inventory, described)) ??
    (remembered === null
      ? null
      : findInventoryProjectRef(
          input.inventory,
          remembered.projectId,
          remembered.orgId ?? undefined,
        )) ??
    (listed === undefined ? null : findInventoryProjectRef(input.inventory, listed))
  );
}

// oxlint-disable-next-line t3code/account-memory-owner -- the atom family's key table: the ref each topology atom was made for, read only by that atom; an evicted key would break a mounted atom
const topologyProjects = new Map<string, ProjectRef>();

const projectTopologies = Atom.family((key: string) =>
  Atom.make((get): ProjectTopologySnapshot => {
    const account = get(accountReadsAtom);
    const project = topologyProjects.get(key)!;
    return account === null
      ? EMPTY_PROJECT_TOPOLOGY_SNAPSHOT
      : get(
          account.data.project(inventoryTopology, {
            orgId: project.organization.organizationId,
            projectId: project.projectId,
            viewer: account.viewer,
          }),
        );
  }).pipe(Atom.withLabel(`zerops:project-topology:${key}`)),
);

/**
 * A project's topology (DESIGN §2.C C11): the project as the account's store lists it, its
 * services as the runtime reads them, and their usage and history as the account's store holds
 * them while the panel demands them, so a pushed facet reaches every reader
 * with nobody copying it. Protected roots read it
 * through `useZeropsTopology`; `useProjectTopology` is where a host demands it.
 */
export function projectTopologyAtom(project: ProjectRef): Atom.Atom<ProjectTopologySnapshot> {
  const key = projectKeyOf(project);
  if (!topologyProjects.has(key)) topologyProjects.set(key, project);
  return projectTopologies(key);
}

export const hqMainChatsAtom = Atom.make((get) => {
  const hq = get(hqMatesAtom);
  return Object.fromEntries(
    [...(hq?.mates ?? [])].map(([id, mate]) => {
      const threadId = mainThreadOf(mate);
      return [
        id,
        {
          read: mate.mainConversation !== undefined,
          none: mate.mainConversation === null,
          chat:
            mate.identity?.environmentId === undefined || threadId === undefined
              ? undefined
              : { environmentId: mate.identity.environmentId, threadId },
        },
      ];
    }),
  );
}).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a));

const projectTopologyViews = Atom.family((key: string) =>
  Atom.make((get) => get(projectTopologies(key)).view).pipe(Atom.withEquality(sameValue)),
);

/** The topology's contents, without subscribing a drawing to source freshness. */
export function projectTopologyViewAtom(project: ProjectRef) {
  projectTopologyAtom(project);
  return projectTopologyViews(projectKeyOf(project));
}
