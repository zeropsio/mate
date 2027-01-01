/**
 * A vault save's restarts at HQ (Karel 12-21 #1579 R5): the readers of a saved value are restarted
 * by HQ's `service_restarts` operation on the person's access token, not by the tab that saved.
 * The tab starts them before it writes, so HQ reads Zerops from there; marks them written once the
 * values are, or unwritten where Zerops refused them (HQ ends them `not_written` at once). A write
 * whose answer was lost is marked neither way: HQ reads Zerops for it itself and restarts the
 * readers where it stands. HQ goes on with the tab closed and tells the asking Mate how they ended
 * (`vault-restarted`).
 *
 * A Mate's ask for a value hands HQ the restarts only where the Mate reads that delivery
 * (`capabilities.vaultRestartedTold`) and its immediate readers fit in one start. Otherwise the card restarts
 * them and tells the Mate itself. The Vault panel tells no Mate: it reads how they ended off the
 * project's Zerops history.
 */
import {
  operationFailureWords,
  SERVICE_RESTARTS,
  SERVICE_RESTARTS_MAX_KEYS,
  SERVICE_RESTARTS_MAX_SERVICES,
  serviceRestartsOf,
  type VaultRestarts,
  type VaultScopeRef,
} from "@t3tools/client-runtime/data";
import type { HqOperation, HqVaultRestartsStart } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentId } from "@t3tools/contracts";
import { encodeVaultRestartAsk } from "@t3tools/shared/mateLink";
import { Atom } from "effect/reactivity";

import { randomUUID } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { useCallback } from "react";
import { type AccountOperations, useAccountOperations } from "./accountOperations";
import { useProjection } from "./ZeropsAccountData";

type Service = VaultRestarts["restart"][number];
type Project = { readonly orgId: string; readonly projectId: string };
type RestartOperations = Pick<
  AccountOperations,
  "restartsListed" | "restartsWatched" | "untilServiceRestarts"
>;

/** What a save writes: where, and the names of its values. */
export interface VaultSave {
  readonly scope: VaultScopeRef;
  readonly keys: ReadonlyArray<string>;
  /** The person leaves them empty: HQ asks for none of them again. */
  readonly leftEmpty?: boolean;
}

/**
 * How a save's writes went: `written` or `refused` whole, or `unsure` where an answer was lost and
 * Zerops may hold more than was read, which only its own process list tells.
 */
export type VaultSaved = "written" | "refused" | "unsure";

/** Why one value was not saved, and whether Zerops may hold it all the same. */
export interface VaultNotSaved {
  readonly words: string;
  readonly unsure: boolean;
}

/** How a save's restarts ended: the ones done, the first that did not with the ones left after it. */
export interface VaultRestartsEnded {
  readonly restarted: ReadonlyArray<Service>;
  readonly failed: {
    readonly hostname: string;
    readonly reason: string;
    readonly unknown?: true;
    readonly left: ReadonlyArray<Service>;
  } | null;
  /** Why HQ was not told of a saved value, which it goes on counting as missing; `null` once told. */
  readonly untold: string | null;
}

type Intent =
  | {
      readonly kind: "start-vault-restarts";
      readonly orgId: string;
      readonly projectId: string;
      readonly start: HqVaultRestartsStart;
      readonly followed?: true;
    }
  | {
      readonly kind: "mark-restarts-written" | "mark-restarts-unwritten";
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
    };

/** Runs one account operation to its end (`useVaultWriter`'s `run`). */
export type VaultRestartsRun = (intent: Intent) => Promise<{
  readonly ok: boolean;
  readonly message?: string | null;
  /** The restarts as the mark that their values are written found them. */
  readonly operation?: HqOperation | undefined;
}>;

const NO_RESTARTS = Atom.make<HqOperation | undefined>(undefined);

/** Where a save writes, as HQ looks for its write at Zerops. */
export const writesOf = (scope: VaultScopeRef): HqVaultRestartsStart["writes"] => ({
  serviceIds: scope.kind === "shared" ? [] : [scope.serviceId],
  shared: scope.kind === "shared",
});

/**
 * The part that tells the Mate must hold every immediate reader.
 */
export function useVaultAskRestartsAtHq(
  environmentId: EnvironmentId,
  readers: number,
  deploying: number,
): boolean {
  const tells =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.vaultRestartedTold ===
    true;
  return tells && (readers > 0 || deploying > 0) && readers <= SERVICE_RESTARTS_MAX_SERVICES;
}

/** Whether HQ's restarts run open on the project now. */
export function useVaultRestartsOpen(project: Project | undefined): boolean {
  return (
    useProjection(
      serviceRestartsOf,
      project === undefined ? null : { orgId: project.orgId, projectId: project.projectId },
      NO_RESTARTS,
    ) !== undefined
  );
}

/**
 * A Mate's ask for a value saved with HQ restarting its readers: starts them, `write`s the value
 * (`null` once written, else why not) and marks it written or refused; `onWritten` once it is. A
 * write with no answer is not marked: HQ looks for it, restarts its readers and tells the Mate.
 * A value given before (`write` null) starts them as written: nothing is left to this tab.
 * `null` once HQ restarts them, else why not. A value HQ saw too late stands with its restarts
 * ended and the Mate told nothing: the first service that keeps the old value, and why.
 */
export async function restartAskAtHq(
  run: VaultRestartsRun,
  ask: Project & {
    readonly mateProjectId: string;
    readonly conversationId: string;
    readonly requestId: string;
    readonly key: string;
    readonly scope: VaultScopeRef;
    readonly restart: ReadonlyArray<Service>;
    readonly deploying: ReadonlyArray<Service>;
  },
  write: (() => Promise<VaultNotSaved | null>) | null,
  onWritten: () => void,
  operations: RestartOperations,
): Promise<string | { readonly hostname: string; readonly reason: string } | null> {
  const { orgId, projectId } = ask;
  const parts = readerParts(ask.restart, ask.deploying);
  const [telling] = parts;
  if (write === null) parts.reverse();
  const tellAsk = encodeVaultRestartAsk({
    conversationId: ask.conversationId,
    requestId: ask.requestId,
    names: Object.fromEntries(ask.restart.map((service) => [service.serviceId, service.hostname])),
  });
  // The Mate hears the first part's end; the others hold only readers a deploy restarts.
  const listed =
    ask.restart.length > 0
      ? operations.restartsListed(orgId, projectId)
      : Promise.resolve(new Set<string>());
  const watched = operations.restartsWatched(
    orgId,
    projectId,
    new Set(parts.map((part) => part.id)),
  );
  const unwritten = (count: number) => {
    for (const { id } of parts.slice(0, count))
      void run({ kind: "mark-restarts-unwritten", orgId, projectId, id });
  };
  const follow = (count: number, behind: boolean) => {
    for (const { id, services } of parts.slice(0, count))
      if (services.length > 0)
        void listed.then((before) =>
          operations.untilServiceRestarts(orgId, projectId, id, services, before, behind),
        );
  };
  for (const [index, { id, services, deferred }] of parts.entries()) {
    const started = await run({
      kind: "start-vault-restarts",
      orgId,
      projectId,
      start: {
        id,
        serviceIds: services.map((service) => service.serviceId),
        deferred,
        writes: writesOf(ask.scope),
        keys: [ask.key],
        ...(write === null ? { written: true } : {}),
        ...(id === telling?.id && tellAsk !== null
          ? { tell: { mateProjectId: ask.mateProjectId, ask: tellAsk } }
          : {}),
      },
      ...(services.length > 0 ? { followed: true } : {}),
    });
    if (!started.ok) {
      const behind = watched();
      if (write === null) follow(index, behind);
      else unwritten(index);
      return started.message ?? "The restarts didn't start.";
    }
  }
  const refused = write === null ? null : await write();
  const behind = watched();
  if (refused === null || refused.unsure) follow(parts.length, behind);
  if (refused !== null) {
    if (!refused.unsure) unwritten(parts.length);
    return refused.words;
  }
  onWritten();
  if (write === null) return null;
  // Without the mark HQ reads Zerops for the write itself.
  const [immediate] = parts.map(({ id }) =>
    run({ kind: "mark-restarts-written", orgId, projectId, id }),
  );
  const failure = (await immediate)?.operation?.failure;
  if (failure === undefined) return null;
  const reason =
    failure.code === "not_written"
      ? "Mate didn't see the value in time"
      : operationFailureWords(failure, SERVICE_RESTARTS).replace(/\.$/u, "");
  const [first] = ask.restart;
  // Only readers a deploy starts: none was to restart, and the value is there.
  return first === undefined ? `It's saved. ${reason}.` : { hostname: first.hostname, reason };
}

/**
 * A save with HQ restarting `plan`'s readers, none where null: starts them in parts HQ takes (run
 * one after another at HQ), writes through `writeAll`, marks them written, or unwritten where
 * Zerops refused it all, or neither where an answer was lost, and waits on each part's end in the
 * project's Zerops history, `onPart` hearing the ones each restarted. `null` where Zerops refused
 * it all. HQ takes the saved keys off what production misses, so a save that restarts nothing, and
 * the keys past what one start names, are started too, and nothing is waited for. HQ takes a start
 * while another save's restarts run. One that failed is sent again once the values are written, and
 * where that fails too, the answer says why. Nothing to write (`writeAll` null) starts them as
 * written, so nothing is left to this tab.
 */
export async function restartReadersAtHq(
  run: VaultRestartsRun,
  operations: RestartOperations,
  project: Project | undefined,
  plan: VaultRestarts | null,
  save: VaultSave,
  writeAll: (() => Promise<VaultSaved>) | null,
  onPart: (restarted: ReadonlyArray<Service>) => void,
): Promise<VaultRestartsEnded | null> {
  const restart = plan?.restart ?? [];
  if (project === undefined) {
    if (writeAll !== null && (await writeAll()) !== "written") return null;
    const reason = "this environment's project is not known yet";
    return restart.length === 0
      ? { restarted: [], failed: null, untold: reason }
      : {
          restarted: [],
          failed: { hostname: restart[0]?.hostname ?? "", reason, left: restart },
          untold: null,
        };
  }
  const { orgId, projectId } = project;
  // Asked before anything starts, read before the first end is: the save itself never waits on it.
  const listed =
    restart.length > 0 ? operations.restartsListed(orgId, projectId) : new Set<string>();
  const [named = [], ...unnamed] = inParts([...new Set(save.keys)], SERVICE_RESTARTS_MAX_KEYS);
  const parts = [
    ...readerParts(restart, plan?.deploying ?? []).map((part) => ({ ...part, keys: named })),
    ...unnamed.map((keys) => ({ id: randomUUID(), services: [], deferred: [], keys })),
  ];
  const watched = operations.restartsWatched(
    orgId,
    projectId,
    new Set(parts.map((part) => part.id)),
  );
  const start = ({ id, services, deferred, keys }: (typeof parts)[number], written: boolean) =>
    run({
      kind: "start-vault-restarts",
      orgId,
      projectId,
      start: {
        id,
        serviceIds: services.map((service) => service.serviceId),
        deferred,
        writes: writesOf(save.scope),
        keys,
        ...(written ? { written } : {}),
        ...(save.leftEmpty === true ? { leftEmpty: true } : {}),
      },
      ...(services.length > 0 ? { followed: true } : {}),
    });
  const mark = (kind: "mark-restarts-written" | "mark-restarts-unwritten", id: string) =>
    void run({ kind, orgId, projectId, id });
  const started = new Set<string>();
  const reasons = new Map<string, string>();
  const startEach = async (written: boolean) => {
    for (const part of parts) {
      if (started.has(part.id)) continue;
      const answer = await start(part, written);
      if (answer.ok) started.add(part.id);
      else reasons.set(part.id, answer.message ?? "the restarts didn't start");
    }
  };
  await startEach(writeAll === null);
  const saved = writeAll === null ? "written" : await writeAll();
  const behind = watched();
  if (saved === "refused") {
    for (const { id } of parts) if (started.has(id)) mark("mark-restarts-unwritten", id);
    return null;
  }
  if (saved === "written") {
    // The same id, so a start HQ took with its answer lost is not made twice, and is marked below.
    await startEach(true);
    // Without the mark HQ reads Zerops for the write itself: the restarts follow where it stands.
    if (writeAll !== null)
      for (const { id } of parts) if (started.has(id)) mark("mark-restarts-written", id);
  }
  const restarted: Array<Service> = [];
  let failed: VaultRestartsEnded["failed"] = null;
  let untold: string | null = null;
  const before = await listed;
  for (const { id, services } of parts) {
    const reason = started.has(id) ? null : (reasons.get(id) ?? "");
    const [first] = services;
    if (first === undefined) {
      if (saved === "written") untold ??= reason;
      continue;
    }
    if (reason !== null) {
      failed = joinFailed(failed, { hostname: first.hostname, reason, left: services });
      continue;
    }
    const ended = await operations.untilServiceRestarts(
      orgId,
      projectId,
      id,
      services,
      before,
      behind,
    );
    if (ended === "unknown") {
      failed = joinFailed(failed, {
        hostname: first.hostname,
        reason: "Process history is unavailable",
        unknown: true,
        left: services,
      });
      continue;
    }
    restarted.push(...ended.restarted);
    failed = joinFailed(failed, ended.failed);
    onPart(ended.restarted);
  }
  return { restarted, failed, untold };
}

/** `each` in parts of at most `most`, none for none. */
const inParts = <T>(each: ReadonlyArray<T>, most: number): ReadonlyArray<ReadonlyArray<T>> =>
  Array.from({ length: Math.ceil(each.length / most) }, (_, at) =>
    each.slice(at * most, (at + 1) * most),
  );

function readerParts(restart: ReadonlyArray<Service>, deploying: ReadonlyArray<Service>) {
  const immediate = inParts(restart, SERVICE_RESTARTS_MAX_SERVICES);
  const deferred = inParts(
    deploying.map((service) => service.serviceId),
    SERVICE_RESTARTS_MAX_SERVICES,
  );
  return Array.from({ length: Math.max(1, immediate.length, deferred.length) }, (_, index) => ({
    id: randomUUID(),
    services: immediate[index] ?? [],
    deferred: deferred[index] ?? [],
  }));
}

/** A saved value HQ did not hear of: production's missing values go on naming it. */
export const untoldWords = (reason: string): string =>
  `Saved, but Mate may still call it missing: ${reason.replace(/\.$/u, "")}`;

/** `restartReadersAtHq` on the account's operations, for one project. */
export function useRestartReadersAtHq(run: VaultRestartsRun, project: Project | undefined) {
  const operations = useAccountOperations();
  return useCallback(
    (
      plan: VaultRestarts | null,
      save: VaultSave,
      writeAll: (() => Promise<VaultSaved>) | null,
      onPart: (restarted: ReadonlyArray<Service>) => void,
    ) => restartReadersAtHq(run, operations, project, plan, save, writeAll, onPart),
    [operations, project, run],
  );
}

/** `restartAskAtHq` on the account's operations. */
export function useRestartAskAtHq(run: VaultRestartsRun) {
  const operations = useAccountOperations();
  return useCallback(
    (
      ask: Parameters<typeof restartAskAtHq>[1],
      write: Parameters<typeof restartAskAtHq>[2],
      onWritten: () => void,
    ) => restartAskAtHq(run, ask, write, onWritten, operations),
    [operations, run],
  );
}

/** The first that did not restart, with every one any part left. */
function joinFailed(
  first: VaultRestartsEnded["failed"],
  then: VaultRestartsEnded["failed"],
): VaultRestartsEnded["failed"] {
  if (first === null) return then;
  return then === null ? first : { ...first, left: [...first.left, ...then.left] };
}
