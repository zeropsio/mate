/**
 * The Vault tab fed from the account: a Zerops project's variables as the `vault` projection reads
 * them while the panel holds the three details it needs (the project's variables, its services'
 * variables, and its process history — without which no reader's state is known), each write a
 * `vault-write` operation and each restart a `service-restart`.
 *
 * Beside a Mate's conversation it is the Mate's project, and each write the person makes is kept
 * for the Mate's next message (`recordVaultWrite`); on an environment's own page (stage, prod) it
 * is that environment's project. Either way a save restarts the running services that read what
 * it wrote, once each (`readerRestarts.ts`).
 */
import type { EnvironmentId } from "@t3tools/contracts";
import {
  NOT_READ_VAULT,
  SERVICE_RESTARTS_MAX_KEYS,
  SERVICE_RESTARTS_MAX_SERVICES,
  vaultAtom,
  vaultImpact,
  vaultRestarts,
  type VaultChange,
  type VaultRestarts,
  type VaultScopeRef,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { FileCodeIcon } from "lucide-react";
import { useCallback, useMemo, useRef, type ComponentType } from "react";

import { InlineButton } from "~/components/ui/button";
import { useActiveProjectTarget, type ActiveProjectTarget } from "~/hooks/useActiveProjectTarget";
import { useRightPanelStore } from "~/rightPanelStore";

import { useProjectFilePickerQuery, useProjectFileQuery } from "../../files/projectFilesQueryState";
import { deployConfigPath, setupLine } from "./vaultGroups.logic";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAccountDataOptional, useDetailDemand } from "~/zerops/ZeropsAccountData";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { VaultPanelBody, type VaultPanelBodyProps, type VaultWriteOutcome } from "./VaultPanel";
import { vaultOutcome } from "./vaultOutcome.logic";
import { type RestartsEnded, restartInTurn } from "./readerRestarts";
import { randomUUID } from "~/lib/utils";

const UNREAD = Atom.make(NOT_READ_VAULT);

/** Which Zerops project a vault is, with the organization that lists it. */
interface VaultProject {
  readonly orgId: string;
  readonly projectId: string;
}

const CHANGE_OF: Readonly<Record<VaultWrite["kind"], VaultChange["kind"]>> = {
  add: "added",
  update: "changed",
  remove: "removed",
};

/**
 * Writes to one project's vault as `vault-write` operations, each waited to its end: how it ended,
 * and — when the platform took it — the change as the Mate is told it, read off the vault as it
 * stood (a removed value's readers are gone from the view once it is).
 */
export function useVaultWriter(project: VaultProject | undefined, view: VaultView) {
  const operations = useAccountOperations();
  const run = useCallback(
    async (
      intent: Parameters<typeof operations.submit>[0] & { readonly orgId: string },
    ): Promise<VaultWriteOutcome> => {
      const { requestId, progress } = await operations.submit(intent);
      return (
        vaultOutcome(progress) ??
        vaultOutcome(await operations.untilEnd(requestId, intent.orgId)) ?? { ok: true }
      );
    },
    [operations],
  );
  const write = useCallback(
    async (
      scope: VaultScopeRef,
      write: VaultWrite,
    ): Promise<{ readonly outcome: VaultWriteOutcome; readonly change: VaultChange | null }> => {
      if (project === undefined) {
        return {
          outcome: {
            ok: false,
            code: null,
            message: "This environment's project is not known yet.",
          },
          change: null,
        };
      }
      const impact = vaultImpact(view, scope, write);
      const held = view.scopes.find(
        (each) => each.id === (scope.kind === "shared" ? "shared" : scope.serviceId),
      );
      const outcome = await run({
        kind: "vault-write",
        orgId: project.orgId,
        projectId: project.projectId,
        scope,
        write,
      });
      if (!outcome.ok) return { outcome, change: null };
      return {
        outcome,
        change: {
          scope,
          hostname: held?.hostname ?? null,
          key: write.key,
          kind: CHANGE_OF[write.kind],
          sensitive:
            write.kind === "remove"
              ? (held?.values.find((value) => value.id === write.id)?.sensitive ?? false)
              : write.sensitive,
          at: new Date().toISOString(),
          impact,
        },
      };
    },
    [project, run, view],
  );
  return { run, write };
}

/**
 * One Zerops project's vault as the account reads it, held while its caller is drawn: the project's
 * variables, its services' variables and its process history (without which no reader's state is
 * known), shared with every other holder and let go by the last. Unread for `null`. A caller that
 * draws only the keys (`readers: false`) holds no history.
 */
export function useProjectVault(projectId: string | null, readers = true): VaultView {
  useDetailDemand("projectVariables", undefined, projectId);
  useDetailDemand("serviceVariable", undefined, projectId);
  useDetailDemand("process", "history", readers ? projectId : null);
  return useAtomValue(projectId === null ? UNREAD : vaultAtom(projectId));
}

/** One project's vault, fed from the account. `onWritten` hears each write the platform took. */
export function ProjectVaultPanel({
  project,
  who,
  actor,
  onWritten,
  renderDeployConfig,
  offerOf,
  onReveal,
  body: Body = VaultPanelBody,
}: {
  /** `undefined` until known: a write that guessed the project would land on somebody else's. */
  readonly project: VaultProject | undefined;
  readonly who: VaultPanelBodyProps["who"];
  readonly actor: VaultPanelBodyProps["actor"];
  readonly onWritten?: (change: VaultChange) => void;
  readonly renderDeployConfig?: VaultPanelBodyProps["renderDeployConfig"];
  readonly body?: ComponentType<VaultPanelBodyProps>;
  /** What the viewer is offered on each place and row, where a surface draws only that. */
  readonly offerOf?: VaultPanelBodyProps["offerOf"];
  /** Shows a secret its own way; the account's Zerops reveal where absent. */
  readonly onReveal?: VaultPanelBodyProps["onReveal"];
}) {
  const projectId = project?.projectId ?? null;
  const shown = useProjectVault(projectId);
  const { run, write: writeVault } = useVaultWriter(project, shown);
  const account = useAccountDataOptional();
  const reveal = onReveal ?? account?.reveal?.reveal;
  const retryDetail = account?.retryDetail;
  // Try again asks each read the vault is made of again; a read that is fine reads once more.
  const onRetry = useCallback(() => {
    if (projectId === null || retryDetail === undefined) return;
    retryDetail({ family: "projectVariables", ownerId: projectId });
    retryDetail({ family: "serviceVariable", ownerId: projectId });
    retryDetail({ family: "process", listing: "history", ownerId: projectId });
  }, [projectId, retryDetail]);
  // Beside a Mate the vault is its own project, where a restart stops the agent's dev servers:
  // a save restarts only the services whose entries reference what it wrote.
  const byName = actor !== "mate";
  // Each saved change waiting on its readers' restarts, told again to the Mate as they restart.
  const waiting = useRef<
    ReadonlyArray<{
      readonly change: VaultChange;
      readonly services: ReadonlySet<string>;
      readonly restarted: VaultRestarts["restart"];
    }>
  >([]);
  const onWrite = useCallback(
    async (scope: VaultScopeRef, write: VaultWrite): Promise<VaultWriteOutcome> => {
      const readers = hidesOnly(shown, scope, write)
        ? []
        : vaultRestarts(shown, [{ scope, write }], [], { byName }).restart;
      const { outcome, change } = await writeVault(scope, write);
      if (change !== null) {
        onWritten?.(change);
        if (readers.length > 0)
          waiting.current = [
            ...waiting.current.slice(-49),
            { change, services: new Set(readers.map((each) => each.serviceId)), restarted: [] },
          ];
      }
      return outcome;
    },
    [byName, onWritten, shown, writeVault],
  );
  const restartsOf = useCallback(
    (scope: VaultScopeRef, writes: ReadonlyArray<VaultWrite>): VaultRestarts =>
      vaultRestarts(
        shown,
        writes
          .filter((write) => !hidesOnly(shown, scope, write))
          .map((write) => ({ scope, write })),
        [],
        { byName },
      ),
    [byName, shown],
  );
  const operations = useAccountOperations();
  /**
   * HQ restarts the readers as its `service_restarts` operation (Karel 12-21 #1579 R5): started
   * before the values are written, so HQ reads Zerops from there, marked written once they are,
   * and ended where none was. It goes on with the tab closed; the panel reads how it ended off
   * the project's Zerops history.
   */
  const onRestartReaders = useCallback(
    async (
      plan: VaultRestarts,
      save: { readonly scope: VaultScopeRef; readonly keys: ReadonlyArray<string> },
      writeAll: () => Promise<boolean>,
    ): Promise<RestartsEnded | null> => {
      const notRestarted = (reason: string): RestartsEnded => ({
        restarted: [],
        failed: { hostname: plan.restart[0]?.hostname ?? "", reason, left: plan.restart },
      });
      if (project === undefined)
        return (await writeAll())
          ? notRestarted("this environment's project is not known yet")
          : null;
      const { orgId, projectId } = project;
      const before = operations.restartsListed(orgId, projectId);
      // HQ takes a bounded number of services at once: more go as several, run one after another.
      const parts: Array<ReadonlyArray<VaultRestarts["restart"][number]>> = [];
      for (let at = 0; at < plan.restart.length; at += SERVICE_RESTARTS_MAX_SERVICES)
        parts.push(plan.restart.slice(at, at + SERVICE_RESTARTS_MAX_SERVICES));
      const started: Array<{ readonly id: string; readonly services: (typeof parts)[number] }> = [];
      let refused: { readonly reason: string; readonly left: VaultRestarts["restart"] } | null =
        null;
      for (const [at, services] of parts.entries()) {
        const id = randomUUID();
        const answer = await run({
          kind: "start-vault-restarts",
          orgId,
          projectId,
          start: {
            id,
            serviceIds: services.map((service) => service.serviceId),
            writes: {
              serviceIds: save.scope.kind === "shared" ? [] : [save.scope.serviceId],
              shared: save.scope.kind === "shared",
            },
            // HQ keeps the names only to tell a Mate, and the panel tells none.
            keys: [...new Set(save.keys)].slice(0, SERVICE_RESTARTS_MAX_KEYS),
          },
        });
        // Refused (another change on the project still runs): the save stands, these unrestarted.
        if (!answer.ok) {
          refused = {
            reason: answer.message ?? "HQ did not start the restarts",
            left: parts.slice(at).flat(),
          };
          break;
        }
        started.push({ id, services });
      }
      if (!(await writeAll())) {
        for (const { id } of started) void run({ kind: "end-operation", orgId, projectId, id });
        return null;
      }
      // Without the mark HQ reads Zerops for the write itself: the restarts follow either way.
      for (const { id } of started)
        void run({ kind: "mark-restarts-written", orgId, projectId, id });
      const restarted: Array<VaultRestarts["restart"][number]> = [];
      let failed: RestartsEnded["failed"] = null;
      for (const { id, services } of started) {
        const ended = await operations.untilServiceRestarts(orgId, projectId, id, services, before);
        restarted.push(...ended.restarted);
        failed = joinFailed(failed, ended.failed);
        // Every change any of them read hears which restarted, a batch's each one.
        waiting.current = waiting.current.flatMap((entry) => {
          const now = ended.restarted.filter((service) => entry.services.has(service.serviceId));
          if (now.length === 0) return [entry];
          const next = {
            change: entry.change,
            services: new Set(
              [...entry.services].filter((id) => !now.some((service) => service.serviceId === id)),
            ),
            restarted: [...entry.restarted, ...now],
          };
          onWritten?.({ ...entry.change, restarted: next.restarted });
          return next.services.size === 0 ? [] : [next];
        });
      }
      if (refused !== null)
        failed = joinFailed(failed, {
          hostname: refused.left[0]?.hostname ?? "",
          reason: refused.reason,
          left: refused.left,
        });
      return { restarted, failed };
    },

    [onWritten, operations, project, run],
  );
  const onRestart = useCallback(
    async (serviceId: string): Promise<void> => {
      if (project === undefined) return;
      const hostname = shown.scopes.find((scope) => scope.id === serviceId)?.hostname ?? serviceId;
      await restartInTurn(run, project, [{ serviceId, hostname }]);
    },
    [project, run, shown],
  );
  return (
    <Body
      actor={actor}
      impactOf={(scope, write) => vaultImpact(shown, scope, write)}
      onRestart={onRestart}
      onRestartReaders={onRestartReaders}
      onRetry={onRetry}
      onWrite={onWrite}
      restartsOf={restartsOf}
      view={shown}
      who={who}
      {...(renderDeployConfig === undefined ? {} : { renderDeployConfig })}
      {...(reveal === undefined ? {} : { onReveal: reveal })}
      {...(offerOf === undefined ? {} : { offerOf })}
    />
  );
}

/** The first that did not restart, with every one any part left. */
function joinFailed(
  first: RestartsEnded["failed"],
  then: RestartsEnded["failed"],
): RestartsEnded["failed"] {
  if (first === null) return then;
  return then === null ? first : { ...first, left: [...first.left, ...then.left] };
}

/**
 * A write that only hides a plain value, its value unchanged: what the apps run stays the same, so
 * nothing restarts for it.
 */
function hidesOnly(view: VaultView, scope: VaultScopeRef, write: VaultWrite): boolean {
  if (write.kind !== "update") return false;
  const held = view.scopes
    .find((each) => each.id === (scope.kind === "shared" ? "shared" : scope.serviceId))
    ?.values.find((value) => value.id === write.id);
  return held !== undefined && held.value !== null && held.value === write.value;
}

/** A Mate's conversation's vault: its environment's project; each write is told to the Mate. */
export function VaultPanelContainer({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const project = useZeropsEnvironmentProject(environmentId);
  const mate = useKnownMate(environmentId);
  const who = useMemo(
    () =>
      mate === undefined
        ? ({ kind: "environment", name: "This environment" } as const)
        : ({ kind: "mate", name: mate.name, tint: mate.tint, shape: mate.shape } as const),
    [mate],
  );
  const projectId = project?.projectId;
  const onWritten = useCallback(
    (change: VaultChange) => {
      if (projectId !== undefined) recordVaultWrite(projectId, change);
    },
    [projectId],
  );
  const workspace = useActiveProjectTarget();
  const renderDeployConfig = useCallback(
    (hostname: string) =>
      workspace === null || workspace.environmentId !== environmentId ? null : (
        <DeployConfigLink hostname={hostname} workspace={workspace} />
      ),
    [environmentId, workspace],
  );
  return (
    <ProjectVaultPanel
      actor={mate === undefined ? "environment" : "mate"}
      project={project}
      renderDeployConfig={renderDeployConfig}
      who={who}
      {...(mate === undefined ? {} : { onWritten })}
    />
  );
}

/**
 * An app's deploy config in the Mate's workspace, as a link that opens it in the file browser at
 * the app's `setup:`; nothing while it is looked for or where none is found.
 */
function DeployConfigLink({
  hostname,
  workspace,
}: {
  readonly hostname: string;
  readonly workspace: ActiveProjectTarget;
}) {
  const search = useProjectFilePickerQuery(workspace.environmentId, workspace.cwd, "zerops.y", 50);
  const path = deployConfigPath(
    hostname,
    search.entries.map((entry) => entry.path),
  );
  const file = useProjectFileQuery(workspace.environmentId, workspace.cwd, path, path !== null);
  if (path === null) return null;
  const line = file.data === null ? null : setupLine(file.data.contents, hostname);
  return (
    <span className="flex min-w-0 text-caption">
      <InlineButton
        className="min-w-0 shrink"
        onClick={() =>
          useRightPanelStore.getState().openFile(workspace.threadRef, path, line ?? undefined)
        }
        tone="muted"
      >
        <FileCodeIcon aria-hidden="true" />
        <span className="truncate">{path}</span>
      </InlineButton>
    </span>
  );
}
