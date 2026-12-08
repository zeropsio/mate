/**
 * The service map's presentation model, derived from the client-side
 * topology projection (`topology.ts`).
 *
 * Everything here is a pure function over plain values, so the rules that are
 * worth arguing about — grouping order, dev↔stage pairing, what counts as
 * live — are tested directly instead of through markup.
 *
 * What this deliberately does NOT do: infer state the topology does not
 * carry. `transient` is `projectTopology`'s own answer, and liveness is
 * `useProjectTopology`'s own signal, composed by the caller rather than by
 * this function.
 *
 * ## Row order
 *
 * Sections come first (`GROUP_ORDER`: Runtimes, Data, Infrastructure), each
 * one fixed and never derived. A dev pool is a runtime kind here, never
 * infrastructure: it is where a part of the app is developed. Rows inside a
 * section are a total order, so two reads of the same topology — whatever
 * order the backend happened to return services in — always render
 * identically:
 *
 * 1. In Runtimes, the app's parts lead, by name — each a pool or a dev with
 *    its preview folded in — then every other runtime.
 *    In Infrastructure, the control plane (`isZcpServiceType`) leads — it is
 *    not a service the user created.
 * 2. Then hostname, via `compareZeropsHostnames` (locale-aware,
 *    case-insensitive, numeric-aware: `db` < `db2` < `db10`).
 * 3. Tiebreak on `serviceId`, so two rows can never compare equal.
 *
 * A stage folded into its dev partner has no row of its own.
 */
import type {
  ZeropsDevServer,
  ZeropsLease,
  ZeropsMateCopies,
  ZeropsStandIn,
  ZeropsStateEnvelope,
} from "@t3tools/contracts";

import type { ZeropsStatPair } from "./api/service.ts";
import { threadLeases, type CheckoutLease } from "./gitTab.ts";
import type { Known } from "./knowledge/index.ts";
import { serviceDashboardUrl } from "./gui.ts";
import { isPoolServiceType } from "./infrastructureType.ts";
import { compareZeropsHostnames } from "./listingOrder.ts";
import { poolPairsIn, servicePairs, type PoolPair } from "./servicePairs.ts";
import { isZcpServiceType } from "./topology.ts";
import type {
  ZeropsScalingRange,
  ZeropsServiceScaling,
  ZeropsServiceUsage,
  ZeropsTopologyGroup,
  ZeropsTopologyService,
  ZeropsTopologyView,
  ZeropsUsageSample,
} from "./topology.ts";

/** Reading order: what the user builds, what it stores, what runs it. */
const GROUP_ORDER: ReadonlyArray<{ group: ZeropsTopologyGroup; title: string }> = [
  { group: "runtimes", title: "Runtimes" },
  { group: "data", title: "Data" },
  { group: "infrastructure", title: "Infrastructure" },
];

/**
 * One figure of a service's live strip — what the Zerops dashboard shows as
 * "1 container · Cores · RAM · Disk". `fraction` is used over limit, for the
 * thin bar under the figure; absent where there is nothing to fill.
 */
export interface ZeropsServiceMetric {
  readonly id: "containers" | "cores" | "memory" | "disk";
  readonly label: string;
  /** The allocation, as the dashboard prints it; absent while the service holds no container. */
  readonly value?: string;
  /** What is in use of it; absent on the container count. */
  readonly used?: string;
  readonly unit?: string;
  readonly fraction?: number;
  /**
   * The autoscaling envelope the figure moves in — `1 – 3`, or `stays at 1`
   * where the two ends meet — in the row's unit; absent where the platform
   * states no range.
   */
  readonly range?: string;
  /** On the cores row: `Shared` or `Dedicated`. */
  readonly cpuMode?: string;
}

/** One point of a card's graph: the allocation and what was used of it, at an hour. */
interface ZeropsTrendPoint {
  readonly at: string;
  readonly used: number;
  readonly limit: number;
}

/** The three graphs under a card's figures, oldest point first. */
export interface ZeropsServiceTrends {
  readonly cores: ReadonlyArray<ZeropsTrendPoint>;
  readonly memory: ReadonlyArray<ZeropsTrendPoint>;
  readonly disk: ReadonlyArray<ZeropsTrendPoint>;
}

/** What a row is to the app: one of its parts (a dev pool or a dev service, its preview folded in), or any other service. */
export type ZeropsServiceRowKind = "part" | "service";

export interface ZeropsServiceRow {
  /** Infrastructure also contains platform services that do not host a Mate. */
  readonly isControlPlane: boolean;
  readonly kind: ZeropsServiceRowKind;
  readonly service: ZeropsTopologyService;
  /** The platform's status token as a word: `READY_TO_DEPLOY` reads as `Ready to deploy`. */
  readonly statusLabel: string;
  /** Whether the card says `statusLabel` beside its dot (`serviceStatusNeedsWord`). */
  readonly statusNeedsWord: boolean;
  /** `type` without its OS prefix: `ubuntu/nodejs@22` reads as `nodejs@22`. */
  readonly typeLabel: string;
  /**
   * What the service is, as the card's name line says it beside the port:
   * the platform's name and the major version, `Node.js 22`; the raw type
   * where the platform gave no name. Absent on the control plane, whose
   * name already says what it is.
   */
  readonly typeShort?: string;
  /** The service's declared ports after its name, `:80` or `:80, :443`. */
  readonly portLabel?: string;
  /** The service's own page in the Zerops dashboard. */
  readonly dashboardUrl: string;
  /** The live figures; empty until the first current-stats read, or for a service holding no container. */
  readonly metrics: ReadonlyArray<ZeropsServiceMetric>;
  /** Cores, RAM and disk over the last day; absent until the history read answers. */
  readonly trends?: ZeropsServiceTrends;
}

export interface ZeropsServiceMapGroup {
  readonly group: ZeropsTopologyGroup;
  readonly title: string;
  readonly rows: ReadonlyArray<ZeropsServiceRow>;
}

export interface ZeropsServiceMapView {
  readonly groups: ReadonlyArray<ZeropsServiceMapGroup>;
  readonly project: ZeropsTopologyView["project"];
  readonly isEmpty: boolean;
  readonly warnings: ReadonlyArray<string>;
  /** Whether a usage read has answered — until then a client reserves the strip's space. */
  readonly usageRead: boolean;
}

/** `ubuntu/nodejs@22` → `nodejs@22`; a type with no OS prefix is unchanged. */
export function zeropsTypeLabel(type: string): string {
  const slash = type.indexOf("/");
  return slash < 0 ? type : type.slice(slash + 1);
}

/**
 * A running, settled status is chrome; anything else is the interesting
 * case. Failure words are matched loosely on purpose — the platform's
 * vocabulary grows (`REPAIR_FAILED`, `CONTAINER_FAILED`, `ACTION_FAILED`)
 * and a status this build has not seen should still read as bad news rather
 * than as normal. `muted` is settled but not running: a stopped service, or
 * a runtime that has nothing deployed yet — never a green dot.
 */
export type ZeropsServiceTone = "error" | "warning" | "outline" | "muted";

const NOT_RUNNING_STATUSES: ReadonlySet<string> = new Set([
  "STOPPED",
  "READY_TO_DEPLOY",
  "DELETED",
]);

const SERVICE_STATUS_PREFIX = "SERVICE_";

export function serviceStatusTone(service: ZeropsTopologyService): ZeropsServiceTone {
  if (/FAIL/u.test(service.status)) {
    return "error";
  }
  if (service.transient) {
    return "warning";
  }
  const normalized = service.status.startsWith(SERVICE_STATUS_PREFIX)
    ? service.status.slice(SERVICE_STATUS_PREFIX.length)
    : service.status;
  return NOT_RUNNING_STATUSES.has(normalized) ? "muted" : "outline";
}

/**
 * Whether a service's card says its state in words. A running service leaves it to its green
 * dot (the word stays its accessible name); a stopped, failed, busy or unfamiliar one says it,
 * since that state needs saying.
 */
export function serviceStatusNeedsWord(service: ZeropsTopologyService): boolean {
  const normalized = service.status.startsWith(SERVICE_STATUS_PREFIX)
    ? service.status.slice(SERVICE_STATUS_PREFIX.length)
    : service.status;
  return !(serviceStatusTone(service) === "outline" && normalized === "ACTIVE");
}

const withKey = <K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> =>
  value === undefined ? {} : ({ [key]: value } as Record<K, V>);

/** `READY_TO_DEPLOY` → `Ready to deploy`; a token the client has never seen still reads as words. */
export function zeropsStatusWord(status: string): string {
  const words = status.trim().replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A pool's kind, where a dev service says what it runs. */
const POOL_TYPE_SHORT = "dev pool";

/** Where in Runtimes a row sits: the parts, then every other runtime. */
const KIND_ORDER: Readonly<Record<ZeropsServiceRowKind, number>> = {
  part: 0,
  service: 1,
};

/** `:80`, or `:80, :443` — the ports the service declares after its name, ascending. */
function zeropsPortLabel(service: ZeropsTopologyService): string | undefined {
  if (service.ports.length === 0) return undefined;
  return service.ports
    .map((port) => port.port)
    .sort((left, right) => left - right)
    .map((port) => `:${port}`)
    .join(", ");
}

/**
 * A figure the way the dashboard prints it: whole numbers stay whole, the
 * rest keep two decimals with trailing zeros dropped (`2.625` → `2.63`,
 * `0.5` → `0.5`).
 */
export function formatAmount(value: number): string {
  return Number(value.toFixed(2)).toString();
}

const EN_DASH = "\u2013";

/** `1 – 3`, or `stays at 1` where nothing scales. */
export function formatRange(range: ZeropsScalingRange): string {
  return range.min === range.max
    ? `stays at ${formatAmount(range.min)}`
    : `${formatAmount(range.min)} ${EN_DASH} ${formatAmount(range.max)}`;
}

const withRange = (range: ZeropsScalingRange | undefined) =>
  range === undefined ? {} : { range: formatRange(range) };

const CPU_MODE_WORDS: Record<string, string> = { SHARED: "Shared", DEDICATED: "Dedicated" };

const withCpuMode = (mode: string | undefined) =>
  mode === undefined ? {} : { cpuMode: CPU_MODE_WORDS[mode] ?? mode };

/** A Mate's zcp service, as d_899b1717 names it: the hostname and the type only point there. */
export const MATE_COMPUTER = "Mate computer";

const containers = (count: number) =>
  `${String(count)} ${count === 1 ? "container" : "containers"}`;

/**
 * How a service scales, from its autoscaling envelope (`currentAutoscaling`): the containers it
 * runs of the range it may run ("3 of 0–3"), a managed HA service's count ("HA · 3"), its count
 * alone where the range does not move or the platform states none; none before either is read.
 */
export function serviceScaling(
  service: Pick<ZeropsTopologyService, "usage" | "scaling" | "mode">,
): string | undefined {
  const range = service.scaling?.containers;
  const running = service.usage?.containers;
  if (service.mode === "HA" && running !== undefined) return `HA \u00b7 ${String(running)}`;
  if (range === undefined) return running === undefined ? undefined : containers(running);
  if (range.min === range.max) return containers(running ?? range.max);
  const span = `${formatAmount(range.min)}${EN_DASH}${formatAmount(range.max)}`;
  return running === undefined ? `${span} containers` : `${String(running)} of ${span}`;
}

/**
 * The name line's word for what a service is: the platform's name and the
 * major version — `Node.js 22`, `PostgreSQL 16`, `Valkey 7.2` — or the bare
 * type where the platform gave no name.
 */
export function zeropsTypeShort(service: Pick<ZeropsTopologyService, "type" | "typeName">): string {
  const label = zeropsTypeLabel(service.type);
  if (service.typeName === undefined) return label;
  const at = label.lastIndexOf("@");
  return at < 0 ? service.typeName : `${service.typeName} ${label.slice(at + 1)}`;
}

const fractionOf = (used: number, limit: number): number | undefined =>
  limit > 0 ? Math.min(1, Math.max(0, used / limit)) : undefined;

const withFraction = (used: number, limit: number) => {
  const fraction = fractionOf(used, limit);
  return fraction === undefined ? {} : { fraction };
};

/**
 * The live strip from a service's usage: the containers it runs, and the
 * cores, RAM and disk they hold. The figure is the allocation (`limit`), as
 * the dashboard shows it; how much of it is in use rides as `fraction`.
 */
export function zeropsServiceMetrics(
  usage: ZeropsServiceUsage | undefined,
  scaling?: ZeropsServiceScaling,
): ReadonlyArray<ZeropsServiceMetric> {
  if (usage === undefined && scaling === undefined) return [];
  const held = (pair: ZeropsStatPair | undefined) =>
    pair === undefined
      ? {}
      : {
          value: formatAmount(pair.limit),
          used: formatAmount(pair.used),
          ...withFraction(pair.used, pair.limit),
        };
  return [
    {
      id: "containers",
      label: usage?.containers === 1 ? "container" : "containers",
      ...(usage === undefined ? {} : { value: String(usage.containers) }),
      ...withRange(scaling?.containers),
    },
    {
      id: "cores",
      label: "Cores",
      ...held(usage?.cores),
      ...withRange(scaling?.cores),
      ...withCpuMode(scaling?.cpuMode),
    },
    {
      id: "memory",
      label: "RAM",
      ...held(usage?.memoryGb),
      unit: "GB",
      ...withRange(scaling?.memoryGb),
    },
    {
      id: "disk",
      label: "Disk",
      ...held(usage?.diskGb),
      unit: "GB",
      ...withRange(scaling?.diskGb),
    },
  ];
}

/** The graphs' series: each resource held and used, hour by hour; nothing until the history answers. */
export function zeropsUsageTrends(
  history: ReadonlyArray<ZeropsUsageSample> | undefined,
): ZeropsServiceTrends | undefined {
  if (history === undefined) return undefined;
  const series = (pick: (sample: ZeropsUsageSample) => ZeropsStatPair) =>
    history.map((sample) => ({
      at: sample.at,
      used: pick(sample).used,
      limit: pick(sample).limit,
    }));
  return {
    cores: series((sample) => sample.cores),
    memory: series((sample) => sample.memoryGb),
    disk: series((sample) => sample.diskGb),
  };
}

/** What zcp holds a dev service in place for, as its snapshot says; none while the lifecycle is not known. */
export const standInOf = (
  hostname: string,
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ZeropsStandIn | undefined =>
  lifecycle?.state === "known"
    ? lifecycle.value.services?.find((entry) => entry.hostname === hostname)?.standIn
    : undefined;

/**
 * The services a known Mate copy feed marks as a repository's stand-in (`standIn`), by
 * hostname; none while it is not known.
 */
export const standInsOf = (
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ReadonlyArray<string> =>
  lifecycle?.state === "known"
    ? (lifecycle.value.services ?? []).flatMap((entry) =>
        entry.standIn === undefined ? [] : [entry.hostname],
      )
    : [];

/** The dev servers zcp last read on a service; none while the lifecycle is not known. */
export const devServersOf = (
  hostname: string,
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ReadonlyArray<ZeropsDevServer> | undefined =>
  lifecycle?.state === "known"
    ? (lifecycle.value.devServices?.find((entry) => entry.hostname === hostname)?.devServers ??
      lifecycle.value.services?.find((entry) => entry.hostname === hostname)?.devServers)
    : undefined;

/**
 * The Mate's leases as zcp last read them; `undefined` while unread, never none.
 */
export const lifecycleLeases = (
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ReadonlyArray<ZeropsLease> | undefined =>
  lifecycle?.state === "known" ? lifecycle.value.leases : undefined;

export const threadLeasesOf = (
  leases: ReadonlyArray<CheckoutLease> | undefined,
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ReadonlyArray<CheckoutLease> =>
  threadLeases(leases, lifecycle?.state === "known" ? lifecycle.value.leases : undefined);

/**
 * The pairs a known Mate copy feed keys by a dev pool (`poolPairsIn`), stale or not; none
 * while it is not known.
 */
export const poolPairsOf = (
  lifecycle: Known<ZeropsMateCopies> | undefined,
): ReadonlyArray<PoolPair> =>
  lifecycle?.state === "known" ? poolPairsIn(lifecycle.value.services ?? []) : [];

/** The copy observations consumed together by Sites and Review. */
export const mateCopiesRead = (copies: Known<ZeropsMateCopies>) => ({
  copies,
  leases: lifecycleLeases(copies),
  poolPairs: poolPairsOf(copies),
  standIns: standInsOf(copies),
});

/** A classic copy's last branch observation. */
export const classicCopyBranch = (hostname: string, copies: Known<ZeropsMateCopies> | undefined) =>
  copies?.state === "known"
    ? copies.value.devServices?.find((copy) => copy.hostname === hostname)?.branch
    : undefined;

/** The dev servers one envelope read on a lease, by alias; none when it did not read them. */
export const leaseDevServersIn = (
  alias: string,
  envelope: Pick<ZeropsStateEnvelope, "leases"> | undefined,
): ReadonlyArray<ZeropsDevServer> | undefined =>
  envelope?.leases?.find((lease) => lease.alias === alias)?.devServers;

/**
 * One service as a row of its own, whatever pairs it: the map folds a preview under its dev
 * partner, while a Mate's own project lists each of its services (Places › Dev).
 */
export function zeropsServiceRow(
  entry: ZeropsTopologyService,
  kind: ZeropsServiceRowKind,
): ZeropsServiceRow {
  const isPool = isPoolServiceType(entry.type);
  // A pool's ports are its slots', balanced over every container: nobody's workspace.
  const portLabel = isPool ? undefined : zeropsPortLabel(entry);
  const isControlPlane = isZcpServiceType(entry.type);
  return {
    isControlPlane,
    kind,
    service: entry,
    statusLabel: zeropsStatusWord(entry.status),
    statusNeedsWord: serviceStatusNeedsWord(entry),
    typeLabel: zeropsTypeLabel(entry.type),
    ...(isControlPlane ? {} : { typeShort: isPool ? POOL_TYPE_SHORT : zeropsTypeShort(entry) }),
    ...(isControlPlane || portLabel === undefined ? {} : { portLabel }),
    dashboardUrl: serviceDashboardUrl(entry.serviceId),
    metrics: zeropsServiceMetrics(entry.usage, entry.scaling),
    ...withKey("trends", zeropsUsageTrends(entry.history)),
  };
}

/**
 * The map to render, or undefined when there is nothing to render at all —
 * `useProjectTopology` has not produced a view yet (no session, no resolved
 * project, or the first read still in flight).
 */
export function buildZeropsServiceMap(
  topology: ZeropsTopologyView | undefined,
): ZeropsServiceMapView | undefined {
  if (topology === undefined) {
    return undefined;
  }

  // A preview folds into its dev partner, which reads as a part, and gets no row of its own: it
  // holds no checkout — it is where its dev partner's code is deployed, built, unmounted. A part
  // folds one stage, so each stage of a pair of several stands on its own rather than be hidden.
  const pools = topology.services
    .filter((entry) => isPoolServiceType(entry.type))
    .map((entry) => entry.hostname);
  const { pairs } = servicePairs({ services: topology.services, poolPairs: [], pools });
  const stageOf = new Map(
    pairs.flatMap(({ dev, previews: [only, ...more] }) =>
      only === undefined || more.length > 0 ? [] : [[dev, only.hostname] as const],
    ),
  );
  const folded = new Set(stageOf.values());

  // A part of the app: a dev pool, or a dev service with the stage folded under it. It goes by
  // its real hostname, as every other service does.
  const isPart = (entry: ZeropsTopologyService): boolean =>
    isPoolServiceType(entry.type) || stageOf.has(entry.hostname);
  const rowOf = (entry: ZeropsTopologyService): ZeropsServiceRow =>
    zeropsServiceRow(entry, isPart(entry) ? "part" : "service");

  // A dev pool is a runtime kind: it reads with the app's parts, never as infrastructure.
  const groupOf = (entry: ZeropsTopologyService): ZeropsTopologyGroup =>
    isPoolServiceType(entry.type) ? "runtimes" : entry.group;

  const groups = GROUP_ORDER.map(({ group, title }) => ({
    group,
    title,
    rows: topology.services
      .filter((entry) => groupOf(entry) === group && !folded.has(entry.hostname))
      .map(rowOf)
      // Total order within a section: the parts lead Runtimes; the control plane leads Infrastructure (it is not a service the user created); then
      // hostname, locale-aware/case-insensitive/numeric-aware (`compareZeropsHostnames` — `db` <
      // `db2` < `db10`), tiebroken by `serviceId` so two services can never tie.
      .sort(
        (left, right) =>
          KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
          Number(right.isControlPlane) - Number(left.isControlPlane) ||
          compareZeropsHostnames(left.service.hostname, right.service.hostname) ||
          left.service.serviceId.localeCompare(right.service.serviceId),
      ),
  })).filter((group) => group.rows.length > 0);

  return {
    groups,
    project: topology.project,
    isEmpty: topology.services.length === 0,
    warnings: topology.warnings,
    usageRead: topology.usageRead,
  };
}
