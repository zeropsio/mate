/**
 * The Mate environments of the verified account stage (DESIGN §4.4, §4.5, §4.8, §5): how the account
 * runtime feeds the Mate adapter it built (`data/adapters/mate.ts`), and what surfaces ask of it.
 *
 * - Every target's presence comes from the account's listing — the projects of the organization
 *   the account observes, as its store lists them, and their services as the account's store reads
 *   them (B4, `mateListingsAtom`) — and from the catalog's registrations at a listed Mate's address
 *   (C1). A remembered Mate is looked for where it was registered until its project's services are
 *   read (A16);
 *   one they were read without is gone only once a direct read lacks it too (§9 C19). The route's
 *   project and the Mate on screen are read ahead of the listing (`holdRoutePreview`): their
 *   project, its services and the service HQ names, so their Mate is found, and what the conversation
 *   draws of its services is known, while the organization's search runs.
 *   A route nothing here names yet finds its Mate first from its ticket's answer (HQ names the
 *   Mate's service and origin). A load's project is read ahead only once that Mate connected,
 *   failed, or named none.
 *   A listing change that changes no row and settles no absence feeds nothing. No React holds a fact here:
 *   the web hands over ports and sends intents — the route, the active organization, a
 *   Connect.
 * - A container's platform statuses are HQ's while they are current, else the listing's
 *   (`targetPlatform`).
 * - The account starts after sign-in verifies its principal, the tab from the account's signals, a container's
 *   re-read from the account's bus.
 * - A Mate is connected while it holds a lease (krok-a-hub §3): the route's and the screen's, an
 *   action's, a Connect's, a page's that draws Mates (the project page). Only those Mates are read; the rest read their containers from the platform's
 *   statuses. The route's target is found through the Mates already read, the catalog's address or
 *   HQ — never by reading other projects. A remembered Mate with no lease is parked: its
 *   registration and cached data stay, its socket closes.
 * - A registration no Mate holds — and that no install is writing — is released.
 *
 * The adapter is constructed by the account runtime alone (§7.2 rule 6); this module only wires
 * it. Plain callbacks and promises, like the adapter: the bus runs with the account's services.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { ConnectionAdmission } from "../../connection/admission.ts";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { MateAdapter, MateAdapterPorts, MateTarget } from "../adapters/mate.ts";
import type { TicketNamedMate } from "../adapters/hqMateTicket.ts";
import type { ProjectProcesses } from "../../zerops/projectProcesses.ts";
import {
  holdProjectHistory,
  holdRoutePreview,
  holdServiceRead,
  hqMateLinkAtom,
  ownListingNeededAtom,
  projectProcessesAtom,
  projectServicesAtom,
  readMateFlagOnceLive,
} from "../reads.ts";

import { normalizeOrigin } from "../../zerops/candidates.ts";
import {
  ZeropsOrganizationId,
  ZeropsProjectId,
  type OrganizationRef,
  type ProjectRef,
} from "../../zerops/data/types.ts";
import type { IdentityExchangeReason } from "../../zerops/diagnostics.ts";
import {
  platformSaysDown,
  type ContainerMachine,
  type HqPresence,
  type MateFlag,
} from "../../zerops/environments/containerMachine.ts";
import type { AccountStore } from "../store.ts";
import { accountReadsAtom } from "../reads.ts";
import { hqToldComputers } from "../projections/mate/mateComputer.ts";
import { organizationProjects } from "../projections/projects.ts";
import type { IntentRequest, IntentStorage } from "../../zerops/environments/exchange.ts";
import {
  indexDescriptors,
  resolveEnvironment,
  type DescriptorIndex,
} from "../../zerops/environments/descriptorIndex.ts";
import {
  listsProjectRows,
  mateListingsAtom,
  routePreviewAtom,
  withRoutePreview,
  type OrganizationListing,
  type RoutePreview,
} from "./listings.ts";
import type {
  DescriptorFacts,
  EnvironmentMachine,
  LinkPhase,
} from "../../zerops/environments/environmentMachine.ts";
import type {
  ConnectOutcome,
  ExchangeClock,
  ExchangeRequest,
  InstallOutcome,
  TargetKey,
} from "../../zerops/environments/exchange.ts";
import {
  containerTargetsOf,
  listTargets,
  rowAsTold,
  targetPlatform,
  targetProject,
  type RememberedTarget,
  type ToldComputer,
} from "../../zerops/environments/targets.ts";
import type { ExchangeAnswer } from "../../zerops/identityExchange.ts";
import type { InvalidationBus } from "../../zerops/knowledge/invalidation.ts";
import type { PlatformSignal } from "../../zerops/knowledge/signals.ts";
import {
  finishedEnableAt,
  heldCandidates,
  presentCandidates,
  type CandidateRow,
} from "../../zerops/projections/candidates.ts";
import { addressWatchedProjects } from "../../zerops/account/addressWatch.ts";

// ── Ports ────────────────────────────────────────────────────────────────────────────────────

/** An exchange at a Mate's door, for the project and organization the listings name. */
export interface DoorRequest extends ExchangeRequest {
  readonly projectId: string;
  /** The organization that lists the project: the throwaway is minted there. */
  readonly organizationId: string;
}

/** An accepted credential: the port that exchanged it installs it in the connection registry. */
export interface DoorCredential {
  /** Registers the environment, or rotates the credential of one already registered. */
  readonly install: () => Promise<InstallOutcome>;
}

/** An environment the connection catalog holds. */
export interface RegisteredEnvironment {
  readonly environmentId: EnvironmentId;
  /** The origin it is served at, normalized; null when the catalog names none. */
  readonly origin: string | null;
}

interface CatalogListener {
  /** Every environment registered now; again on each change. */
  readonly environments: (registered: ReadonlyArray<RegisteredEnvironment>) => void;
  /** Each publication of an environment's link (region L): every one is an observation. */
  readonly link: (environmentId: EnvironmentId, phase: LinkPhase) => void;
}

export interface AccountEnvironmentPorts {
  readonly clock: ExchangeClock;
  readonly door: {
    /** The descriptor, the mint, the door and the token exchange; installs nothing. */
    readonly exchange: (request: DoorRequest) => Promise<ExchangeAnswer<DoorCredential>>;
    readonly readDescriptor: (origin: string, signal: AbortSignal) => Promise<DescriptorFacts>;
    /** The supervisor's `retryNow` for a link in backoff. */
    readonly retryLink: (environmentId: EnvironmentId) => void;
    /** `catalog.remove`: the registration is released; drafts keep their keys (AL-13). */
    readonly remove: (environmentId: EnvironmentId) => void;
    /** `registry.park`: the socket closes; the registration, its session and its data stay. */
    readonly park: (environmentId: EnvironmentId) => void;
    /** `registry.unpark`: the socket opens on the credential the registration holds, no door. */
    readonly unpark: (environmentId: EnvironmentId) => void;
    /**
     * Asks HQ now for the Mate's next connection ticket, which its first attempt presents and
     * whose answer names which Mate serves the project and where it dials; null where it names
     * none. Absent: each attempt asks for its own.
     */
    readonly primeTicket?: (mate: {
      readonly orgId: string;
      readonly projectId: string;
    }) => Promise<TicketNamedMate | null>;
  };
  /**
   * Reads a Mate origin's descriptor and `/healthz` (`mateContainerReads`); rejects when the signal
   * aborts it.
   */
  readonly probe: MateAdapterPorts<DoorCredential>["probe"];
  /** Reads a Mate origin's `/healthz` `initAt` alone, before a restart verb is sent. */
  readonly readInitAt: MateAdapterPorts<DoorCredential>["readInitAt"];
  /** This tab's container intents (C8). */
  readonly intents: IntentStorage;
  /** The connection catalog: which environments are registered, and their links. */
  readonly catalog: { readonly listen: (listener: CatalogListener) => () => void };
  /**
   * The environment the tab's route names as the stage starts — the reload's address — so the
   * route's target is wanted from the first allocation; a surface's `setRoute` follows it.
   * Absent: the route is only what `setRoute` names.
   */
  readonly route?: () => EnvironmentId | null;
  /** The tab's socket admission (`connection/admission.ts`): the route's socket opens first. */
  readonly admission?: Pick<ConnectionAdmission, "prefer" | "down">;
  /**
   * HQ's index of the Mates the reader observes: the project whose Mate serves an environment
   * (krok-a-hub §3). A route or an action no record or descriptor names finds its target through
   * it, with no descriptor sweep. Null where HQ names none, or is not read.
   */
  readonly hqIndex: {
    readonly projectOf: (environmentId: EnvironmentId) => string | null;
    /** Where the project's Mate is served, while HQ says it is online; null otherwise. */
    readonly addressOf: (projectId: string) => TicketNamedMate | null;
    readonly subscribe: (listener: () => void) => () => void;
  };
}

// ── What surfaces read and ask ───────────────────────────────────────────────────────────────

export interface AccountEnvironments {
  /** Projects whose detail is currently held by a route, screen, or action. */
  readonly detailProjects: () => ReadonlySet<string>;
  /**
   * Told after the detail or a Mate moved. Each Mate itself is read from the
   * account's store (`mateLinks`).
   */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * The user's Connect, a user retry: the target is held until it answers, with the installed
   * environment or with the verdict the machine settled on instead.
   */
  readonly connect: (key: TargetKey, reason: IdentityExchangeReason) => Promise<ConnectOutcome>;
  /**
   * An action from outside the Mate's own view — a send, a Stop, a rename — holds the Mate this
   * environment names connected until the answer is called; calling it again does nothing.
   */
  readonly hold: (environmentId: EnvironmentId) => () => void;
  /**
   * Holds a Mate connected while a conversation of it is read before the person opens it: after
   * everything they asked for, and none of its project's details with it.
   */
  readonly holdAhead: (environmentId: EnvironmentId) => () => void;
  /**
   * Our verb was accepted for this target: its container shows it until a read fact settles it.
   * False when no container took it — the store holds no such target, or the platform's facts
   * already overrule it — so nothing will say when it is over.
   */
  readonly intend: (key: TargetKey, intent: IntentRequest) => boolean;
  /**
   * The target's `/healthz` `initAt`, read now: a restart verb reads it just before it is sent and
   * hands it to `intend` as the restart's baseline. Null when it could not say.
   */
  readonly initAt: (key: TargetKey) => Promise<string | null>;
  /** The route's environment, whose target is exchanged first (§4.4); null off a thread route. */
  readonly setRoute: (environmentId: EnvironmentId | null) => void;
  /** The environment the route named last in this account lifetime: a route that leaves keeps it. */
  readonly lastRouteEnvironmentId: () => EnvironmentId | null;
  /** The organization the tab has open: a target nothing names has its inventory read (§6.2). */
  readonly setActiveOrganization: (organizationId: string | null) => void;
  /**
   * Holds the Mate on screen until released. Its lease is capped and held while hidden.
   */
  readonly holdOnScreen: (projectId: string) => () => void;
}

/** What the account runtime drives the stage with, besides its adapter. */
interface EnvironmentStage {
  readonly environments: AccountEnvironments;
  /** The tab (§6.4): retries wait while hidden and fire on a visible wake. */
  readonly hear: (signal: PlatformSignal) => void;
  /** A container's facts may have changed at the source (§6.2): it is read again. */
  readonly request: (key: TargetKey) => void;
  /** The person's role on the project changed (`followAccessChanges`): its refused Mate is asked again. */
  readonly roleChanged: (projectId: string) => void;
  /** The account closed: every machine, timer, probe, exchange and listener ends. */
  readonly dispose: () => void;
}

interface EnvironmentWiring {
  readonly adapterPorts: MateAdapterPorts<DoorCredential>;
  /** Starts feeding the Mate adapter the runtime built from these ports. */
  readonly start: (adapter: MateAdapter) => EnvironmentStage;
}

interface EnvironmentWiringOptions {
  readonly ports: AccountEnvironmentPorts;
  /** The account's store: the Mate adapter writes what it reads of each Mate there. */
  readonly store: AccountStore;
  readonly account: import("../../zerops/data/types.ts").AccountRef;
  readonly atomRegistry: AtomRegistry.AtomRegistry;
  readonly invalidations: InvalidationBus;
  /** Whether the tab is hidden when the stage starts. */
  readonly hidden: boolean;
}

// ── The listings ─────────────────────────────────────────────────────────────────────────────

/** What `listTargets` reads of a listing besides its rows: whether it can settle an absence. */
const settling = (listed: OrganizationListing) => ({
  state: listed.listing.state,
  coverage: listed.listing.state === "known" ? listed.listing.coverage : null,
});

const sameItems = <T>(left: ReadonlyArray<T>, right: ReadonlyArray<T>): boolean =>
  left.length === right.length && left.every((item, index) => item === right[index]);

/** Whether a process the activity feed reads as running runs on the row's container. */
const runningOn = (activity: ProjectProcesses, row: CandidateRow): boolean =>
  activity.running.some(
    (process) => row.service === undefined || process.serviceStackIds.includes(row.service.id),
  );

/**
 * Whether a Mate's link has settled for what waits on its first socket: connected, failed (a
 * refused exchange counts), blocked, or offline — each a state its machine reaches on an event.
 */
const settledLink = (machine: EnvironmentMachine): boolean =>
  machine.link.phase === "connected" ||
  machine.link.phase === "blocked" ||
  machine.link.phase === "offline" ||
  machine.failuresSinceConnect > 0;

const origin = (url: string | undefined | null): string | null =>
  url === undefined || url === null ? null : normalizeOrigin(url);

/** The route's project read ahead of the listing: the hold on its reads, and what they hold. */
interface HeldPreview {
  readonly projectId: string;
  readonly stop: () => void;
  rows: RoutePreview | null;
}

// ── The wiring ───────────────────────────────────────────────────────────────────────────────

export function makeEnvironmentWiring(options: EnvironmentWiringOptions): EnvironmentWiring {
  const { ports, atomRegistry } = options;
  let adapter: MateAdapter | null = null;
  let closed = false;
  /** The account's listing as `mateListingsAtom` last published it. */
  let listed: ReadonlyArray<OrganizationListing> = [];
  /**
   * The route's project read ahead of the listing, while the listing holds none of its rows
   * (`withRoutePreview`): the hold on its reads, and what they hold now.
   */
  let preview: HeldPreview | null = null;
  /** The listing, with the route's project read ahead of it until it holds that project itself. */
  let listings: ReadonlyArray<OrganizationListing> = [];
  let rows: ReadonlyArray<CandidateRow> = [];
  /** HQ's states of the Mates' computers, by project; the listing's stand behind them. */
  let told: Readonly<Record<string, ToldComputer>> = {};
  let registered: ReadonlyArray<RegisteredEnvironment> = [];
  /** The environments the catalog held when it first spoke: registered by an earlier load. */
  let inherited: ReadonlySet<EnvironmentId> | null = null;
  let route: EnvironmentId | null = null;
  /** The last non-null environment `route` took: what `lastRouteEnvironmentId` answers. */
  let lastRoute: EnvironmentId | null = null;
  /** The route's target, as `updateRoute` last found it; its container is read first. */
  let routeKey: TargetKey | null = null;
  /**
   * The environment the load's route names, or a later route whose Mate nothing here names yet,
   * until its Mate's ticket is asked: once its project and organization are known, before the
   * platform's reads that list the Mate answer. A route that moves off it first asks nothing, and
   * an open whose Mate is already named asks at its exchange.
   */
  let unnamedRoute: EnvironmentId | null = null;
  /**
   * Whether that ticket is the load's own, whose project's reads wait for the Mate (`previewWaits`).
   * A later route's do not: the page before it may hold them, and a wait would end them and ask
   * Zerops the same again.
   */
  let readsWait = false;
  /**
   * That route's Mate as its ticket's answer names it (HQ owns which Mate serves a
   * project): `asking` while the answer is out, `named` once it names the Mate's service, `none`
   * when it named none or was refused. While it is asked, and while the Mate it named has not
   * settled (`settledLink`), a load's project is not read ahead (`previewWaits`): its Mate's
   * socket is the load's first read of the Mate, no Zerops read before it.
   */
  let ticketed:
    | { readonly state: "asking" | "none"; readonly projectId: string }
    | {
        readonly state: "named";
        readonly projectId: string;
        readonly orgId: string;
        readonly key: TargetKey;
        readonly origin: string;
      }
    | null = null;
  let activeOrganization: string | null = null;
  let onScreen: { readonly projectId: string } | null = null;
  /** The targets the route and the screen hold. */
  let viewed: ReadonlyArray<TargetKey> = [];
  /** Whether each registered environment was last parked, as the registry was told. */
  const parking = new Map<EnvironmentId, boolean>();
  /** Each action's lease: the target its environment named when last resolved, and its release. */
  interface ActionLease {
    readonly environmentId: EnvironmentId;
    readonly kind: "action" | "ahead";
    key: TargetKey | null;
    letGo: (() => void) | null;
  }
  const actions = new Set<ActionLease>();
  /** Installs in flight, by the Mate origin they exchanged at. */
  const installing = new Map<string, number>();
  /** The origin each target's latest exchange ran at. */
  const exchangedAt = new Map<TargetKey, string>();
  /** What runs in each booting target's project, as the account's store holds it: followed. */
  const activity = new Map<string, { readonly stop: () => void }>();
  /**
   * HQ's presence for each target's Mate, by project, as the account's store holds it: a
   * container coming up is read on its word instead of on a timer.
   */
  const hqPresence = new Map<
    string,
    { stop: () => void; word: HqPresence | null; keys: ReadonlyArray<TargetKey> }
  >();
  const listeners = new Set<() => void>();
  /**
   * The processes each project of the active organization is read for while a container of it is
   * ACTIVE without its address — the listing reads from them whether the platform is turning its
   * address on (`subdomainEnableIn`) — and, once its enable finished, a direct read of its services
   * after that, which says whether the record caught up: what lets each go.
   */
  const addressWatch = new Map<string, () => void>();
  let detailProjects: ReadonlySet<string> = new Set();
  /** Each detailed project's need of its own services listing, and the hold on it once needed. */
  const details = new Map<
    string,
    { needed: boolean; stopFollowing: () => void; letGo: (() => void) | null }
  >();

  const rowOf = (key: TargetKey) => rows.find((row) => row.key === key);
  const organizationRef = (organizationId: string): OrganizationRef => ({
    kind: "organization",
    account: options.account,
    organizationId: ZeropsOrganizationId.make(organizationId),
  });
  /** The organization whose listing holds the project. */
  const listingOf = (projectId: string) =>
    listings.find(({ listing }) =>
      heldCandidates(listing).rows.some((row) => row.project.id === projectId),
    );
  const projectRefOf = (projectId: string): ProjectRef | undefined => {
    const listed = listingOf(projectId);
    const organizationId = listed?.organizationId ?? activeOrganization;
    return organizationId === null || organizationId === undefined
      ? undefined
      : {
          kind: "project",
          organization: organizationRef(organizationId),
          projectId: ZeropsProjectId.make(projectId),
        };
  };
  const notify = () => {
    for (const listener of listeners) listener();
  };

  // ── The adapter's ports ────────────────────────────────────────────────────────────────────

  /** `ZCP_MATE_ENABLED` for a target's service, read by key with the organization's Mate variables. */
  const readTargetMateFlag = async (key: TargetKey): Promise<MateFlag> => {
    const serviceId = key.split(":")[1];
    return serviceId === undefined ? "unknown" : readMateFlagOnceLive(atomRegistry, serviceId);
  };

  /** Whose organization lists the target's project: the listing's, else the one shown. */
  const organizationOf = (key: TargetKey): string | null =>
    listingOf(targetProject(key))?.organizationId ??
    (ticketed?.state === "named" && ticketed.key === key ? ticketed.orgId : activeOrganization);
  /** The Mate the route's ticket named, by its target; null where none is named. */
  const namedTarget = (key: TargetKey | null) =>
    ticketed?.state === "named" && ticketed.key === key ? ticketed : null;

  /**
   * The Mates this account reached before (C1): each the catalog held as the stage started at a
   * listed Mate's address — a device's catalog outlives its app.
   */
  const remembered = (): ReadonlyArray<RememberedTarget> =>
    registered.flatMap((entry): ReadonlyArray<RememberedTarget> => {
      if (entry.origin === null || inherited?.has(entry.environmentId) !== true) return [];
      const row = rows.find((candidate) => origin(candidate.containerOrigin) === entry.origin);
      // Before any row lists it, the Mate the route's ticket named at this address.
      const named =
        row === undefined && ticketed?.state === "named" && ticketed.origin === entry.origin
          ? ticketed
          : null;
      const targetKey = row?.key ?? named?.key;
      if (targetKey === undefined) return [];
      return [
        {
          targetKey,
          environmentId: entry.environmentId,
          origin: entry.origin,
          orgId: named?.orgId ?? null,
        },
      ];
    });

  /** Each Mate's machines as the adapter holds them now. */
  const machinesNow = () => adapter?.environments() ?? new Map<TargetKey, EnvironmentMachine>();

  /**
   * A registration nothing remembers, that no install is writing and that no machine holds, is
   * released — once every listing is whole, so a registration at a Mate not listed yet is not
   * taken for one at no Mate. A held one is the Mate's live link; once its machine lets it go, it
   * is released like any other.
   */
  const release = () => {
    if (adapter === null || closed) return;
    const whole =
      listings.length > 0 &&
      listings.every(({ listing }) => listing.state === "known" && listing.coverage === "complete");
    const held = new Set([
      ...remembered().map((entry) => entry.environmentId),
      ...[...machinesNow().values()].flatMap((machine) =>
        machine.credential.kind === "held" ? [machine.credential.environmentId] : [],
      ),
    ]);
    for (const environment of registered) {
      if (held.has(environment.environmentId)) continue;
      if (!whole) continue;
      if (environment.origin !== null && installing.has(environment.origin)) continue;
      ports.door.remove(environment.environmentId);
    }
  };

  /**
   * A registration whose Mate holds no lease is parked (krok-a-hub §3): its socket closes, and its
   * registration, kept session and cached data stay. A leased one is unparked: it connects on the
   * credential it holds, with no door. One no machine holds is left to `release`.
   */
  const updateParking = () => {
    if (adapter === null || closed) return;
    const known = new Set<EnvironmentId>();
    const leased = new Set<EnvironmentId>();
    for (const machine of machinesNow().values()) {
      const held = machine.credential.kind === "held" ? [machine.credential.environmentId] : [];
      for (const environmentId of [...held, ...(machine.record === null ? [] : [machine.record])]) {
        known.add(environmentId);
        if (machine.guards.want) leased.add(environmentId);
      }
    }
    const present = new Set(registered.map((environment) => environment.environmentId));
    for (const environmentId of parking.keys()) {
      if (!present.has(environmentId)) parking.delete(environmentId);
    }
    for (const environmentId of present) {
      if (!known.has(environmentId)) continue;
      const park = !leased.has(environmentId);
      if (parking.get(environmentId) === park) continue;
      parking.set(environmentId, park);
      if (park) ports.door.park(environmentId);
      else ports.door.unpark(environmentId);
    }
  };

  /** The listed Mate of the project HQ's index names for an environment, once its services are read. */
  const hintedTarget = (environmentId: EnvironmentId): TargetKey | null => {
    const projectId = ports.hqIndex.projectOf(environmentId);
    if (projectId === null) return null;
    return (
      rows.find((row) => row.project.id === projectId && row.service !== undefined)?.key ?? null
    );
  };

  /**
   * The Mate the route's ticket named, for the environment HQ's index names its project for or the
   * catalog holds at its address.
   */
  const ticketedTarget = (environmentId: EnvironmentId): TargetKey | null => {
    if (ticketed?.state !== "named") return null;
    const at = registered.find((entry) => entry.environmentId === environmentId)?.origin ?? null;
    return at === ticketed.origin || ports.hqIndex.projectOf(environmentId) === ticketed.projectId
      ? ticketed.key
      : null;
  };

  /** The listed Mate served at the address the catalog registered an environment at. */
  const servedTarget = (environmentId: EnvironmentId): TargetKey | null => {
    const at = registered.find((entry) => entry.environmentId === environmentId)?.origin ?? null;
    if (at === null) return null;
    return rows.find((row) => origin(row.containerOrigin) === at)?.key ?? null;
  };

  /**
   * The target an environment names: the one its kept session names, else the one the descriptor
   * index finds, else the listed Mate at the address the catalog holds it at, else the one the
   * route's ticket named, else the one HQ's index names.
   */
  const targetOf = (environmentId: EnvironmentId): TargetKey | null =>
    remembered().find((entry) => entry.environmentId === environmentId)?.targetKey ??
    resolveEnvironment(machinesNow(), indexOf(), environmentId)?.key ??
    servedTarget(environmentId) ??
    ticketedTarget(environmentId) ??
    hintedTarget(environmentId);

  /** The project an environment's Mate serves, before its target is listed: HQ's word at least. */
  const projectOfEnvironment = (environmentId: EnvironmentId): string | null => {
    const key = targetOf(environmentId);
    return key === null ? ports.hqIndex.projectOf(environmentId) : targetProject(key);
  };

  /** Each action holds the target its environment names now; one nothing names yet waits. */
  const updateActions = () => {
    if (adapter === null || closed) return;
    for (const action of actions) {
      const key = targetOf(action.environmentId);
      if (key === action.key) continue;
      action.letGo?.();
      action.key = key;
      action.letGo = key === null ? null : adapter.hold(key, action.kind);
    }
  };

  const install: MateAdapterPorts<DoorCredential>["install"] = async ({ key, credential }) => {
    const at = exchangedAt.get(key) ?? null;
    if (at !== null) installing.set(at, (installing.get(at) ?? 0) + 1);
    try {
      return await credential.install();
    } finally {
      if (at !== null) {
        const remaining = (installing.get(at) ?? 1) - 1;
        if (remaining === 0) installing.delete(at);
        else installing.set(at, remaining);
      }
      if (!closed) {
        release();
        updateParking();
      }
    }
  };

  const adapterPorts: MateAdapterPorts<DoorCredential> = {
    store: options.store,
    clock: ports.clock,
    exchange: (request) => {
      const organizationId = organizationOf(request.key);
      // A target read at the address its kept session opened at is exchanged in the project its
      // key names.
      const rememberedHere =
        adapter?.machines(request.key)?.environment.presence.kind === "remembered";
      // The listing no longer names this target, nor the route's ticket: its presence is read again.
      if (
        (!rememberedHere &&
          rowOf(request.key) === undefined &&
          namedTarget(request.key) === null) ||
        organizationId === null
      ) {
        return Promise.resolve({
          ok: false,
          failure: { class: "refusal", reason: { kind: "project-mismatch" } },
          descriptor: null,
        });
      }
      const at = origin(request.origin);
      if (at !== null) exchangedAt.set(request.key, at);
      return ports.door.exchange({
        ...request,
        projectId: targetProject(request.key),
        organizationId,
      });
    },
    install,
    readDescriptor: ports.door.readDescriptor,
    retryLink: ports.door.retryLink,
    // A Mate gone from where the platform lists it — or removed by its person — leaves the
    // catalog: no later load reads it again.
    retire: (_key, environmentId) => {
      if (environmentId !== null) ports.door.remove(environmentId);
    },
    probe: ports.probe,
    readInitAt: ports.readInitAt,
    readMateFlag: readTargetMateFlag,
    intents: ports.intents,
  };

  // ── Feeding the adapter ────────────────────────────────────────────────────────────────────

  /** Every target, its presence and its container. */
  const updateTargets = () => {
    if (adapter === null || closed) return;
    const current = adapter;
    const kept = remembered();
    const named =
      ticketed?.state === "named" ? [{ targetKey: ticketed.key, origin: ticketed.origin }] : [];
    const asTold = (row: CandidateRow) => rowAsTold(row, told[row.project.id]);
    const listed = listTargets({
      listings: listings.map((each) => ({
        ...each,
        listing: presentCandidates(each.listing, asTold),
      })),
      remembered: kept,
      named,
      lastPresence: (key) => current.machines(key)?.environment.presence ?? null,
    });
    const containers = new Map(
      containerTargetsOf(rows.map(asTold), listed.targets).map(
        (target) => [target.key, target] as const,
      ),
    );
    current.setTargets(
      listed.targets.map((target): MateTarget => {
        const container = containers.get(target.key);
        const presence = target.presence;
        const orgId =
          listingOf(targetProject(target.key))?.organizationId ??
          kept.find((entry) => entry.targetKey === target.key)?.orgId ??
          namedTarget(target.key)?.orgId ??
          null;
        return {
          key: target.key,
          orgId,
          presence,
          origin:
            container?.origin ??
            (presence?.kind === "remembered" || presence?.kind === "present"
              ? presence.origin
              : null),
          platform: targetPlatform(
            target.key,
            told[targetProject(target.key)],
            container?.platform ?? null,
          ),
          record: target.record,
        };
      }),
    );
    followHqPresence(listed.targets.map((target) => target.key));
  };

  /** Follows HQ's presence for every target's project and tells the adapter each target's. */
  const followHqPresence = (keys: ReadonlyArray<TargetKey>) => {
    if (adapter === null || closed) return;
    const current = adapter;
    const byProject = new Map<string, Array<TargetKey>>();
    for (const key of keys) {
      const projectKeys = byProject.get(targetProject(key));
      if (projectKeys === undefined) byProject.set(targetProject(key), [key]);
      else projectKeys.push(key);
    }
    for (const [projectId, followed] of hqPresence) {
      if (byProject.has(projectId)) continue;
      hqPresence.delete(projectId);
      followed.stop();
    }
    for (const [projectId, projectKeys] of byProject) {
      const followed = hqPresence.get(projectId);
      if (followed !== undefined) {
        followed.keys = projectKeys;
        for (const key of projectKeys) current.presence(key, followed.word);
        continue;
      }
      const entry = {
        stop: (): void => undefined,
        word: null as HqPresence | null,
        keys: projectKeys as ReadonlyArray<TargetKey>,
      };
      hqPresence.set(projectId, entry);
      entry.stop = atomRegistry.subscribe(
        hqMateLinkAtom(projectId),
        (word) => {
          if (adapter === null || closed) return;
          entry.word = word;
          for (const key of entry.keys) adapter.presence(key, entry.word);
        },
        { immediate: true },
      );
    }
  };

  /** The route's and the screen's leases: a target that leaves both is parked at once. */
  const holdViewed = (onRoute: ReadonlyArray<TargetKey>, shown: ReadonlyArray<TargetKey>) => {
    viewed = [...onRoute, ...shown];
    adapter!.setDemand("route", onRoute);
    adapter!.setDemand("screen", shown);
    updateAddressWatch();
  };

  /**
   * The route's project is read ahead where the listing holds none of its rows, then for as long as
   * it is the route's: its own listing takes the answer over (`projectServicesAtom`). Whether what
   * the preview holds changed.
   */
  const updatePreview = (projectId: string | null): boolean => {
    const wanted =
      projectId !== null &&
      (preview?.projectId === projectId ||
        (!listsProjectRows(listed, projectId) && !previewWaits(projectId)))
        ? projectId
        : null;
    if ((preview?.projectId ?? null) === wanted) return false;
    const before = preview?.rows ?? null;
    preview?.stop();
    preview = null;
    if (wanted !== null) {
      const releaseReads = holdRoutePreview(atomRegistry, wanted);
      const held: HeldPreview = {
        projectId: wanted,
        rows: atomRegistry.get(routePreviewAtom(wanted)),
        stop: () => {
          stopFollowing();
          releaseReads();
        },
      };
      const stopFollowing = atomRegistry.subscribe(routePreviewAtom(wanted), (next) => {
        if (preview !== held || closed) return;
        held.rows = next;
        listingsChanged();
      });
      preview = held;
    }
    return before !== (preview?.rows ?? null);
  };

  /** The ticket of `unnamedRoute`'s Mate, asked once its project and organization are known. */
  const askRouteTicket = (projectId: string | null) => {
    if (unnamedRoute === null) return;
    if (route !== unnamedRoute) {
      unnamedRoute = null;
      return;
    }
    const organizationId =
      projectId === null ? null : (listingOf(projectId)?.organizationId ?? activeOrganization);
    if (projectId === null || organizationId === null) return;
    unnamedRoute = null;
    const asked = ports.door.primeTicket?.({ orgId: organizationId, projectId });
    if (asked === undefined) return;
    const namedBy = (mate: TicketNamedMate | null): typeof ticketed => {
      const at = mate === null ? null : origin(mate.origin);
      return mate === null || at === null
        ? null
        : {
            state: "named",
            projectId,
            orgId: organizationId,
            key: `${projectId}:${mate.serviceId}`,
            origin: at,
          };
    };
    // HQ's menu names the Mate before the ticket's answer does: its socket is dialled beside it.
    ticketed = namedBy(ports.hqIndex.addressOf(projectId)) ?? { state: "asking", projectId };
    if (ticketed.state === "named") updateTargets();
    void asked.then((named) => {
      if (closed || ticketed?.projectId !== projectId) return;
      ticketed = namedBy(named) ?? { state: "none", projectId };
      updateTargets();
      updateRoute();
      updateActions();
    });
  };

  /**
   * Whether the load's project waits before it is read ahead: before its ticket is asked
   * (the route's organization is not known yet), while it is asked, and while the Mate it named
   * for the route has neither connected nor settled otherwise (`settledLink`). Each ends on an
   * event: the organization, the answer (bounded by HQ's call deadline), the Mate's link.
   */
  const previewWaits = (projectId: string): boolean => {
    if (ports.door.primeTicket === undefined || !readsWait) return false;
    if (unnamedRoute !== null && route === unnamedRoute)
      return projectOfEnvironment(unnamedRoute) === projectId;
    if (ticketed === null || ticketed.projectId !== projectId) return false;
    if (ticketed.state !== "named") return ticketed.state === "asking";
    // The route dials another Mate (a kept session names another service): none to wait for.
    if (route === null || targetOf(route) !== ticketed.key) return false;
    const machine = adapter?.machines(ticketed.key)?.environment;
    // A target just fed has no machine until the adapter's next batch: it is still to dial.
    return machine === undefined || !settledLink(machine);
  };

  /**
   * Each detailed project's own services listing, held once HQ's word does not do
   * (`ownListingNeeded`) or its Mate's link failed: only Zerops' row says an address switched off.
   */
  const holdDetails = () => {
    for (const [projectId, detail] of details)
      if (!detailProjects.has(projectId)) {
        details.delete(projectId);
        detail.stopFollowing();
        detail.letGo?.();
      }
    for (const projectId of detailProjects) {
      const detail = details.get(projectId) ?? {
        needed: false,
        stopFollowing: () => undefined,
        letGo: null,
      };
      if (!details.has(projectId)) {
        details.set(projectId, detail);
        detail.stopFollowing = atomRegistry.subscribe(
          ownListingNeededAtom(projectId),
          (needed) => {
            detail.needed = needed;
            if (needed) holdDetails();
          },
          { immediate: true },
        );
      }
      if (detail.letGo === null && (detail.needed || linkFailed(projectId)))
        detail.letGo = atomRegistry.subscribe(projectServicesAtom(projectId), () => undefined, {
          immediate: true,
        });
    }
  };

  /** Whether a Mate of the project, listed or named by the route's ticket, cannot be reached. */
  const linkFailed = (projectId: string): boolean => {
    const named = ticketed?.state === "named" ? [ticketed.key] : [];
    return [...rows.map((row) => row.key), ...named].some((key) => {
      if (targetProject(key) !== projectId) return false;
      const machine = adapter?.machines(key)?.environment;
      return (
        machine !== undefined &&
        (machine.link.phase === "blocked" || machine.failuresSinceConnect > 0)
      );
    });
  };

  /** Hold detail only for the route, the project on screen, or an explicit action. */
  const updateRoute = () => {
    if (adapter === null || closed) return;
    const routedProject = route === null ? null : projectOfEnvironment(route);
    askRouteTicket(routedProject);
    const shownProject = onScreen?.projectId ?? null;
    // What the route's project read ahead holds is part of the listing: it is fed again, once.
    if (updatePreview(routedProject ?? shownProject)) return listingsChanged();
    const actionProjects = [...actions].flatMap(({ environmentId, kind }) =>
      kind === "action" ? [projectOfEnvironment(environmentId)] : [],
    );
    // The route's project waits for the Mate its ticket named, as its read ahead does, also
    // while the screen shows it; an explicit action reads it.
    const waits =
      routedProject !== null &&
      previewWaits(routedProject) &&
      !actionProjects.includes(routedProject);
    const wanted = new Set(
      [shownProject, routedProject, ...actionProjects].filter(
        (id): id is string =>
          id !== null &&
          !(waits && id === routedProject) &&
          projectRefOf(id)?.organization.organizationId === activeOrganization,
      ),
    );
    const detailMoved =
      wanted.size !== detailProjects.size || [...wanted].some((id) => !detailProjects.has(id));
    if (detailMoved) {
      detailProjects = wanted;
      updateAddressWatch();
    }
    holdDetails();
    const shown = rows.flatMap((row) => (row.project.id === shownProject ? [row.key] : []));
    if (route === null) {
      routeKey = null;
      holdViewed([], shown);
      if (detailMoved) notify();
      return;
    }
    const key = targetOf(route);
    routeKey = key;
    holdViewed(key === null ? [] : [key], shown);
    if (detailMoved) notify();
  };

  /**
   * The platform's processes for every booting or restarting target's project: a boot's cap runs
   * from the moment the last process ends (§4.5), so a long restart or start is never overdue while
   * it runs, and a restart's process ending is the platform's word that the restart is over.
   */
  const updateProcesses = () => {
    if (adapter === null || closed) return;
    const booting = new Map<string, ProjectRef>();
    for (const [key, machine] of adapter.containers()) {
      if (machine.state.level !== "booting" && machine.state.level !== "restarting") continue;
      const projectId = targetProject(key);
      if (!detailProjects.has(projectId)) continue;
      const ref = projectRefOf(projectId);
      if (ref !== undefined) booting.set(projectId, ref);
    }
    for (const [projectId, followed] of activity) {
      if (booting.has(projectId)) continue;
      activity.delete(projectId);
      followed.stop();
    }
    for (const projectId of booting.keys()) {
      if (activity.has(projectId)) continue;
      const report = (read: ProjectProcesses) => {
        if (adapter === null || closed) return;
        for (const row of rows) {
          if (row.project.id === projectId) adapter.process(row.key, runningOn(read, row));
        }
      };
      const unsubscribe = atomRegistry.subscribe(projectProcessesAtom(projectId), report, {
        immediate: true,
      });
      activity.set(projectId, { stop: unsubscribe });
    }
  };

  /**
   * Reads the processes — running, and the newest history — of every project of the active
   * organization with a container ACTIVE without its address that a surface shows (the route's,
   * the viewed, the detailed) or that is on its way to its address, shown or not
   * (`addressWatchedProjects`), for as long as it lacks one: its address landing, the project
   * leaving view or the organization leaving view lets the read go. Navigation alone reads no
   * history. Each time an enable of such a container is read as finished, its service's own row is
   * read once after it: no push is promised to bring the record that caught up (8c076ec029).
   */
  const updateAddressWatch = () => {
    if (closed) return;
    const shown = new Set([
      ...[...viewed, ...(routeKey === null ? [] : [routeKey])].map(targetProject),
      ...detailProjects,
    ]);
    const lacking = addressWatchedProjects({
      rows,
      shown,
      inOrganization: (projectId) =>
        projectRefOf(projectId)?.organization.organizationId === activeOrganization,
    });
    for (const [projectId, stop] of addressWatch) {
      if (lacking.has(projectId)) continue;
      addressWatch.delete(projectId);
      stop();
    }
    for (const projectId of lacking) {
      if (addressWatch.has(projectId)) continue;
      const releaseHistory = holdProjectHistory(atomRegistry, projectId);
      // One read of its service's own row after each enable read as finished.
      let readAfter: string | null = null;
      let releaseRead: (() => void) | null = null;
      const recheck = (read: ProjectProcesses) => {
        if (closed) return;
        for (const row of rows) {
          if (row.project.id !== projectId || row.service === undefined) continue;
          if (row.containerOrigin !== undefined) continue;
          const at = finishedEnableAt(read, row.service.id);
          if (at === null || (readAfter !== null && at <= readAfter)) continue;
          readAfter = at;
          releaseRead?.();
          releaseRead = holdServiceRead(atomRegistry, row.service.id);
        }
      };
      const unsubscribe = atomRegistry.subscribe(projectProcessesAtom(projectId), recheck, {
        immediate: true,
      });
      addressWatch.set(projectId, () => {
        unsubscribe();
        releaseHistory();
        releaseRead?.();
      });
    }
  };

  // ── The index ──────────────────────────────────────────────────────────────────────────────

  let indexed: {
    readonly machines: ReadonlyMap<TargetKey, EnvironmentMachine>;
    readonly containers: ReadonlyMap<TargetKey, ContainerMachine>;
    readonly index: DescriptorIndex;
  } | null = null;
  const indexOf = (): DescriptorIndex => {
    const machines = adapter!.environments();
    const containers = adapter!.containers();
    if (indexed?.machines !== machines || indexed.containers !== containers) {
      indexed = {
        machines,
        containers,
        index: indexDescriptors(machines, containers),
      };
    }
    return indexed.index;
  };

  // ── The stage ──────────────────────────────────────────────────────────────────────────────

  /** What the socket admission was last told the route is. */
  let preferred: EnvironmentId | null = null;
  const preferRoute = () => {
    const next = closed ? null : route;
    if (next === preferred) return;
    preferred = next;
    ports.admission?.prefer(next);
  };

  /** The environments the socket admission holds as down, each with what lets it go. */
  const downs = new Map<EnvironmentId, () => void>();
  /**
   * A Mate the platform says is down attempts no socket (`ConnectionAdmission.down`): its server
   * is not there to answer, and the status push that says ACTIVE again, or HQ's word that the Mate
   * is back, lets it go.
   */
  const updateDowns = () => {
    const admission = ports.admission;
    if (admission === undefined) return;
    const next = new Set<EnvironmentId>();
    if (!closed && adapter !== null) {
      for (const [key, container] of adapter.containers()) {
        if (!platformSaysDown(container)) continue;
        const environment = adapter.environments().get(key);
        const environmentId =
          environment?.credential.kind === "held"
            ? environment.credential.environmentId
            : (environment?.record ?? null);
        if (environmentId !== null) next.add(environmentId);
      }
    }
    for (const [environmentId, up] of downs) {
      if (next.has(environmentId)) continue;
      downs.delete(environmentId);
      up();
    }
    for (const environmentId of next) {
      if (!downs.has(environmentId)) downs.set(environmentId, admission.down(environmentId));
    }
  };

  /** The listing, or the route's project read ahead of it, moved: every target is fed again. */
  function listingsChanged() {
    if (closed) return;
    const before = listings;
    const next = withRoutePreview(listed, preview?.rows ?? null);
    listings = next;
    const listedRows = next.flatMap(({ listing }) => heldCandidates(listing).rows);
    const moved = !sameItems(rows, listedRows);
    if (moved) rows = listedRows;
    updateAddressWatch();
    updateRoute();
    updateActions();
    if (moved || JSON.stringify(before.map(settling)) !== JSON.stringify(next.map(settling)))
      updateTargets();
  }

  const start = (built: MateAdapter): EnvironmentStage => {
    adapter = built;
    route = ports.route?.() ?? route;
    unnamedRoute = route;
    readsWait = true;
    if (route !== null && route !== lastRoute) {
      lastRoute = route;
      notify();
    }
    preferRoute();
    const stops: Array<() => void> = [];
    built.setVisible(!options.hidden);
    const platformState = Atom.make((get) => {
      const account = get(accountReadsAtom);
      if (account?.orgId == null) return "unknown" as const;
      const source = get(options.store.data.project(organizationProjects, account.orgId));
      return source.live
        ? ("live" as const)
        : source.reconnecting || source.unavailableReason !== undefined
          ? ("unavailable" as const)
          : ("unknown" as const);
    });
    stops.push(
      atomRegistry.subscribe(
        platformState,
        (zeropsState) => {
          if (!closed) built.setAccount({ verified: true, zeropsState });
        },
        { immediate: true },
      ),
    );
    const toldComputers = Atom.make((get) => {
      const orgId = get(accountReadsAtom)?.orgId;
      return orgId == null ? null : get(options.store.data.project(hqToldComputers, orgId));
    });
    stops.push(
      atomRegistry.subscribe(
        toldComputers,
        (next) => {
          told = next ?? {};
          updateTargets();
        },
        { immediate: true },
      ),
    );
    stops.push(
      built.subscribe(() => {
        updateRoute();
        updateActions();
        updateProcesses();
        updateDowns();
        // A credential its machine let go — an install that failed, a retirement — is released.
        release();
        updateParking();
        notify();
      }),
      ports.hqIndex.subscribe(() => {
        updateRoute();
        updateActions();
      }),
      ports.catalog.listen({
        environments: (next) => {
          registered = next;
          inherited ??= new Set(next.map(({ environmentId }) => environmentId));
          // An environment the catalog holds names its Mate by its address.
          updateRoute();
          updateActions();
          release();
          updateParking();
        },
        link: (environmentId, phase) => built.link(environmentId, phase),
      }),
      atomRegistry.subscribe(
        mateListingsAtom,
        (next) => {
          listed = next;
          listingsChanged();
        },
        { immediate: true },
      ),
    );
    updateTargets();
    release();
    updateParking();

    const environments: AccountEnvironments = {
      detailProjects: () => detailProjects,
      subscribe: (listener) => {
        if (closed) return () => undefined;
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      // The person's Connect holds the Mate until it answers.
      connect: (key, reason) => {
        const letGo = built.hold(key, "user");
        return built.connect(key, reason).then((outcome) => {
          letGo();
          return outcome;
        });
      },
      hold: (environmentId) => {
        if (closed) return () => undefined;
        const action: ActionLease = { environmentId, kind: "action", key: null, letGo: null };
        actions.add(action);
        updateActions();
        updateRoute();
        return () => {
          if (actions.delete(action)) action.letGo?.();
          updateRoute();
        };
      },
      holdAhead: (environmentId) => {
        if (closed) return () => undefined;
        const ahead: ActionLease = { environmentId, kind: "ahead", key: null, letGo: null };
        actions.add(ahead);
        updateActions();
        return () => {
          if (actions.delete(ahead)) ahead.letGo?.();
        };
      },
      intend: (key, intent) => !closed && built.intend(key, intent),
      initAt: (key) => (closed ? Promise.resolve(null) : built.initAt(key)),
      setRoute: (environmentId) => {
        // Pressed before Zerops listed its Mate: HQ names it, as it does the load's, once a Mate.
        if (
          environmentId !== null &&
          environmentId !== route &&
          targetOf(environmentId) === null &&
          (ticketed === null || ticketed.projectId !== projectOfEnvironment(environmentId))
        ) {
          unnamedRoute = environmentId;
          readsWait = false;
        }
        route = environmentId;
        preferRoute();
        updateRoute();
        if (environmentId !== null && environmentId !== lastRoute) {
          lastRoute = environmentId;
          notify();
        }
      },
      lastRouteEnvironmentId: () => lastRoute,
      setActiveOrganization: (organizationId) => {
        activeOrganization = organizationId;
        updateRoute();
        updateAddressWatch();
      },
      holdOnScreen: (projectId) => {
        const lease = { projectId };
        onScreen = lease;
        updateRoute();
        return () => {
          if (onScreen !== lease) return;
          onScreen = null;
          updateRoute();
        };
      },
    };

    return {
      environments,
      hear: (signal) => {
        if (closed) return;
        switch (signal.type) {
          case "visibility":
            built.setVisible(!signal.hidden);
            return;
          case "network":
            built.network(signal.online);
            return;
          case "wake":
            built.wake(signal.visible);
            return;
          case "restored":
            // The account hears a restore through the visible wake that comes with it.
            return;
          case "looked":
            return;
        }
      },
      request: (key) => {
        if (!closed) built.request(key);
      },
      roleChanged: (projectId) => {
        if (!closed) built.roleChanged(projectId);
      },
      dispose: () => {
        if (closed) return;
        closed = true;
        listeners.clear();
        for (const stop of stops) stop();
        for (const followed of activity.values()) followed.stop();
        activity.clear();
        for (const followed of hqPresence.values()) followed.stop();
        hqPresence.clear();
        actions.clear();
        for (const stop of addressWatch.values()) stop();
        addressWatch.clear();
        preview?.stop();
        preview = null;
        detailProjects = new Set();
        holdDetails();
        built.dispose();
        preferRoute();
        updateDowns();
      },
    };
  };

  return { adapterPorts, start };
}
