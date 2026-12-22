/**
 * A conversation's code on its Mate's computer: which of a project's services hold a checkout,
 * the pool containers a thread leased, and the folder its code is read from.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module gitTab
 */

import { isZeropsLeaseHeld, sameZeropsLeaseGroup, type ZeropsLease } from "@t3tools/contracts";
import { leaseMayBeOf, repoOfUrl } from "@t3tools/shared/hqChanges";

import { isPoolOrSandboxServiceType, isPoolServiceType } from "./infrastructureType.ts";
import { servicePairs, type PoolPair } from "./servicePairs.ts";
import type { ZeropsTopologyService } from "./topology.ts";

/**
 * Whether a lease that names `repo` may be of the repository HQ keeps at `address`
 * (`FlowChangeRepo.url`): the same application and repository at the same HQ, read from
 * either address with its organization or without (`repoOfUrl`), but for case — or not known to be
 * another: the lease names none, the change carries no address, or the lease's is no repository
 * address of the change's HQ (a repository kept on GitHub, whose name in HQ its address does not
 * say). Only another application or repository at the change's HQ is another repository.
 */
export function leaseOfRepository(repo: string | undefined, address: string | undefined): boolean {
  return leaseMayBeOf(repo, address === undefined ? undefined : repoOfUrl(address));
}

/**
 * The repositories the Git tab lists: one per codebase, which is a runtime
 * service — minus the stage half of every dev/stage pair. A stage is where its
 * dev partner's code is deployed, built and unmounted; it never has a checkout,
 * and a row for it said "no repository yet" about something that will never
 * have one (the owner, 2026-09-17). Managed data services hold no repository
 * either. One repository per pair, whatever the number of dev services: a further dev
 * service built from the same repository shares the first one's code volume. A part migrated
 * to a dev pool lists nothing: the pool holds no checkout (its leases do), and its stage is the
 * pool's pair's stage once zcp's envelope says so (`poolPairs`), even while the tier on `main`
 * still names the retired dev service, and by its stem (`apistage` with `apipool`) while no
 * envelope is read: a Mate that is asleep or signed out lists no stage of a pool as a checkout.
 */
export function gitCheckoutHostnames(
  services: ReadonlyArray<Pick<ZeropsTopologyService, "hostname" | "group"> & { type?: string }>,
  tier?: string,
  /** The pairs the thread's last envelope keys by a dev pool (`poolPairsIn`). */
  poolPairs?: ReadonlyArray<PoolPair>,
): ReadonlyArray<string> {
  const { devOf, sharesCodeWith } = servicePairs({
    services,
    tier,
    poolPairs,
    pools: poolHostnames(services),
  });
  return services
    .filter(
      (service) =>
        service.group === "runtimes" &&
        // A pool or a Box holds no codebase, whatever group a caller's read gave it.
        (service.type === undefined || !isPoolOrSandboxServiceType(service.type)) &&
        !devOf.has(service.hostname) &&
        !sharesCodeWith.has(service.hostname),
    )
    .map((service) => service.hostname);
}

/** The dev pools among a project's services, by hostname. */
function poolHostnames(
  services: ReadonlyArray<Pick<ZeropsTopologyService, "hostname"> & { type?: string }>,
): ReadonlyArray<string> {
  return services.flatMap((service) =>
    service.type !== undefined && isPoolServiceType(service.type) ? [service.hostname] : [],
  );
}

/** The pool container a thread's agent leased, as a checkout reads it (`ThreadLease`). */
export interface CheckoutLease {
  /** `<pool>-<number>`: zcp mounts the container at `/var/www/<alias>`. */
  readonly alias: string;
  readonly pool: string;
  /** The branch zcp checked out there; null for none. */
  readonly branch: string | null;
  /** The repository its group is keyed by beside the branch (zcp's `repo`); none where zcp named none. */
  readonly repo?: string | undefined;
  readonly acquiredAt?: string | undefined;
  readonly start?: ZeropsLease["start"];
}

/** The conversation's bindings, with starting versions from the last read of the same holdings. */
export function threadLeases(
  leases: ReadonlyArray<CheckoutLease> | undefined,
  read:
    | ReadonlyArray<
        Pick<ZeropsLease, "alias" | "acquiredAt" | "branch" | "state" | "repo" | "start">
      >
    | undefined,
): ReadonlyArray<CheckoutLease> {
  return (leases ?? []).map((lease) => {
    const observed = read?.find(
      (other) =>
        other.alias === lease.alias &&
        other.acquiredAt === lease.acquiredAt &&
        isZeropsLeaseHeld(other.state) &&
        sameZeropsLeaseGroup(lease, other),
    );
    return observed?.start === undefined ? lease : { ...lease, start: observed.start };
  });
}

/**
 * The checkouts a thread reads: the ones its leases mount (`threadLeases`), alone, once its agent
 * leased a pool container — the thread works there and nowhere else, and a lease is never a
 * service its topology lists; with no lease, the Mate's own (`gitCheckoutHostnames`),
 * `undefined`/`null` while unread. A thread bound to no lease so never reads another thread's lease.
 */
export function threadCheckoutHostnames<Unread extends null | undefined>(
  checkouts: ReadonlyArray<string> | Unread,
  leases: ReadonlyArray<CheckoutLease>,
): ReadonlyArray<string> | Unread {
  return leases.length === 0 ? checkouts : leases.map(({ alias }) => alias);
}

/**
 * What a checkout is called: its hostname, or — for one of the thread's leases, whose alias says
 * only which container of the pool it is — `<pool> · <branch>`, the alias with no branch.
 */
export function checkoutLabel(hostname: string, leases: ReadonlyArray<CheckoutLease>): string {
  const lease = leases.find(({ alias }) => alias === hostname);
  if (lease === undefined) return hostname;
  return lease.branch === null ? lease.alias : `${lease.pool} · ${lease.branch}`;
}

export const ZEROPS_WORKSPACE_ROOT = "/var/www";
export const checkoutPathFor = (hostname: string): string => `${ZEROPS_WORKSPACE_ROOT}/${hostname}`;

export function conversationCodeFolder(input: {
  readonly workspaceRoot: string;
  readonly leases?: ReadonlyArray<Pick<CheckoutLease, "alias">> | undefined;
  readonly worktreePath: string | null;
}): string {
  const [soleLease, anotherLease] = input.leases ?? [];
  if (soleLease !== undefined && anotherLease === undefined)
    return checkoutPathFor(soleLease.alias);
  return input.worktreePath ?? input.workspaceRoot;
}
