/**
 * Which stops surfaces draw now: a drawn stop reads what it runs (`stopRuns`), an opened one in
 * detail, and the reads each names are held while it is drawn. Closing the account releases every
 * demand.
 */
import { Atom, type AtomRegistry } from "effect/reactivity";

import { heldAsSets } from "../projections/applicationFlow.ts";
import { serviceRuns } from "../projections/serviceRuns.ts";
import { readById, shownRuns, stopRuns } from "../projections/stopRuns.ts";
import { versionSource } from "../projections/versionSource.ts";
import type { VersionSource, ZeropsServiceDeployedVersion } from "../../zerops/serviceVersion.ts";
import type { DetailDemand } from "../demand.ts";
import { PROJECT_VERSIONS } from "../families/version.ts";
import { demandOf } from "../store.ts";
import { accountReadsAtom, type AccountReads } from "../reads.ts";
import {
  projectKeyOf,
  serviceKeyOf,
  type ProjectRef,
  type ServiceRef,
} from "../../zerops/data/types.ts";
import type { StopService } from "../../zerops/flow/deployment.ts";
import type { Known, Shown } from "../../zerops/knowledge/known.ts";

export interface Stops {
  /** The stop's services and what each runs; `unread` while nobody demands it. */
  readonly services: (project: ProjectRef) => Atom.Atom<Shown<ReadonlyArray<StopService>>>;
  /** Shows the stop until the returned release; `detail` adds its project's process history. */
  readonly demand: (project: ProjectRef, scope?: "summary" | "detail") => () => void;
  /**
   * What the service runs: its active version, as its own row says it and names it, with that
   * version's source from the organization's active versions where the row left it unstated.
   */
  readonly version: (service: ServiceRef) => Atom.Atom<Shown<ZeropsServiceDeployedVersion>>;
  /**
   * Holds the services' versions to be read by id where the active versions lack them, for as
   * long as a surface draws them; the release lets them go.
   */
  readonly holdVersions: (services: ReadonlyArray<ServiceRef>) => () => void;
  /** The account closed: every demand is let go. */
  readonly dispose: () => void;
}

/** How a stop is demanded now, as its read follows it. */
interface Demanded {
  readonly project: ProjectRef;
  readonly detail: boolean;
}

interface Entry {
  readonly project: ProjectRef;
  leases: number;
  detailLeases: number;
}

const UNREAD: Known<never> = { state: "unread", waitingFor: null };
const stopDemand = demandOf(stopRuns);

export function makeStops(atomRegistry: AtomRegistry.AtomRegistry): Stops {
  const entries = new Map<string, Entry>();
  let disposed = false;

  const demandedAtom = Atom.family((_key: string) =>
    Atom.make<Demanded | null>(null).pipe(Atom.keepAlive),
  );
  /** The stops demanded now, by key. */
  const noKeys: ReadonlySet<string> = new Set();
  const demandedKeys = Atom.make({ keys: noKeys }).pipe(Atom.keepAlive);
  const publish = (key: string, entry: Entry | undefined): void => {
    atomRegistry.set(
      demandedAtom(key),
      entry === undefined ? null : { project: entry.project, detail: entry.detailLeases > 0 },
    );
    const keys = new Set(atomRegistry.get(demandedKeys).keys);
    if (entry === undefined ? keys.delete(key) : !keys.has(key) && keys.add(key))
      atomRegistry.set(demandedKeys, { keys });
  };

  /** What the active versions state of one version, through the mounted account. */
  const sourceOf = (
    get: Atom.AtomContext,
    account: AccountReads | null,
    service: ServiceRef,
    versionId: string,
  ): VersionSource =>
    account === null || account.orgId === null
      ? { kind: "unknown" }
      : get(
          account.data.project(versionSource, {
            orgId: account.orgId,
            projectId: service.project.projectId,
            versionId,
          }),
        );

  /** What the service's own row says it runs, through the mounted account. */
  const runsOf = (
    get: Atom.AtomContext,
    account: AccountReads | null,
    service: ServiceRef,
  ): Shown<ZeropsServiceDeployedVersion> =>
    account === null || account.orgId === null
      ? UNREAD
      : shownRuns(
          get(
            account.data.project(serviceRuns, {
              orgId: account.orgId,
              serviceId: service.serviceId,
            }),
          ),
        );

  const servicesAtom = Atom.family((key: string) =>
    Atom.make((get): Shown<ReadonlyArray<StopService>> => {
      const demanded = get(demandedAtom(key));
      const account = get(accountReadsAtom);
      if (demanded === null || account === null || account.orgId === null) return UNREAD;
      return get(account.data.project(stopRuns, { orgId: account.orgId, ...demanded }));
    }),
  );

  /** Each service a version was asked of, by its key. */
  const asked = new Map<string, ServiceRef>();
  /** The services a surface holds the version of now, by key, each with its holds. */
  const noServices: ReadonlyMap<string, { readonly service: ServiceRef; readonly holds: number }> =
    new Map();
  const heldServices = Atom.make({ services: noServices }).pipe(Atom.keepAlive);
  /** The version a service runs whose source its row left unstated; `null` for none. */
  const unstatedOf = (get: Atom.AtomContext, service: ServiceRef): string | null => {
    const started = runsOf(get, get(accountReadsAtom), service);
    return started.state === "known" && started.value.source === null
      ? started.value.activeId
      : null;
  };
  const versionAtom = Atom.family((key: string) =>
    Atom.make((get): Shown<ZeropsServiceDeployedVersion> => {
      const service = asked.get(key);
      if (service === undefined) return UNREAD;
      const account = get(accountReadsAtom);
      const started = runsOf(get, account, service);
      const versionId = unstatedOf(get, service);
      if (started.state !== "known" || versionId === null) return started;
      const source = sourceOf(get, account, service, versionId);
      switch (source.kind) {
        case "known":
          return { ...started, value: { ...started.value, source: source.source } };
        case "unknown":
        case "awaited":
          return UNREAD;
        case "not-listed":
        case "unreadable":
        case "refused":
          return {
            state: "failed",
            failure:
              source.kind === "not-listed"
                ? { kind: "malformed", detail: "Its active version is not listed." }
                : source.kind === "unreadable"
                  ? { kind: "malformed", detail: "Zerops sent an answer that couldn't be read." }
                  : { kind: "transport", detail: "Zerops refused its active versions." },
            atMs: 0,
            attempt: 1,
            retryAtMs: null,
          };
      }
    }),
  );

  /**
   * The reads held now: what each drawn stop names (`stopRuns`' demand), and each version an
   * asked service runs that the active versions, though answered, do not hold, by id — and, once
   * read, one the platform does not have, so its refusal stays to be said. The stops' active
   * versions are asked as one listing of their projects (`heldAsSets`).
   */
  const wantedReads = Atom.make((get) => {
    const account = get(accountReadsAtom);
    const reads: Array<DetailDemand> = [];
    if (account === null || account.orgId === null) return { account, reads };
    const orgId = account.orgId;
    for (const key of get(demandedKeys).keys) {
      const demanded = get(demandedAtom(key));
      if (demanded !== null)
        reads.push(...get(account.data.project(stopDemand, { orgId, ...demanded })));
    }
    for (const { service } of get(heldServices).services.values()) {
      const versionId = unstatedOf(get, service);
      if (versionId === null) continue;
      // Its project's active versions state its source; a version they lack is read by id.
      reads.push({
        family: "version",
        listing: PROJECT_VERSIONS,
        ownerId: service.project.projectId,
      });
      if (readById(sourceOf(get, account, service, versionId)))
        reads.push({ family: "version", listing: "version", ownerId: versionId });
    }
    return { account, reads: get(account.data.project(heldAsSets, { orgId, reads })) };
  });
  /** Each read held, by family, listing and owner, with its release, and the account holding them. */
  const reading = new Map<string, () => void>();
  let readingFrom: AccountReads | null = null;
  const releaseReads = () => {
    for (const release of reading.values()) release();
    reading.clear();
  };
  const stopWanting = atomRegistry.subscribe(
    wantedReads,
    ({ account, reads }) => {
      if (disposed) return;
      if (account !== readingFrom) {
        releaseReads();
        readingFrom = account;
      }
      if (account === null) return;
      const wanted = new Map(
        reads.map((read) => [`${read.family}:${read.listing ?? ""}:${read.ownerId}`, read]),
      );
      for (const [key, release] of reading) {
        if (wanted.has(key)) continue;
        release();
        reading.delete(key);
      }
      for (const [key, read] of wanted)
        if (!reading.has(key)) reading.set(key, account.demandDetail(read));
    },
    { immediate: true },
  );

  return {
    services: (project) => servicesAtom(projectKeyOf(project)),
    version: (service) => {
      const key = serviceKeyOf(service);
      asked.set(key, service);
      return versionAtom(key);
    },
    holdVersions: (services) => {
      if (disposed) return () => undefined;
      const move = (by: 1 | -1) => {
        const held = new Map(atomRegistry.get(heldServices).services);
        for (const service of services) {
          const key = serviceKeyOf(service);
          const holds = (held.get(key)?.holds ?? 0) + by;
          if (holds > 0) held.set(key, { service, holds });
          else held.delete(key);
        }
        atomRegistry.set(heldServices, { services: held });
      };
      move(1);
      let released = false;
      return () => {
        if (released || disposed) return;
        released = true;
        move(-1);
      };
    },
    demand: (project, scope = "summary") => {
      if (disposed) return () => undefined;
      const key = projectKeyOf(project);
      let entry = entries.get(key);
      if (entry === undefined) {
        const created: Entry = {
          project,
          leases: 0,
          detailLeases: scope === "detail" ? 1 : 0,
        };
        entries.set(key, created);
        publish(key, created);
        entry = created;
      } else if (scope === "detail") {
        entry.detailLeases += 1;
        if (entry.detailLeases === 1) publish(key, entry);
      }
      const held = entry;
      held.leases += 1;
      let released = false;
      return () => {
        if (released || disposed) return;
        released = true;
        held.leases -= 1;
        if (scope === "detail") held.detailLeases -= 1;
        if (held.leases > 0) {
          if (scope === "detail" && held.detailLeases === 0) publish(key, held);
          return;
        }
        entries.delete(key);
        publish(key, undefined);
      };
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopWanting();
      releaseReads();
      for (const key of entries.keys()) publish(key, undefined);
      entries.clear();
    },
  };
}
