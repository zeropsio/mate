/** Account contexts and projection consumers, independent of account assembly. */
import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  demandOf,
  NOT_READ_SERVICES,
  projectServicesAtom,
  projectsServicesAtom,
  shownProjectsServicesAtom,
  type AccountObservation,
  type AccountStore,
  type AccountReads,
  type BuildLogRegistry,
  type DetailDemand,
  type DatabaseReads,
  type Projection,
  type VaultReveal,
  type ProjectServices,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useEffect } from "react";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";

/**
 * What a screen may reach of the account's data: the store's reads, never its writer, the
 * person's "try now" for what it observes, and the builds' logs a card holds while it shows one.
 */
export interface AccountData extends AccountReads {
  readonly retry: () => void;
  readonly database?: DatabaseReads | null;
  /** The organization's official HQ, once known (`ZeropsHqNavigation`); `null` while none is. */
  readonly showHq: AccountObservation["showHq"];
  /** Asks HQ where a Mate may move, as the move opens. */
  readonly moveOffers: AccountObservation["moveOffers"];
  /** `null` until the mount has made them. */
  readonly logs: BuildLogRegistry | null;
  /** A secret of the vault, decrypted for the person who asks to see it; held by nothing else. */
  readonly reveal?: VaultReveal;
  /** A detail held until its read settles: `true` once read, `false` once it failed or was refused. */
  readonly readDetail: AccountObservation["readDetail"];
  /** Our own write changed a sampled detail: it is read again. */
  readonly revalidate: AccountObservation["revalidate"];
  /** The person's "try again" on one detail. */
  readonly retryDetail: AccountObservation["retryDetail"];
  /** The person's again on an HQ detail, read whole: whether a read begun after it answered. */
  readonly readAfresh: AccountObservation["readAfresh"];
  /** Asks HQ what lies between two commits, while a surface shows it. */
  readonly compare: AccountObservation["compare"];
  /** A design's room in the organization's HQ (`useDesignRoom`); absent where no HQ is reached. */
  readonly room?: AccountObservation["room"];
}

/** The mounted account's data; a test mounts its own account's here. */
export const AccountDataContext = createContext<AccountData | null>(null);

/**
 * The account's store, for the hosts that run its adapters (`ZeropsAccountEnvironmentProvider`'s Mate adapter):
 * never a screen's — screens read projections.
 */
export const AccountStoreContext = createContext<AccountStore | null>(null);

export function useAccountData(): AccountData {
  const value = useContext(AccountDataContext);
  if (value === null) throw new Error("useAccountData must be used inside ZeropsAccountData.");
  return value;
}

/** The account's store for an adapter's host; `null` outside an account. */
export function useAccountStoreForAdapters(): AccountStore | null {
  return useContext(AccountStoreContext);
}

/** The account's data layer; `null` outside an account (a test). */
export function useAccountDataOptional(): AccountData | null {
  return useContext(AccountDataContext);
}

/** The organization the account observes now; `null` outside an account or before one is chosen. */
export function useAccountOrgId(): string | null {
  return useAccountDataOptional()?.orgId ?? null;
}

const NOTHING_DEMANDED = Atom.make<ReadonlyArray<DetailDemand>>([]);

/**
 * What one projection derives for a key, or `fallback`'s value outside an account or without a
 * key. The store keeps one atom per projection and key, so asking again each render is free. The
 * details the projection declares it reads (`Projection.demand`) are held while the caller is
 * drawn with the key, following what it names as its reads change.
 */
export function useProjection<Key, Value>(
  projection: Projection<Key, Value>,
  key: Key | null,
  fallback: Atom.Atom<Value>,
): Value {
  const account = useAccountDataOptional();
  const data = account?.data;
  const demandDetail = account?.demandDetail;
  const demanded = useAtomValue(
    data === undefined || key === null || projection.demand === undefined
      ? NOTHING_DEMANDED
      : data.project(demandOf(projection), key),
  );
  const demands = demanded.length === 0 ? "" : JSON.stringify(demanded);
  useEffect(() => {
    if (demandDetail === undefined || demands === "") return;
    const releases = (JSON.parse(demands) as ReadonlyArray<DetailDemand>).map(demandDetail);
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, demands]);
  return useAtomValue(
    data === undefined || key === null ? fallback : data.project(projection, key),
  );
}

const UNREAD_SERVICES = Atom.make(NOT_READ_SERVICES);

/** One project's services, as the organization's services listing holds them. */
export function useProjectServices(projectId: string | null | undefined): ProjectServices {
  return useAtomValue(projectId == null ? UNREAD_SERVICES : projectServicesAtom(projectId));
}

/** Each listed project's services, as the organization's services listing holds them, by id. */
export function useProjectsServices(
  projectIds: ReadonlyArray<string>,
): Readonly<Record<string, ProjectServices>> {
  return useAtomValue(projectsServicesAtom(projectIds.join(",")));
}

const projectsServiceValues = Atom.family((key: string) =>
  Atom.make((get): Readonly<Record<string, ProjectServices["services"]>> => {
    const held = !key.startsWith("shown:");
    const ids = held ? key : key.slice("shown:".length);
    const read = get(held ? projectsServicesAtom(ids) : shownProjectsServicesAtom(ids));
    return Object.fromEntries(Object.entries(read).map(([id, { services }]) => [id, services]));
  }).pipe(Atom.withEquality(sameValue)),
);

/**
 * Service contents for drawings that do not display the listing's freshness; `held` false for a
 * surface drawing many applications, whose stops' services the menu's one listing holds.
 */
export function useProjectsServiceValues(projectIds: ReadonlyArray<string>, held = true) {
  return useAtomValue(projectsServiceValues(`${held ? "" : "shown:"}${projectIds.join(",")}`));
}

/**
 * A screen where the person decides from a sampled detail — who a new project's access lists — reads
 * it again as it opens: a sampled detail is read once a session and held while any screen draws
 * it, so the one held all along can predate whoever joined since (another tab's invitation). Once
 * per opening; what was known stands while it is read.
 */
export function useDetailReadAsOpened(
  family: DetailDemand["family"],
  ownerId: string | null,
): void {
  const revalidate = useAccountDataOptional()?.revalidate;
  useEffect(() => {
    if (revalidate === undefined || ownerId === null) return;
    revalidate({ family, ownerId });
  }, [family, ownerId, revalidate]);
}

/**
 * Holds a detail for an owner while the caller is drawn with one: one of a family's detail
 * listings, or with no `listing` a detail family's own scope; a list of families (a constant,
 * held as long as the caller) holds each family's own scope.
 */
export function useDetailDemand(
  family: DetailDemand["family"] | ReadonlyArray<DetailDemand["family"]>,
  listing: string | undefined,
  ownerId: string | null,
): void {
  const demandDetail = useAtomValue(accountReadsAtom)?.demandDetail;
  useEffect(() => {
    if (demandDetail === undefined || ownerId === null) return;
    const releases = (typeof family === "string" ? [family] : family).map((one) =>
      demandDetail({ family: one, ...(listing === undefined ? {} : { listing }), ownerId }),
    );
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, family, listing, ownerId]);
}
