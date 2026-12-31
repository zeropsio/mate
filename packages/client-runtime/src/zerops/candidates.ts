/**
 * The model behind the Zerops project picker: every zcp container the signed-in
 * account can reach in the active organization, sorted into `connected` (a registered
 * environment with a live session), `ready` (reachable, one click away) and
 * `unavailable` (with a reason the user can act on).
 *
 * This file is pure — it takes already-fetched projects and services and does
 * all the branching. The fetching shell lives in `useZeropsCandidates.ts`, so
 * the decisions are testable without a network.
 */

export { isZcpService } from "./containerAddress.ts";
import {
  platformWord,
  serviceStands,
  serviceStatusIn,
  type BareServiceWord,
  type ProcessStatus,
  type ProjectStatus,
  type ServiceStatus,
} from "./platformStatus.ts";
import type { ZeropsProject } from "./api/project.ts";
import type { ZeropsService } from "./api/service.ts";
import type { ToldContainer } from "./projectServices.ts";
import {
  buildZeropsContainerUrl,
  isZcpService,
  zeropsSubdomainDomainFromPublicZone,
} from "./containerAddress.ts";
import { projectCreationOutcome, type ZeropsProjectCreation } from "./projectCreation.ts";
import type { EnvironmentId } from "@t3tools/contracts";
import { normalizeBasePath } from "@t3tools/shared/basePath";

export type ZeropsCandidateGroup = "connected" | "ready" | "provisioning" | "unavailable";

/**
 * Whether a candidate's container runs, as a face wears it: connected, or ready — ACTIVE with its
 * address — while this browser's socket to it is not open yet. That wait is the browser's, not the
 * Mate's sleep, so a reload never shows every face asleep before it wakes them.
 */
export function candidateContainerRuns(candidate: Pick<ZeropsCandidate, "group">): boolean {
  return candidate.group === "connected" || candidate.group === "ready";
}

export interface ZeropsCandidateService {
  readonly id: string;
  /** Omitted while no Zerops row of it is read. */
  readonly name?: string;
  readonly status: ServiceStatus;
  /** HQ says the Mate ran in it before (`startsAgain`). */
  readonly startedBefore?: true;
  /** Omitted means unread; null is the platform's affirmative absence of a deployment. */
  readonly activeAppVersion?: ZeropsService["activeAppVersion"];
  /** When the platform made it: a young one may still be in its press's hands. */
  readonly created?: string;
}

export interface ZeropsCandidate {
  /** Stable list key: a project can hold several containers. */
  readonly key: string;
  readonly project: ZeropsProject;
  readonly group: ZeropsCandidateGroup;
  readonly reason?: string;
  /**
   * The project is fine; it simply has no zcp container. Structural rather
   * than a reason string, because it is the one unavailable case with an
   * action — Set up Mate — and a caller must not parse prose to find it.
   */
  readonly missingContainer?: true;
  /**
   * The platform failed to make this project: its `project.create` process
   * is FAILED or CANCELED and the project sits in NEW for good
   * (`projectCreation.ts`). Structural for the same reason as
   * `missingContainer` — this is the unavailable case whose verb is Remove,
   * and whose line carries the platform's own words when it gave any.
   */
  readonly creationFailed?: { readonly message: string | undefined };
  /**
   * Its project is gone on Zerops — its person's own read proved it deleted (`projectGone`) — while
   * HQ still holds its Mate: nothing runs it and nothing opens it, and HQ has no verb yet to be
   * told so. Structural, as `creationFailed`: the row says so, never a guess from a reason string.
   */
  readonly projectGone?: true;
  readonly service?: ZeropsCandidateService;
  /** Absent for a `ready` row whose address HQ names not to the reader. */
  readonly containerOrigin?: string;
  /**
   * Where a container that isn't up answers once it is: its record keeps its address while it is
   * stopped or starting. Not `containerOrigin`, since nothing answers there yet.
   */
  readonly originOnceUp?: string;
  readonly environmentId?: EnvironmentId;
  /**
   * A container ACTIVE before its address landed, while the platform turns its address on
   * (`subdomainEnableOf`): on its way to it, for as long as that process says so — no clock ends it.
   */
  readonly addressAwaited?: true;
  /**
   * A young container whose reader watched it come up, and saw its address land: its Mate on its
   * way to answering, from then until {@link ARRIVAL_MS} on, wall ms. A face's pose: whether it
   * answers is its link's to say. Its reader derives it again at its end.
   */
  readonly arriving?: { readonly since: number; readonly until: number };
}

/**
 * A zcp container is identified by its service *type*, never its hostname:
 * `zcp` is only the default name, and matching on it reports "no container"
 * for a project that demonstrably has one.
 */

/**
 * The container's single public port. Zerops Mate rides on it under `/mate/`,
 * beside code-server — it does not declare a port of its own.
 */
const ZCP_HTTP_PORT = 8080;

/**
 * Zerops Mate is proxied under this prefix on the container's single port,
 * beside code-server — it does not have an origin or a port of its own.
 */
const ZEROPS_MATE_BASE_PATH = "/mate";

/** The mate server's base URL for a container origin, prefix included. */
export function zeropsMateBaseUrl(
  containerOrigin: string,
  servedApp?: {
    readonly origin: string;
    readonly basePath: string;
  },
): string {
  const normalizedContainerOrigin = containerOrigin.replace(/\/+$/, "");
  const candidateOrigin = normalizeOrigin(normalizedContainerOrigin);
  const servedAppOrigin = servedApp === undefined ? null : normalizeOrigin(servedApp.origin);
  const basePath =
    servedApp !== undefined && candidateOrigin !== null && candidateOrigin === servedAppOrigin
      ? normalizeBasePath(servedApp.basePath)
      : ZEROPS_MATE_BASE_PATH;
  return `${normalizedContainerOrigin}${basePath}`;
}

/** `https://…` → its origin, lowercased, for comparing against a registered environment's URL. */
export function normalizeOrigin(url: string): string | null {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return null;
  }
}

type OriginOutcome =
  | { readonly ok: true; readonly origin: string }
  | { readonly ok: false; readonly reason: string };

/** Whether a project's service is a Mate container: HQ tells of no other. */
export const isMateContainer = (service: ZeropsService | ToldContainer): boolean =>
  "told" in service || isZcpService(service);

function containerOrigin(project: ZeropsProject, service: ZeropsService): OriginOutcome {
  if (service.subdomainAccess === false) {
    return { ok: false, reason: "public access is off for this container" };
  }
  if (!service.ports?.some((port) => port.port === ZCP_HTTP_PORT)) {
    return { ok: false, reason: `this container does not expose port ${ZCP_HTTP_PORT}` };
  }
  const domain = project.publicZone
    ? zeropsSubdomainDomainFromPublicZone(project.publicZone)
    : null;
  if (!domain || !project.zeropsSubdomainHost) {
    return { ok: false, reason: "this project has no public subdomain" };
  }
  return {
    ok: true,
    origin: buildZeropsContainerUrl(
      service.name,
      project.zeropsSubdomainHost,
      ZCP_HTTP_PORT,
      domain,
    ),
  };
}

const toldOrigin = ({ told }: ToldContainer): OriginOutcome =>
  told.origin === undefined
    ? { ok: false, reason: "HQ names no address for this container" }
    : { ok: true, origin: told.origin };

function unavailable(project: ZeropsProject, reason: string, key = project.id): ZeropsCandidate {
  return { key, project, group: "unavailable", reason };
}

/** The project words that mean "still on its way up", not "wrong" or "gone". */
const PROJECT_PROVISIONING_STATUSES: ReadonlySet<ProjectStatus> = new Set(["NEW", "CREATING"]);

/** A project Zerops is still making: its services are read as an active one's are. */
export const projectBeingMade = (status: ProjectStatus): boolean =>
  PROJECT_PROVISIONING_STATUSES.has(status);

const PROJECT_STOP_STATUSES: ReadonlySet<ProjectStatus> = new Set([
  "STOPPING",
  "STOPPED",
  "STARTING",
]);

/**
 * A project Zerops is stopping, holds stopped or is starting again: its services are read as an
 * active one's are, so each Mate container in it stays the row it was while running — the same
 * key, the same Mate — and only its status says it is not running.
 */
export const projectStopsOrStarts = (status: ProjectStatus): boolean =>
  PROJECT_STOP_STATUSES.has(status);

/** A project whose services are read, and whose Mate containers are its rows. */
export const projectReadsServices = (status: ProjectStatus): boolean =>
  status === "ACTIVE" || projectBeingMade(status) || projectStopsOrStarts(status);

/**
 * Whether a row's project holds no Mate container, by the listing's read of its services
 * (`missingContainer`), never services still unread. Its card, its page, its menu row and the Add
 * door all read it here; a project gone on Zerops or never created says that instead.
 */
export function mateHasNoContainer(
  candidate: Pick<ZeropsCandidate, "group" | "projectGone" | "creationFailed" | "missingContainer">,
): boolean {
  return (
    candidate.group === "unavailable" &&
    candidate.projectGone !== true &&
    candidate.creationFailed === undefined &&
    candidate.missingContainer === true
  );
}

/** What every surface says of a Mate with no computer, in one wording. */
export const NO_CONTAINER_LINE = "This Mate has no computer yet.";

export const CANNOT_CONNECT = "Can't connect";
export const KEY_REFUSED = "Zerops refused its key";

/** A Mate whose key Zerops refused, as its menu row, its card and its page say it. */
export const mateKeyRefusedLine = (name?: string, keyWithoutProject?: true): string =>
  keyWithoutProject
    ? `${name ?? "This Mate"}'s key has no access to its project.`
    : `${name === undefined ? CANNOT_CONNECT : `${name} can't connect`}: ${KEY_REFUSED}.`;

export const GIVE_KEY_ACCESS =
  "Give its key access to this project in Zerops again and the Mate reconnects on its own.";
/** HQ cannot tell a key that lost its project from one that was deleted: both ways back are said. */
export const RESTORE_PROJECT_ACCESS = `${GIVE_KEY_ACCESS} If the key is gone, hand the Mate over: it gets a new one.`;
/** The same of an automated Mate, which nobody can be handed. */
export const RESTORE_AUTOMATED_ACCESS = `${GIVE_KEY_ACCESS} If the key is gone, delete the Mate in its settings and add another automated Mate.`;
/** The same of an unfinished birth, which can only be continued or deleted. */
export const RESTORE_BIRTH_ACCESS = `${GIVE_KEY_ACCESS} If the key is gone, delete the Mate and add it again.`;

/**
 * The container is made, started or worked on by the platform, and does not run yet. A Mate's
 * container is never deployed by hand: an empty one waits for the first build its import started.
 */
export const containerComing = (status: ServiceStatus): boolean => {
  const stands = serviceStands(status);
  return stands === "starting" || stands === "changing" || stands === "empty";
};

/**
 * A project on its way up, read against the platform's verdict on its
 * creation when the caller has one. NEW is a boot until `project.create`
 * says otherwise; once that process has FAILED or been CANCELED the project
 * will never leave NEW, and a row calling it "coming up" would say so
 * forever (measured 2026-09-16). No verdict, or one still running, changes
 * nothing.
 */
export function applyProjectCreationVerdict<Candidate extends ZeropsCandidate>(
  candidate: Candidate,
  creation: ZeropsProjectCreation | undefined,
): Candidate {
  if (candidate.service !== undefined) return candidate;
  if (!PROJECT_PROVISIONING_STATUSES.has(candidate.project.status)) return candidate;
  const outcome = projectCreationOutcome(creation);
  if (outcome.kind !== "failed") return candidate;
  const {
    service: _service,
    containerOrigin: _origin,
    environmentId: _environment,
    missingContainer: _missing,
    ...rest
  } = candidate;
  return {
    ...rest,
    group: "unavailable",
    reason: "creation failed",
    creationFailed: { message: outcome.message },
  } as Candidate;
}

/**
 * How long a Mate's container may wait for its first build (`READY_TO_DEPLOY`) before it is
 * taking longer than usual: the build takes about a minute (measured 2026-10-02).
 */
export const FIRST_BUILD_GRACE_MS = 300_000;

/** Where the platform stands on turning a container's address on (`subdomainEnableOf`). */
export type SubdomainEnable = "on" | "off";

const SUBDOMAIN_ACTIONS: ReadonlySet<string> = new Set([
  "stack.enableSubdomainAccess",
  "stack.disableSubdomainAccess",
]);
const HOLDS: ReadonlySet<ProcessStatus> = new Set(["PENDING", "RUNNING", "FINISHED"]);

/** One of a project's processes, as `subdomainEnableOf` reads it. */
export interface SubdomainProcess {
  readonly actionName: string;
  readonly serviceStackIds: ReadonlyArray<string>;
  readonly status: ProcessStatus;
  readonly created: string;
  /** When it ended on Zerops' own clock (ISO 8601); absent while it has not. */
  readonly finished?: string;
}

/** The newest `stack.enableSubdomainAccess` or `stack.disableSubdomainAccess` of the service. */
export function newestSubdomainProcess<Process extends SubdomainProcess>(
  processes: ReadonlyArray<Process>,
  serviceId: string,
): Process | undefined {
  return processes
    .filter(
      (process) =>
        SUBDOMAIN_ACTIONS.has(process.actionName) && process.serviceStackIds.includes(serviceId),
    )
    .sort((left, right) => Date.parse(right.created) - Date.parse(left.created))[0];
}

/**
 * Where the platform stands on turning a container's address on, as its project's processes say
 * it: `on` while its newest `stack.enableSubdomainAccess` is queued or running, or finished with no
 * `stack.disableSubdomainAccess` after it — the service's record follows the process seconds later
 * (measured 2026-10-02: 5.6 s from ACTIVE to the address in the tab, under 20 s in the REST
 * record) — until the service's record, last updated after the enable ended (`serviceUpdatedAt`,
 * both on Zerops' own clock), still lacks the address: the record has caught up, and it is `off`.
 * Never by the order this browser read them in: a read can land while the record still lags. `off`
 * too where it failed, a disable is newer, or none is held. `undefined` while the processes are not
 * read: running ones and the newest history both.
 */
export function subdomainEnableOf(
  processes: ReadonlyArray<SubdomainProcess> | undefined,
  serviceId: string,
  serviceUpdatedAt: string | null = null,
): SubdomainEnable | undefined {
  if (processes === undefined) return undefined;
  const newest = newestSubdomainProcess(processes, serviceId);
  if (newest?.actionName !== "stack.enableSubdomainAccess" || !HOLDS.has(newest.status)) {
    return "off";
  }
  const caughtUp =
    newest.status === "FINISHED" &&
    newest.finished !== undefined &&
    serviceUpdatedAt !== null &&
    Date.parse(serviceUpdatedAt) > Date.parse(newest.finished);
  return caughtUp ? "off" : "on";
}

/**
 * Whether the platform is taking a service's address away, or has: its newest
 * `stack.disableSubdomainAccess` holds with no enable after it. The routing goes seconds before
 * the service's record says the switch is off; a record updated after the disable ended is the
 * newer word.
 */
export function subdomainClosing(
  processes: ReadonlyArray<SubdomainProcess>,
  serviceId: string,
  serviceUpdatedAt: string | undefined,
): boolean {
  const newest = newestSubdomainProcess(processes, serviceId);
  if (newest?.actionName !== "stack.disableSubdomainAccess" || !HOLDS.has(newest.status))
    return false;
  return !(
    newest.finished !== undefined &&
    serviceUpdatedAt !== undefined &&
    Date.parse(serviceUpdatedAt) > Date.parse(newest.finished)
  );
}

/**
 * How long a young container's arrival is shown once its address landed where its reader watched
 * it come up: its server answers seconds after (measured 2026-10-02: ACTIVE at +265 s, the Mate
 * answering at about +280 s), so two minutes are ample. A pose, never a verdict: past it a Mate
 * that does not answer reads as any other.
 */
export const ARRIVAL_MS = 120_000;

/**
 * What a reader holds of a container's address: that it saw the container with one — and, where
 * it watched it come up, when the address landed — or that it watched it come up — in its first
 * build, or ACTIVE while its address was turned on — before the address landed. Kept for as long
 * as the reader lives (`addressSeenAfter`).
 */
export type AddressSeen =
  | { readonly addressed: true; readonly since?: number }
  | { readonly addressed: false; readonly building: true };

/**
 * A container's first build, as its statuses say it: made, or waiting for the build its import
 * started. A start or a restart is a container already made, never its arrival.
 */
const FIRST_BUILD_STATUSES: ReadonlySet<BareServiceWord> = new Set([
  "NEW",
  "CREATING",
  "READY_TO_DEPLOY",
]);

/** What a reader judges a container's address by, beside what the listing reads. */
export interface AddressFacts {
  readonly nowMs: number;
  /** What this reader holds of the container's address, by service id; none: first seen now. */
  readonly addressSeen?: (serviceId: string) => AddressSeen | undefined;
  /** Where the platform stands on turning its address on (`subdomainEnableOf`), by service. */
  readonly subdomainEnable?: (projectId: string, serviceId: string) => SubdomainEnable | undefined;
}

/**
 * What a reader keeps of a candidate's address once it derived it, from what it held. A container
 * seen with its address is seen with it for good: one whose access is switched off later has no
 * public address, never a wait. Its address landing, where its reader watched it come up, keeps
 * that moment — the clock its arrival pose runs by (`ZeropsCandidate.arriving`). A container seen
 * in its first build, or while its address was turned on, is kept so until its address lands. A
 * container never seen with its address and never seen coming up leaves nothing to keep.
 */
export function addressSeenAfter(
  candidate: Pick<
    ZeropsCandidate,
    "containerOrigin" | "addressAwaited" | "arriving" | "group" | "service"
  >,
  held: AddressSeen | undefined,
): AddressSeen | undefined {
  if (held?.addressed === true) return held;
  if (candidate.containerOrigin !== undefined) {
    const since = candidate.arriving?.since;
    return since === undefined ? { addressed: true } : { addressed: true, since };
  }
  if (held !== undefined) return held;
  return candidate.addressAwaited === true ||
    (candidate.group === "provisioning" &&
      candidate.service !== undefined &&
      serviceStatusIn(candidate.service.status, FIRST_BUILD_STATUSES))
    ? { addressed: false, building: true }
    : undefined;
}

/**
 * A young container's arrival, where its reader watched it come up — in its first build, or while
 * its address was turned on — and saw its address land: its Mate on its way to answering for
 * {@link ARRIVAL_MS} from then. A reader that first sees it with its address — a reload — did not
 * see it come and never says it is coming: a reload paints nothing it takes back.
 */
function arrivingOf(
  service: Pick<ZeropsService, "id">,
  facts: AddressFacts | undefined,
): { readonly since: number; readonly until: number } | undefined {
  if (facts === undefined) return undefined;
  const seen = facts.addressSeen?.(service.id);
  // Watched coming up, and its address here now for the first time: its arrival starts now.
  const since = seen === undefined ? undefined : seen.addressed ? seen.since : facts.nowMs;
  if (since === undefined) return undefined;
  const until = since + ARRIVAL_MS;
  return facts.nowMs < until ? { since, until } : undefined;
}

/**
 * Every candidate one project contributes — one per zcp container, so a project
 * holding two of them offers both rather than collapsing into "ambiguous".
 * `services` is null when the project's service list could not be read; that is
 * a different statement from "this project has no container".
 * `creation` is the platform's verdict on the project's creation when the
 * caller has read one (`applyProjectCreationVerdict`); `facts`, what the caller's reader knows of
 * its containers' addresses (`AddressFacts`).
 */
export function deriveZeropsCandidates(
  project: ZeropsProject,
  services: ReadonlyArray<ZeropsService | ToldContainer> | null,
  connectedOrigins: ReadonlyMap<string, EnvironmentId>,
  creation?: ZeropsProjectCreation | undefined,
  facts?: AddressFacts | undefined,
): ReadonlyArray<ZeropsCandidate> {
  // A project Zerops is still making is read like an active one: only an open birth says a Mate is
  // on its way, and its status says nothing of that.
  if (!projectReadsServices(project.status)) {
    return [unavailable(project, `project is ${platformWord(project.status)}`)];
  }
  if (services === null) {
    return [
      applyProjectCreationVerdict(
        unavailable(project, "this project's services could not be read"),
        creation,
      ),
    ];
  }

  const containers = services.filter(isMateContainer);
  // A stopped project without a Mate container is the platform's project alone, as it always was.
  if (containers.length === 0 && projectStopsOrStarts(project.status)) {
    return [unavailable(project, `project is ${platformWord(project.status)}`)];
  }
  if (containers.length === 0) {
    return [
      applyProjectCreationVerdict(
        {
          ...unavailable(project, "no Zerops Mate container in this project"),
          missingContainer: true,
        },
        creation,
      ),
    ];
  }

  return containers.map((service) => {
    const key = `${project.id}:${service.id}`;
    const candidateService: ZeropsCandidateService =
      "told" in service
        ? {
            id: service.id,
            status: service.status,
            ...(service.startedBefore === undefined ? {} : { startedBefore: true }),
          }
        : {
            id: service.id,
            name: service.name,
            status: service.status,
            ...(service.activeAppVersion === undefined
              ? {}
              : { activeAppVersion: service.activeAppVersion }),
            ...(service.created === undefined ? {} : { created: service.created }),
          };
    if (projectStopsOrStarts(project.status)) {
      return {
        key,
        project,
        group: "unavailable",
        reason: `project is ${platformWord(project.status)}`,
        service: candidateService,
      };
    }
    const origin = "told" in service ? toldOrigin(service) : containerOrigin(project, service);
    const stands = serviceStands(service.status);
    // A word this build does not know says nothing of it: at its address its Mate speaks.
    if (stands !== "running" && !(stands === "not known" && origin.ok)) {
      const onceUp = origin.ok ? { originOnceUp: origin.origin } : {};
      if (containerComing(service.status)) {
        return {
          key,
          project,
          group: "provisioning",
          reason: `container is starting (${platformWord(service.status)})`,
          service: candidateService,
          ...onceUp,
        };
      }
      return {
        key,
        project,
        group: "unavailable",
        reason: `container is ${platformWord(service.status)}`,
        service: candidateService,
        ...onceUp,
      };
    }

    // It runs, and HQ names the reader no address: that is no word of its public access.
    if (!origin.ok && "told" in service)
      return { key, project, group: "ready", service: candidateService };
    if (!origin.ok) {
      // A container whose access the platform is turning on is on its way to its address, for as
      // long as that process says so — or, its processes not read yet, where its reader watched it
      // come up. One its reader saw with its address has its access off.
      const seen = facts?.addressSeen?.(service.id);
      const enable = facts?.subdomainEnable?.(project.id, service.id);
      if (
        seen?.addressed !== true &&
        (enable === "on" || (enable === undefined && seen?.addressed === false))
      ) {
        return {
          key,
          project,
          group: "provisioning",
          reason: "its address is on its way",
          service: candidateService,
          addressAwaited: true,
        };
      }
      return {
        key,
        project,
        group: "unavailable",
        reason: origin.reason,
        service: candidateService,
      };
    }

    const environmentId = connectedOrigins.get(normalizeOrigin(origin.origin) ?? origin.origin);
    if (environmentId) {
      return {
        key,
        project,
        group: "connected",
        service: candidateService,
        containerOrigin: origin.origin,
        environmentId,
      };
    }
    const arriving = arrivingOf(service, facts);
    return {
      key,
      project,
      group: "ready",
      service: candidateService,
      containerOrigin: origin.origin,
      ...(arriving === undefined ? {} : { arriving }),
    };
  });
}
