/**
 * One project's vault as its surface reads it (`vaultModel.ts`): Shared and each runtime and
 * managed service's values, who reads each at run, each runtime's deployed run entries and where
 * their references resolve, what is not live yet, and — in a Mate's project — the Mate's own
 * vault, the values of its container. Read only while a screen demands the
 * project's `projectVariables` and `serviceVariable` details — and its process `history`, which
 * says when each service last started and when the project last deployed.
 *
 * @module data/projections/vault
 */
import { bareStatus, serviceStands } from "../../zerops/platformStatus.ts";
import { isZcpService, mateContainerOf } from "../../zerops/containerAddress.ts";
import { isManagedDataService, isRuntimeService } from "../../zerops/topology.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { historyScope } from "../families/process.ts";
import { projectVariablesScope, type VariableRow } from "../families/projectVariables.ts";
import { serviceVariablesScope, type ServiceVariableValue } from "../families/serviceVariables.ts";
import type { ServiceValue } from "../../zerops/projectServices.ts";
import { linkKeys, type LinkKey, type ScopeKey } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { platformCapabilities, platformMembership } from "./platformCapabilities.ts";
import { sameValue } from "./equal.ts";
import { activeDeployments, isBuildOrDeploy } from "./processes.ts";
import { projectServicesCoverage } from "./services.ts";
import type {
  VaultNotLive,
  VaultRead,
  VaultScope,
  VaultScopeRef,
  VaultValue,
  VaultView,
  VaultWrite,
} from "./vaultModel.ts";
import {
  readerState,
  readersOf,
  refsOf,
  valueIdOf,
  type RefService,
  type RefWorld,
} from "./vaultReferences.ts";

export interface VaultKey {
  /** The organization whose link observes the project. */
  readonly orgId: string;
  readonly projectId: string;
}

/** A managed service's platform rows that say who it is, not what an app connects with. */
const isIdentityNoise = (key: string) =>
  key === "projectId" || key === "serviceId" || key.startsWith("ZEROPS_");

/**
 * The keys the Mate and its zcp own (its admin token, its git and setup keys): never a value in
 * any scope, never in a note — removing one breaks the Mate. A reference to one is the platform's.
 */
export const isMateOwned = (key: string): boolean =>
  key.startsWith("ZCP_") ||
  key.startsWith("MATE_") ||
  key.startsWith("GITEA_") ||
  key === "GIT_TOKEN";

/**
 * The names Mate and zcp write on the Mate's own container for themselves: the Mate server's
 * launch environment (`T3CODE_…`), the Cloud IDE's password and zcp's pool bearer references
 * (`<pool>_LEASE_TOKEN`). Hidden in the Mate's own vault, and only there: in Shared and in an
 * app's vault these names are ordinary. Every variable Mate or zcp writes on the container for
 * itself goes by a name under this rule or under `isMateOwned`, so a new one must too; zcp holds
 * both rules in `zeropsio/zcp:internal/ops/env_request.go` (`isVaultHidden`).
 */
const isContainerOwned = (key: string): boolean =>
  key.startsWith("T3CODE_") || key === "VSCODE_PASSWORD" || key.endsWith("_LEASE_TOKEN");

const hiddenIn = (mates: boolean, key: string): boolean =>
  isMateOwned(key) || (mates && isContainerOwned(key));

/**
 * Whether a vault never holds a name as a value: one the Mate keeps for itself anywhere, and in
 * the Mate's own vault one its container keeps too. A hidden name is in no list and no count, is
 * never added or asked for there, and a reference to it is the platform's.
 */
export const isVaultHidden = (kind: VaultScope["kind"], key: string): boolean =>
  hiddenIn(kind === "mate", key);

const isUser = (row: { readonly type: string }) => row.type === "USER";
const isSystem = (row: { readonly type: string }) => row.type === "SYSTEM";

const after = (left: string | null, right: string | null): boolean =>
  left !== null && right !== null && Date.parse(left) > Date.parse(right);

const newest = (left: string | null, right: string | undefined): string | null =>
  right === undefined || (left !== null && !after(right, left)) ? left : right;

/**
 * When each service last started, and the project's newest deploy: from its finished processes,
 * and from each service's active version's activation (a deploy the newest hundred processes may
 * have lost), the newest of the two.
 */
function startsOf(read: ProjectionReads, projectId: string, services: ReadonlyArray<ServiceValue>) {
  const startedAt = new Map<string, string>();
  let deployedAt: string | null = null;
  for (const service of services) {
    const activated = service.activeAppVersion?.activationDate ?? undefined;
    if (activated === undefined) continue;
    startedAt.set(service.id, activated);
    deployedAt = newest(deployedAt, activated);
  }
  for (const id of read.index("project", projectId)) {
    const fact = read.fact("process", id);
    if (fact.kind !== "known") continue;
    const process = fact.value;
    if (process.status !== "FINISHED") continue;
    const deploys = isBuildOrDeploy(process);
    if (!deploys && process.actionName !== "stack.restart" && process.actionName !== "stack.start")
      continue;
    if (deploys) deployedAt = newest(deployedAt, process.finished);
    // A restart's containers boot while it runs: a value written meanwhile may have missed them, so
    // only one written before it began is live.
    const ran = deploys ? process.finished : (process.started ?? process.finished);
    for (const serviceId of process.serviceStackIds) {
      const at = newest(startedAt.get(serviceId) ?? null, ran);
      if (at !== null) startedAt.set(serviceId, at);
    }
  }
  return { startedAt, deployedAt };
}

type ServiceKind = RefService["kind"];

const kindOf = (service: ServiceValue): ServiceKind =>
  isZcpService(service)
    ? "other"
    : isRuntimeService(service)
      ? "runtime"
      : isManagedDataService(service)
        ? "managed"
        : "other";

interface Held {
  readonly id: string;
  readonly row: ServiceVariableValue;
}

/**
 * A service's rows, sorted into what references and the surface see. `mates`: the Mate's own
 * container, whose own machinery is hidden as well.
 */
function sortRows(kind: ServiceKind, rows: ReadonlyArray<Held>, mates: boolean) {
  const system = new Set<string>();
  const entries = new Map<string, string>();
  const values: Held[] = [];
  for (const held of rows) {
    const { row } = held;
    if (hiddenIn(mates, row.key)) {
      system.add(row.key);
      continue;
    }
    if (kind === "managed") {
      if (isSystem(row) && isIdentityNoise(row.key)) system.add(row.key);
      else values.push(held);
      continue;
    }
    if (isSystem(row)) system.add(row.key);
    else if (isUser(row) && row.editable) values.push(held);
    else if (isUser(row)) entries.set(row.key, row.value ?? "");
  }
  return { system, entries, values };
}

/** The service's type and version without the OS the platform may prefix (`ubuntu/nodejs@22`). */
const typeOf = (service: ServiceValue): string | null => {
  const type = service.base;
  return type == null ? null : type.slice(type.indexOf("/") + 1);
};

const byKey = <T extends { readonly key: string }>(left: T, right: T) =>
  left.key.localeCompare(right.key);

/** Phases in which what the vault shows is not being kept current: its read failed or was refused. */
const FAILING: ReadonlySet<string> = new Set(["refused", "recovering", "stale"]);
const failing = (read: ProjectionReads, key: ScopeKey | LinkKey) => FAILING.has(read.phase(key));

const NO_ROWS: ReadonlyArray<VariableRow> = [];

/**
 * The project's shared values: read, said gone (none), or not answered now. An unread or withheld
 * project's values keep the vault unread or failed, so an absence never reads as none.
 */
function sharedRowsOf(
  read: ProjectionReads,
  { orgId, projectId }: VaultKey,
):
  | { readonly rows: ReadonlyArray<VariableRow>; readonly complete: boolean }
  | "deleted"
  | "unknown"
  | "withheld" {
  const fact = read.fact("projectVariables", projectId);
  switch (fact.kind) {
    case "known":
      return {
        rows: fact.value.rows,
        complete:
          fact.value.complete &&
          read.coverage(projectVariablesScope(orgId, projectId)) === "complete",
      };
    case "deleted":
    case "unknown":
    case "withheld":
      return fact.kind;
  }
}

function serviceRowsOf(read: ProjectionReads, scope: ScopeKey) {
  const listing = read.members(scope);
  // A denial takes the row out of the membership as well as withholding its value.
  let complete =
    listing.coverage === "complete" &&
    listing.unverified.length === 0 &&
    !listing.excluded.some((id) => read.fact("serviceVariable", id).kind === "withheld");
  const rowsByService = new Map<string, Held[]>();
  for (const id of listing.ids) {
    const fact = read.fact("serviceVariable", id);
    if (fact.kind !== "known") {
      complete = false;
      continue;
    }
    const list = rowsByService.get(fact.value.serviceId) ?? [];
    list.push({ id, row: fact.value });
    rowsByService.set(fact.value.serviceId, list);
  }
  return { rowsByService, complete };
}

/** A listed row proves presence. Only a complete list can prove absence. */
function lookup<T extends { readonly key: string; readonly id: string }>(
  rows: ReadonlyArray<T>,
  target: { readonly key: string } | { readonly id: string },
  complete: boolean,
): T | null | "unknown" {
  const row =
    "id" in target
      ? rows.find((each) => each.id === target.id)
      : rows.find((each) => each.key.toUpperCase() === target.key.toUpperCase());
  return row ?? (complete ? null : "unknown");
}

/** A write reads the platform rows, including ones the editor does not show. */
export function vaultWriteRow(
  read: ProjectionReads,
  intent: VaultKey & { readonly scope: VaultScopeRef; readonly write: VaultWrite },
): VariableRow | null | "unknown" | "owner-deleted" {
  const { orgId, projectId, scope, write } = intent;
  const target = write.kind === "add" ? { key: write.key } : { id: write.id };
  if (scope.kind === "shared") {
    const shared = sharedRowsOf(read, intent);
    if (typeof shared === "string") return "unknown";
    return lookup(shared.rows, target, shared.complete);
  }
  if (write.kind !== "add") {
    const fact = read.fact("serviceVariable", write.id);
    if (fact.kind === "deleted") return "owner-deleted";
    if (fact.kind === "withheld") return "unknown";
  }
  const { rowsByService, complete } = serviceRowsOf(read, serviceVariablesScope(orgId, projectId));
  const rows = rowsByService.get(scope.serviceId) ?? [];
  return lookup(
    rows.map(({ id, row }) => ({ id, ...row })),
    target,
    complete,
  );
}

/**
 * One project's variables as references see them (`RefWorld`), with each service's rows sorted
 * into values, entries and what Zerops made, and how far the reads behind them answered.
 */
function vaultWorldOf(read: ProjectionReads, { orgId, projectId }: VaultKey) {
  const sharedScope = projectVariablesScope(orgId, projectId);
  const variablesScope = serviceVariablesScope(orgId, projectId);
  // The project's services place each service's values; until they are read, an app's own
  // values have nowhere to stand and the vault would read empty.
  const coverage = [
    read.coverage(sharedScope),
    read.coverage(variablesScope),
    projectServicesCoverage(read, orgId, projectId),
  ];
  const shared = sharedRowsOf(read, { orgId, projectId });
  const { rowsByService, complete: servicesComplete } = serviceRowsOf(read, variablesScope);
  const status: VaultView["status"] =
    failing(read, linkKeys.zerops(orgId)) ||
    failing(read, sharedScope) ||
    failing(read, variablesScope) ||
    shared === "withheld"
      ? "failed"
      : coverage.includes("unknown") || shared === "unknown"
        ? "unread"
        : "ready";
  // Refused is final until access changes; recovering and stale are tried again by themselves.
  const refused = [linkKeys.zerops(orgId), sharedScope, variablesScope].some(
    (key) => read.phase(key) === "refused",
  );
  // An absence proves nothing until both answers are whole: nothing is "unread" or "missing".
  const whole =
    coverage.every((each) => each === "complete") &&
    (shared === "deleted" || (typeof shared !== "string" && shared.complete)) &&
    servicesComplete;

  const sharedRows: ReadonlyArray<VariableRow> = typeof shared === "string" ? NO_ROWS : shared.rows;
  const sharedValues = sharedRows.filter((row) => isUser(row) && !isMateOwned(row.key));

  const services: Array<{
    readonly service: ServiceValue;
    readonly ref: RefService;
    readonly values: ReadonlyArray<Held>;
  }> = [];
  for (const id of read.index("serviceProject", projectId)) {
    const fact = read.fact("service", id);
    if (fact.kind !== "known" || fact.value.isSystem === true) continue;
    const kind = kindOf(fact.value);
    const { system, entries, values } = sortRows(
      kind,
      rowsByService.get(id) ?? [],
      isZcpService(fact.value),
    );
    services.push({
      service: fact.value,
      values,
      ref: {
        serviceId: id,
        hostname: fact.value.name,
        kind,
        system,
        entries,
        own: new Map(values.map(({ row }) => [row.key, row.value])),
      },
    });
  }
  services.sort((left, right) => left.ref.hostname.localeCompare(right.ref.hostname));

  const world: RefWorld = {
    shared: new Map(sharedValues.map((row) => [row.key, row.value])),
    sharedSystem: new Set(
      sharedRows.filter((row) => isSystem(row) || isMateOwned(row.key)).map((row) => row.key),
    ),
    services: services.map(({ ref }) => ref),
  };
  return { status, refused, whole, sharedValues, services, world };
}

export const vault: Projection<VaultKey, VaultView> = {
  name: "vault",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const { status, whole, sharedValues, services, world } = vaultWorldOf(read, {
      orgId,
      projectId,
    });
    const readers = readersOf(world);
    const deployments = activeDeployments(read, { orgId, projectId });
    const { startedAt, deployedAt } = startsOf(
      read,
      projectId,
      services.map(({ service }) => service),
    );
    // A start or a deploy the history has not answered yet may be newer than any known: no value
    // waits on one until it has. A value older than a known start is live whatever it answers.
    const historyRead = read.coverage(historyScope(orgId, projectId)) !== "unknown";

    const placement = read.fact("placement", projectId);
    // HQ names a service's variable by its hostname, a Shared one by its key alone.
    const nameAtHq = (scope: VaultScopeRef, key: string) => {
      if (scope.kind === "shared") return key.toLowerCase();
      const holder = services.find(({ ref }) => ref.serviceId === scope.serviceId);
      return `${holder?.ref.hostname ?? ""}:${key}`.toLowerCase();
    };
    const leftEmptyOf = (scope: VaultScopeRef, key: string): Pick<VaultValue, "leftEmpty"> => {
      if (placement.kind !== "known") {
        // A project HQ does not place has nobody's word; one not read yet may have it.
        return read.coverage(placementsScope(orgId)) === "complete" ? {} : { leftEmpty: "unread" };
      }
      const name = nameAtHq(scope, key);
      return placement.value.leftEmpty?.some((each) => each.toLowerCase() === name) === true
        ? { leftEmpty: true }
        : {};
    };

    const valueOf = (
      scope: VaultScopeRef,
      id: string,
      row: Omit<VariableRow, "id">,
      madeByZerops: boolean,
    ): VaultValue => ({
      id,
      key: row.key,
      sensitive: row.sensitive,
      value: row.sensitive ? null : row.value,
      createdAt: row.created,
      changedAt: row.lastUpdate,
      madeByZerops,
      ...(!row.sensitive && (row.value ?? "") === "" ? leftEmptyOf(scope, row.key) : {}),
      readers: (readers.get(valueIdOf(scope, row.key)) ?? []).map((reader) => {
        const state = readerState(startedAt.get(reader.serviceId) ?? null, row.lastUpdate);
        return { ...reader, state: historyRead || state === "live" ? state : "unknown" };
      }),
    });

    const canOperate = read.derived(platformCapabilities, {
      orgId,
      projectId,
      viewer: read.derived(platformMembership, orgId).viewer,
    }).operate;
    const shared: VaultScope = {
      ref: { kind: "shared" },
      id: "shared",
      hostname: null,
      kind: "shared",
      serviceType: null,
      editable: canOperate,
      values: sharedValues
        .map((row) => valueOf({ kind: "shared" }, row.id, row, false))
        .sort(byKey),
      reads: [],
      startedAt: null,
      running: false,
      deploying: false,
    };
    const serviceScope = ({ service, ref, values }: (typeof services)[number]): VaultScope => {
      const scopeRef: VaultScopeRef = { kind: "service", serviceId: ref.serviceId };
      return {
        ref: scopeRef,
        id: ref.serviceId,
        hostname: ref.hostname,
        kind: ref.kind === "managed" ? "managed" : "runtime",
        serviceType: typeOf(service),
        editable: ref.kind === "runtime" && canOperate,
        values: values.map(({ id, row }) => valueOf(scopeRef, id, row, isSystem(row))).sort(byKey),
        reads: [...ref.entries.keys()].sort().map((key): VaultRead => ({
          key,
          template: ref.entries.get(key) ?? "",
          refs: refsOf(world, ref, key),
        })),
        startedAt: ref.kind === "runtime" ? (startedAt.get(ref.serviceId) ?? null) : null,
        running:
          ref.kind === "runtime" &&
          (["running", "changing"].includes(serviceStands(service.status)) ||
            bareStatus(service.status) === "STARTING"),
        deploying: ref.kind === "runtime" && deployments.service(ref.serviceId).kind === "running",
      };
    };
    // The Mate's own vault: its container's values, which the Mate alone reads from its
    // container's own environment. No service reads one (a reference to it is the platform's,
    // `vaultReferences.ts`), so it has no readers, no reads and no start to wait on.
    const mateScope = ({ service, ref, values }: (typeof services)[number]): VaultScope => {
      const scopeRef: VaultScopeRef = { kind: "service", serviceId: ref.serviceId };
      return {
        ref: scopeRef,
        id: ref.serviceId,
        hostname: ref.hostname,
        kind: "mate",
        serviceType: typeOf(service),
        editable: canOperate,
        values: values.map(({ id, row }) => valueOf(scopeRef, id, row, false)).sort(byKey),
        reads: [],
        startedAt: null,
        running: false,
        deploying: false,
      };
    };
    const runtimes = services.filter(({ ref }) => ref.kind === "runtime").map(serviceScope);
    const managed = services.filter(({ ref }) => ref.kind === "managed").map(serviceScope);
    // A project holds one Mate: one with several containers names none of them its Mate.
    const container = mateContainerOf(services.map(({ service }) => service));
    const mate =
      container.kind === "one"
        ? services.filter(({ service }) => service === container.service).map(mateScope)
        : [];
    // What is not live is said of the apps' vaults alone: nothing of the Mate's own ever waits.
    const apps = [shared, ...runtimes, ...managed];

    return {
      status,
      complete: whole,
      world,
      scopes: [...apps, ...mate],
      notLive: notLiveOf(apps, deployedAt, whole, historyRead),
    };
  },
  equals: sameValue,
};

/** What is not live yet: restarts by service, literal references, values nothing reads yet. */
function notLiveOf(
  scopes: ReadonlyArray<VaultScope>,
  deployedAt: string | null,
  /** Both answers whole: an absence proves something. */
  whole: boolean,
  /** The history read: no deploy known proves something. */
  historyRead: boolean,
): ReadonlyArray<VaultNotLive> {
  const restarts = new Map<string, { hostname: string; keys: Set<string> }>();
  const literal: VaultNotLive[] = [];
  const unread: VaultNotLive[] = [];
  for (const scope of scopes) {
    for (const value of scope.values) {
      for (const reader of value.readers) {
        if (reader.state !== "restart") continue;
        const restart = restarts.get(reader.serviceId) ?? {
          hostname: reader.hostname,
          keys: new Set<string>(),
        };
        restart.keys.add(value.key);
        restarts.set(reader.serviceId, restart);
      }
      const written = value.changedAt ?? value.createdAt;
      if (
        whole &&
        historyRead &&
        scope.editable &&
        value.readers.length === 0 &&
        (deployedAt === null || written === null || after(written, deployedAt))
      )
        unread.push({ kind: "unread", scope: scope.ref, key: value.key });
    }
    if (scope.hostname === null) continue;
    for (const entry of scope.reads)
      for (const ref of entry.refs) {
        if (ref.kind === "self" && ref.name === entry.key)
          literal.push({
            kind: "self",
            serviceId: scope.id,
            hostname: scope.hostname,
            entry: entry.key,
          });
        if (ref.kind === "missing" && ref.defaulted !== true && whole)
          literal.push({
            kind: "missing",
            serviceId: scope.id,
            hostname: scope.hostname,
            entry: entry.key,
            name: ref.name,
          });
      }
  }
  const restart = [...restarts]
    .sort(([, left], [, right]) => left.hostname.localeCompare(right.hostname))
    .map(([serviceId, { hostname, keys }]): VaultNotLive => ({
      kind: "restart",
      serviceId,
      hostname,
      keys: [...keys].sort(),
    }));
  return [...restart, ...literal, ...unread];
}
