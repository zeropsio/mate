/**
 * One project's resources as its open panel shows them: what each service holds and uses now,
 * summed over the containers that run, and every service's last day by the hour. Read only while
 * a screen demands the project's `usage` and `usageHistory` details.
 *
 * @module data/projections/usage
 */
import type { ZeropsServiceUsage } from "../../zerops/topology.ts";
import { usageScope, type ContainerUsage, type StatPair } from "../families/usage.ts";
import { usageHistoryScope, type UsageBucket } from "../families/usageHistory.ts";
import type { PublicRead, ScopeKey } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";

/** The organization whose link observes it, and whose resources (`usageOwnerOf`). */
interface UsageKey {
  readonly orgId: string;
  readonly owner: string;
}

export interface ProjectUsage {
  /** Whether the current use answered at all: until it has, a service without use is unread. */
  readonly read: boolean;
  /**
   * Each service's use, by service id. A service is absent while no container of it runs, or
   * while one of its containers leaves a figure unsaid.
   */
  readonly byService: Readonly<Record<string, ZeropsServiceUsage>>;
  /** Every service's hours, oldest first. */
  readonly history: ReadonlyArray<UsageBucket>;
  /** Why the use or the hours are not read now: the fault of a read refused or catching up. */
  readonly failure: string | undefined;
}

/**
 * A scope's members' values, or `null` while one listed member is not read: a sum over part of
 * them would read as less use than there is.
 */
function membersOf<F extends "usage" | "usageHistory">(
  read: ProjectionReads,
  family: F,
  scope: ScopeKey,
) {
  const facts = read.members(scope).ids.map((id) => read.fact(family, id));
  return facts.every(isKnown) ? facts.map((fact) => fact.value) : null;
}

const isKnown = <T>(fact: PublicRead<T>): fact is Extract<PublicRead<T>, { kind: "known" }> =>
  fact.kind === "known";

const add = (total: StatPair | null, pair: StatPair | null): StatPair | null =>
  total === null || pair === null
    ? null
    : { used: total.used + pair.used, limit: total.limit + pair.limit };

/** A container's cores: dedicated (`cpu`) and shared (`vCpu`) together; unknown if it says neither. */
const coresOf = (container: ContainerUsage): StatPair | null =>
  container.cpu === null && container.vCpu === null
    ? null
    : add(container.cpu ?? { used: 0, limit: 0 }, container.vCpu ?? { used: 0, limit: 0 });

const NONE: StatPair = { used: 0, limit: 0 };

function usageByService(containers: ReadonlyArray<ContainerUsage>) {
  const sums = new Map<
    string,
    {
      containers: number;
      cores: StatPair | null;
      memoryGb: StatPair | null;
      diskGb: StatPair | null;
    }
  >();
  for (const container of containers) {
    const sum = sums.get(container.serviceId) ?? {
      containers: 0,
      cores: NONE,
      memoryGb: NONE,
      diskGb: NONE,
    };
    sums.set(container.serviceId, {
      containers: sum.containers + 1,
      cores: add(sum.cores, coresOf(container)),
      memoryGb: add(sum.memoryGb, container.ramGBytes),
      diskGb: add(sum.diskGb, container.diskGBytes),
    });
  }
  const byService: Record<string, ZeropsServiceUsage> = {};
  for (const [serviceId, { containers: count, cores, memoryGb, diskGb }] of sums)
    if (cores !== null && memoryGb !== null && diskGb !== null)
      byService[serviceId] = { containers: count, cores, memoryGb, diskGb };
  return byService;
}

function failureOf(read: ProjectionReads, scope: ScopeKey) {
  const { phase, fault } = read.stream(scope);
  return phase === "refused" || phase === "recovering" ? fault?.message : undefined;
}

export const projectUsage: Projection<UsageKey, ProjectUsage> = {
  name: "projectUsage",
  keyOf: ({ orgId, owner }) => `${orgId}/${owner}`,
  derive: (read, { orgId, owner }) => {
    const usage = usageScope(orgId, owner);
    const hours = usageHistoryScope(orgId, owner);
    const failure = failureOf(read, usage) ?? failureOf(read, hours);
    const containers = membersOf(read, "usage", usage);
    const buckets = membersOf(read, "usageHistory", hours);
    // A listed member not read yet leaves the whole use unread: part of it would read as less.
    if (read.coverage(usage) === "unknown" || containers === null || buckets === null)
      return { read: false, byService: {}, history: [], failure };
    return {
      read: true,
      byService: usageByService(containers),
      // Corrections arrive out of order; a chart's points stay chronological.
      history: buckets.sort((left, right) => Date.parse(left.from) - Date.parse(right.from)),
      failure,
    };
  },
  equals: sameValue,
};
