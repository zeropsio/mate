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
 * (`capabilities.vaultRestartedTold`) and HQ takes its readers in one start; else the card restarts
 * them and tells the Mate itself. The Vault panel tells no Mate: it reads how they ended off the
 * project's Zerops history.
 */
import {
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

/** What a save writes: where, and the names of its values. */
export interface VaultSave {
  readonly scope: VaultScopeRef;
  readonly keys: ReadonlyArray<string>;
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
    readonly left: ReadonlyArray<Service>;
  } | null;
}

type Intent =
  | {
      readonly kind: "start-vault-restarts";
      readonly orgId: string;
      readonly projectId: string;
      readonly start: HqVaultRestartsStart;
    }
  | {
      readonly kind: "mark-restarts-written" | "mark-restarts-unwritten";
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
    };

/** Runs one account operation to its end (`useVaultWriter`'s `run`). */
export type VaultRestartsRun = (
  intent: Intent,
) => Promise<{ readonly ok: boolean; readonly message?: string | null }>;

const NO_RESTARTS = Atom.make<HqOperation | undefined>(undefined);

/** Where a save writes, as HQ looks for its write at Zerops. */
export const writesOf = (scope: VaultScopeRef): HqVaultRestartsStart["writes"] => ({
  serviceIds: scope.kind === "shared" ? [] : [scope.serviceId],
  shared: scope.kind === "shared",
});

/**
 * Whether HQ restarts a Mate's ask's `readers` and tells the Mate: the Mate reads
 * `vault-restarted`, and HQ takes them in one start, for the Mate hears one end.
 */
export function useVaultAskRestartsAtHq(environmentId: EnvironmentId, readers: number): boolean {
  const tells =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.vaultRestartedTold ===
    true;
  return tells && readers > 0 && readers <= SERVICE_RESTARTS_MAX_SERVICES;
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
 * `null` once HQ restarts them, else why not.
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
  },
  write: (() => Promise<VaultNotSaved | null>) | null,
  onWritten: () => void,
): Promise<string | null> {
  const { orgId, projectId } = ask;
  const id = randomUUID();
  const tellAsk = encodeVaultRestartAsk({
    conversationId: ask.conversationId,
    requestId: ask.requestId,
    names: Object.fromEntries(ask.restart.map((service) => [service.serviceId, service.hostname])),
  });
  const started = await run({
    kind: "start-vault-restarts",
    orgId,
    projectId,
    start: {
      id,
      serviceIds: ask.restart.map((service) => service.serviceId),
      writes: writesOf(ask.scope),
      keys: [ask.key],
      ...(write === null ? { written: true } : {}),
      ...(tellAsk === null ? {} : { tell: { mateProjectId: ask.mateProjectId, ask: tellAsk } }),
    },
  });
  if (!started.ok) return started.message ?? "The restarts didn't start.";
  if (write === null) {
    onWritten();
    return null;
  }
  const refused = await write();
  if (refused !== null) {
    if (!refused.unsure) void run({ kind: "mark-restarts-unwritten", orgId, projectId, id });
    return refused.words;
  }
  // Without the mark HQ reads Zerops for the write itself.
  void run({ kind: "mark-restarts-written", orgId, projectId, id });
  onWritten();
  return null;
}

/**
 * A save with HQ restarting `plan`'s readers: starts them in parts HQ takes (run
 * one after another at HQ), writes through `writeAll`, marks them written, or unwritten where
 * Zerops refused it all, or neither where an answer was lost, and waits on each part's end in the
 * project's Zerops history, `onPart` hearing the ones each restarted. `null` where Zerops refused
 * it all. A plan that restarts nothing is started too, since HQ takes the saved keys off what
 * production misses; it waits on no end, and a start HQ refuses is not said: the save stands.
 */
export async function restartReadersAtHq(
  run: VaultRestartsRun,
  operations: Pick<AccountOperations, "restartsListed" | "untilServiceRestarts">,
  project: Project | undefined,
  plan: VaultRestarts,
  save: VaultSave,
  writeAll: () => Promise<VaultSaved>,
  onPart: (restarted: ReadonlyArray<Service>) => void,
): Promise<VaultRestartsEnded | null> {
  if (project === undefined)
    return (await writeAll()) === "written"
      ? {
          restarted: [],
          failed:
            plan.restart.length === 0
              ? null
              : {
                  hostname: plan.restart[0]?.hostname ?? "",
                  reason: "this environment's project is not known yet",
                  left: plan.restart,
                },
        }
      : null;
  const { orgId, projectId } = project;
  // Asked before anything starts, read before the first end is: the save itself never waits on it.
  const restarts = plan.restart.length > 0;
  const listed = restarts ? operations.restartsListed(orgId, projectId) : new Set<string>();
  const parts: Array<ReadonlyArray<Service>> = restarts ? [] : [[]];
  for (let at = 0; at < plan.restart.length; at += SERVICE_RESTARTS_MAX_SERVICES)
    parts.push(plan.restart.slice(at, at + SERVICE_RESTARTS_MAX_SERVICES));
  const started: Array<{ readonly id: string; readonly services: ReadonlyArray<Service> }> = [];
  let refused: VaultRestartsEnded["failed"] = null;
  for (const [at, services] of parts.entries()) {
    const id = randomUUID();
    const answer = await run({
      kind: "start-vault-restarts",
      orgId,
      projectId,
      start: {
        id,
        serviceIds: services.map((service) => service.serviceId),
        writes: writesOf(save.scope),
        // HQ takes the ones the vault holds at the end off what production misses.
        keys: [...new Set(save.keys)].slice(0, SERVICE_RESTARTS_MAX_KEYS),
      },
    });
    // Refused (another change on the project still runs): the save stands, these unrestarted.
    if (!answer.ok) {
      if (!restarts) break;
      const left = parts.slice(at).flat();
      refused = {
        hostname: left[0]?.hostname ?? "",
        reason: answer.message ?? "The restarts didn't start",
        left,
      };
      break;
    }
    started.push({ id, services });
  }
  const saved = await writeAll();
  if (saved === "refused") {
    for (const { id } of started)
      void run({ kind: "mark-restarts-unwritten", orgId, projectId, id });
    return null;
  }
  // Without the mark HQ reads Zerops for the write itself: the restarts follow where it stands.
  if (saved === "written")
    for (const { id } of started) void run({ kind: "mark-restarts-written", orgId, projectId, id });
  if (!restarts) return { restarted: [], failed: null };
  const restarted: Array<Service> = [];
  let failed: VaultRestartsEnded["failed"] = null;
  const before = await listed;
  for (const { id, services } of started) {
    const ended = await operations.untilServiceRestarts(orgId, projectId, id, services, before);
    restarted.push(...ended.restarted);
    failed = joinFailed(failed, ended.failed);
    onPart(ended.restarted);
  }
  return { restarted, failed: joinFailed(failed, refused) };
}

/** `restartReadersAtHq` on the account's operations, for one project. */
export function useRestartReadersAtHq(run: VaultRestartsRun, project: Project | undefined) {
  const operations = useAccountOperations();
  return useCallback(
    (
      plan: VaultRestarts,
      save: VaultSave,
      writeAll: () => Promise<VaultSaved>,
      onPart: (restarted: ReadonlyArray<Service>) => void,
    ) => restartReadersAtHq(run, operations, project, plan, save, writeAll, onPart),
    [operations, project, run],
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
