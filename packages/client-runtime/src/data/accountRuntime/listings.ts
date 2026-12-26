/**
 * The account's Mate listing (DESIGN §2.B B4): the organization the account observes, its projects
 * as the account's store lists them (`organizationProjects`), each joined with its Mate containers
 * (`projectContainers`), through `selectCandidates`' rules. The account's environments and every
 * surface read the same listing, one per data runtime.
 *
 * - The projects are the store's: a project created anywhere is listed as soon as the roster says
 *   it, an outage keeps what was read and says it is catching up, and a project leaves only on its
 *   owner's word (`data/projections/projects.ts`).
 * - A recompute costs what changed: a project's rows are derived again only when its value or its
 *   services are a new object, and rows that come out the same keep their objects. A recompute
 *   that changed no listing returns the listings it returned before, so nothing reading them hears
 *   of it.
 * - A container ACTIVE before its address landed is on its way to it while the platform turns its
 *   address on (`addressAwaited`): its project's processes are read for as long as it lacks one
 *   (`environments.ts` holds that read), and their word ends the wait — never a clock.
 *   What this listing saw of each address is kept for as long as it lives (`AddressMemory`),
 *   through every read and every blink; the one clock that derives the listing again is an
 *   arrival pose's end (`arriving`), a face's, never a verdict.
 */
import { Atom } from "effect/reactivity";

import type { ProjectValue } from "../families/project.ts";
import type { ProjectProcesses } from "../../zerops/projectProcesses.ts";
import type { OrganizationProjects } from "../projections/projects.ts";
import type { ProjectContainers, ToldContainer } from "../../zerops/projectServices.ts";
import { listedProject } from "../projections/projects.ts";
import {
  accountReadsAtom,
  hqMateServiceIdAtom,
  projectProcessesAtom,
  projectContainersAtom,
  shownProjectsAtom,
} from "../reads.ts";
import type { ZeropsService } from "../../zerops/api/service.ts";

import type { Freshness, Known } from "../../zerops/knowledge/known.ts";
import {
  addressFactsOf,
  arrivalEnd,
  candidateListing,
  heldCandidates,
  NO_ADDRESS_MEMORY,
  projectCandidates,
  rememberAddresses,
  serviceUpdatedAtIn,
  subdomainEnableIn,
  type CandidateRow,
} from "../../zerops/projections/candidates.ts";
import { systemExchangeClock } from "../../zerops/environments/exchange.ts";
import { projectStopsOrStarts } from "../../zerops/candidates.ts";

/** One organization's Mate candidates. */
export interface OrganizationListing {
  readonly organizationId: string;
  readonly listing: Known<ReadonlyArray<CandidateRow>>;
}

/**
 * The roster as knowledge: unread until asked for, reading until its first baseline, failed where
 * it was refused before; once read, known with what it holds — partial while anything of it is
 * still open, and stale while its source is down. `since` is when this reader first saw it wait
 * or fall behind the way it does now.
 */
export function knownRoster(
  roster: OrganizationProjects,
  since: number,
): Known<ReadonlyArray<ProjectValue>> {
  const failure =
    roster.unavailableReason === undefined
      ? null
      : roster.unavailableReason === "refused"
        ? ({ kind: "refused", code: "refused", words: "Zerops refused the project list." } as const)
        : ({ kind: "unauthorized" } as const);
  if (roster.read === "unread") return { state: "unread", waitingFor: null };
  if (roster.read === "reading")
    return failure === null
      ? { state: "reading", sinceMs: since, attempt: 1 }
      : { state: "failed", failure, atMs: since, attempt: 1, retryAtMs: null };
  const freshness: Freshness =
    failure !== null
      ? {
          kind: "stale",
          reason: { kind: "revalidation-failed", failure, attempt: 1, retryAtMs: null },
          sinceMs: since,
        }
      : roster.live
        ? { kind: "live" }
        : roster.reconnecting
          ? {
              kind: "stale",
              reason: { kind: "source-recovering", retryAtMs: null },
              sinceMs: since,
            }
          : { kind: "revalidating", sinceMs: since };
  return {
    state: "known",
    value: roster.projects,
    asOf: { ordinal: 0, atMs: since },
    coverage: roster.complete ? "complete" : "partial",
    freshness,
  };
}

/** Which way the roster waits or falls behind: a new way starts a new `since`. */
const wayOf = (roster: OrganizationProjects) =>
  `${roster.read}/${roster.live}/${roster.reconnecting}/${roster.unavailableReason ?? ""}`;

/** One project as last derived: what it was derived from, and what came out. */
interface ProjectEntry {
  readonly project: ProjectValue;
  /** Its services as last read; null for a project whose status reads no services. */
  readonly services: ProjectContainers | null;
  /** Its processes as read for a container lacking its address; null where none was asked. */
  readonly activity: ProjectProcesses | null;
  readonly rows: ReadonlyArray<CandidateRow>;
  /** When the first of its rows' arrival poses ends, wall ms; null when none is shown. */
  readonly arrivalEnds: number | null;
}

/** The organization as last derived. */
interface OrganizationEntry {
  readonly roster: OrganizationProjects;
  readonly way: string;
  readonly since: number;
  readonly entries: ReadonlyMap<string, ProjectEntry>;
  readonly listed: OrganizationListing;
}

const NO_LISTINGS: ReadonlyArray<OrganizationListing> = [];

/** A project's Mate containers as knowledge: as current as what says them (`projectContainers`). */
export function knownServices(
  read: ProjectContainers,
  since: number,
): Known<ReadonlyArray<ZeropsService | ToldContainer>> {
  if (read.services === undefined && read.unasked === true)
    return { state: "unread", waitingFor: null };
  if (read.services === undefined)
    return read.unavailableReason === undefined
      ? { state: "reading", sinceMs: since, attempt: 1 }
      : {
          state: "failed",
          failure:
            read.unavailableReason === "refused"
              ? { kind: "refused", code: "refused", words: "Zerops refused the services list." }
              : { kind: "unauthorized" },
          atMs: since,
          attempt: 1,
          retryAtMs: null,
        };
  return {
    state: "known",
    value: read.services,
    asOf: { ordinal: 0, atMs: since },
    coverage: "complete",
    freshness: read.live
      ? { kind: "live" }
      : read.reconnecting
        ? { kind: "stale", reason: { kind: "source-recovering", retryAtMs: null }, sinceMs: since }
        : { kind: "revalidating", sinceMs: since },
  };
}

const sameJson = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/** The same knowledge apart from the value: state, stamp, coverage and freshness. */
const sameShell = <T>(left: Known<T>, right: Known<T>): boolean =>
  sameJson({ ...left, value: null }, { ...right, value: null });

const sameItems = <T>(left: ReadonlyArray<T>, right: ReadonlyArray<T>): boolean =>
  left.length === right.length && left.every((item, index) => item === right[index]);

/** The same account-store listing atom in each account registry. */
export const mateListingsAtom = (() => {
  const memory = Atom.make(() => ({
    organization: null as OrganizationEntry | null,
    addresses: NO_ADDRESS_MEMORY,
    published: NO_LISTINGS,
  }));
  const atom = Atom.make((get): ReadonlyArray<OrganizationListing> => {
    const memoryOfAccount = get(memory);
    const nowMs = systemExchangeClock.now().wall;
    const { orgId, ...roster } = get(shownProjectsAtom);
    const publish = (shown: OrganizationListing | null) => {
      const next = shown === null ? [] : [shown];
      if (!sameItems(memoryOfAccount.published, next)) memoryOfAccount.published = next;
      return memoryOfAccount.published;
    };
    if (orgId === null) {
      memoryOfAccount.organization = null;
      return publish(null);
    }

    const derive = (
      project: ProjectValue,
      before: ProjectEntry | undefined,
      known: ProjectContainers | null,
    ): ProjectEntry => {
      let services: ProjectContainers | null = null;
      let activity: ProjectProcesses | null = null;
      const rows = projectCandidates(
        project,
        () => {
          const read = known ?? get(projectContainersAtom(project.id));
          services = read;
          return knownServices(read, nowMs);
        },
        addressFactsOf(memoryOfAccount.addresses, nowMs, (_projectId, serviceId) => {
          activity = get(projectProcessesAtom(project.id));
          // Its record, last updated after its enable ended on Zerops' clock, says it caught up.
          return subdomainEnableIn(
            activity,
            serviceId,
            serviceUpdatedAtIn(services?.services, serviceId),
          );
        }),
      );
      memoryOfAccount.addresses = rememberAddresses(memoryOfAccount.addresses, rows);
      const same = before !== undefined && sameJson(before.rows, rows);
      return {
        project,
        services,
        activity,
        rows: same ? before.rows : rows,
        arrivalEnds: arrivalEnd(rows),
      };
    };

    /** One project, derived again only from a new value, new services or admission. */
    const projectEntry = (project: ProjectValue, before: ProjectEntry | undefined) => {
      const arrivalOver = before?.arrivalEnds != null && before.arrivalEnds <= nowMs;
      if (before?.project === project && !arrivalOver) {
        if (before.services === null) return before;
        const read = get(projectContainersAtom(project.id));
        const activityMoved =
          before.activity !== null && get(projectProcessesAtom(project.id)) !== before.activity;
        if (read === before.services && !activityMoved) return before;
        return derive(project, before, read);
      }
      return derive(project, before, null);
    };

    const before =
      memoryOfAccount.organization?.listed.organizationId === orgId
        ? memoryOfAccount.organization
        : null;
    const way = wayOf(roster);
    const since = before !== null && before.way === way ? before.since : nowMs;
    const projects = knownRoster(roster, since);
    let next: OrganizationEntry;
    if (projects.state !== "known") {
      const listed =
        before !== null && sameJson(before.listed.listing, projects)
          ? before.listed
          : { organizationId: orgId, listing: projects };
      next = { roster, way, since, entries: new Map(), listed };
    } else {
      const entries = new Map<string, ProjectEntry>();
      for (const project of projects.value)
        entries.set(project.id, projectEntry(project, before?.entries.get(project.id)));
      const listing = candidateListing(
        projects,
        [...entries.values()].map((entry) => entry.rows),
      );
      const previous = before?.listed;
      const unchanged =
        previous !== undefined &&
        previous.listing.state === "known" &&
        sameShell(previous.listing, listing) &&
        sameItems(previous.listing.value, listing.value);
      next = {
        roster,
        way,
        since,
        entries,
        listed: unchanged ? previous : { organizationId: orgId, listing },
      };
    }
    memoryOfAccount.organization = next;
    // An arrival pose ends on a clock, a face's, not a verdict's: the listing is derived again
    // then, so a Mate that never answered stops being shown on its way.
    const arrivalEnds = [...next.entries.values()].flatMap((entry) =>
      entry.arrivalEnds === null ? [] : [entry.arrivalEnds],
    );
    if (arrivalEnds.length > 0) {
      get.addFinalizer(
        systemExchangeClock.setTimer(Math.max(0, Math.min(...arrivalEnds) - nowMs), () =>
          get.refreshSelf(),
        ),
      );
    }
    return publish(next.listed);
  });
  return atom;
})();

/** The route's project as its reads ahead of the listing have it: its rows, in its organization. */
export interface RoutePreview {
  readonly organizationId: string;
  readonly rows: ReadonlyArray<CandidateRow>;
}

/**
 * The route's project as the store holds it from its reads ahead of the organization's listing
 * (`holdRoutePreview`), or as the listing holds it, whichever came. The service HQ names for its
 * Mate answers as soon as its row and the project's are known in the organization shown.
 */
export const routePreviewAtom = Atom.family((projectId: string) =>
  Atom.make((get): RoutePreview | null => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return null;
    const orgId = account.orgId;
    const project = get(account.data.project(listedProject, { orgId, projectId }));
    if (project === null || project.clientId !== orgId) return null;
    const serviceId = get(hqMateServiceIdAtom(projectId));
    const service = serviceId === null ? null : get(account.data.fact("service", serviceId));
    const services: ProjectContainers =
      service?.kind === "known" && service.value.projectId === projectId
        ? { services: [service.value], live: false, reconnecting: false }
        : get(projectContainersAtom(projectId));
    if (
      (project.status === "ACTIVE" || projectStopsOrStarts(project.status)) &&
      services.services === undefined
    )
      return null;
    const nowMs = systemExchangeClock.now().wall;
    return {
      organizationId: orgId,
      rows: projectCandidates(project, () => knownServices(services, nowMs)),
    };
  }).pipe(Atom.withLabel(`zerops:route-preview:${projectId}`)),
);

/** Whether a listing holds the project's rows as read: its services, not a placeholder. */
export const listsProjectRows = (
  listings: ReadonlyArray<OrganizationListing>,
  projectId: string,
): boolean =>
  listings.some(({ listing }) =>
    heldCandidates(listing).rows.some(
      (row) => row.project.id === projectId && row.presence === "known",
    ),
  );

/**
 * The listings with the route's project read ahead of them (`routePreviewAtom`), until a listing
 * holds that project's rows itself: one more listing, of that project alone, partial — it
 * settles no absence — whose rows carry the same keys the organization's listing will give them,
 * so the Mate's target is the same one before and after.
 */
export function withRoutePreview(
  listings: ReadonlyArray<OrganizationListing>,
  preview: RoutePreview | null,
): ReadonlyArray<OrganizationListing> {
  const projectId = preview?.rows[0]?.project.id;
  if (preview === null || projectId === undefined || listsProjectRows(listings, projectId))
    return listings;
  return [
    ...listings,
    {
      organizationId: preview.organizationId,
      listing: {
        state: "known",
        value: preview.rows,
        asOf: { ordinal: 0, atMs: 0 },
        coverage: "partial",
        freshness: { kind: "revalidating", sinceMs: 0 },
      },
    },
  ];
}
