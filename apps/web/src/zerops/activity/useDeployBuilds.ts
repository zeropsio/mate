/**
 * What the thread's Zerops project says of the builds its deploys named — the read
 * `deriveZeropsThreadModel` takes as `builds`, so a deploy whose build zcp stopped following
 * reads as that build stands, never against a clock. Uncertain only where the project cannot be
 * read here at all; an outage leaves it as it was read, catching up.
 */
import {
  type DeployBuildRead,
  type ThreadProject,
  readDeployBuild,
  threadProjectOf,
} from "@t3tools/client-runtime/zerops/activity/deployBuild";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import type { ZeropsLifecycle } from "@t3tools/contracts";
import { useMemo } from "react";
import { Atom } from "effect/reactivity";
import {
  projectProcesses,
  projectRestarts,
  readRestart,
  NO_RESTARTS,
  type RestartReading,
  type RestartProcess,
  historyScope,
  NOT_READ_INVENTORY,
  NOT_READ_PROCESSES,
  type Projection,
  type ProjectKey,
} from "@t3tools/client-runtime/data";
import { keptWith } from "../../lib/keptWith";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useAccountOrgId, useProjection } from "../ZeropsAccountData";

import type { Known } from "@t3tools/client-runtime/zerops/knowledge";
import { findInventoryProjectRef, projectAuthority, useInventoryRead } from "../inventoryContext";
import { useZeropsSessionOptional } from "../ZeropsSessionProvider";
import { type ProjectActivitySnapshot, useProjectActivityDemand } from "./useProjectActivity";

export interface DeployBuildsInput {
  readonly signedIn: boolean;
  /** The project the thread works in (threadProjectOf). */
  readonly thread: ThreadProject;
  /** The project as the inventory holds it: still loading, readable here, or not. */
  readonly project: "loading" | "readable" | "unreadable";
  readonly snapshot: Pick<
    ProjectActivitySnapshot,
    "processes" | "processHistory" | "unavailableReason"
  >;
}

const UNREAD = (): DeployBuildRead => "unread";
const UNOBSERVABLE = (): DeployBuildRead => "unobservable";

/** Pure: the lookup a derivation reads a deploy's build by. */
export function deployBuildLookup(
  input: DeployBuildsInput,
): (appVersionId: string) => DeployBuildRead {
  const { thread } = input;
  if (
    !input.signedIn ||
    thread === "none" ||
    input.project === "unreadable" ||
    input.snapshot.unavailableReason !== undefined
  ) {
    return UNOBSERVABLE;
  }
  if (thread === "reading" || input.project === "loading") return UNREAD;
  const read = {
    processes: input.snapshot.processes,
    processHistory: input.snapshot.processHistory,
  };
  return (appVersionId) => readDeployBuild(read, thread.projectId, appVersionId);
}

/** A build card reads process evidence; transport recovery does not erase a completed history. */
export const projectBuildProcesses: Projection<ProjectKey, DeployBuildsInput["snapshot"]> = {
  name: "projectBuildProcesses",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const held = projectProcesses.derive(read, key);
    return {
      processes: held.processes,
      processHistory:
        held.history !== "failed" &&
        read.coverage(historyScope(key.orgId, key.projectId)) === "complete"
          ? "read"
          : held.history,
      ...(held.unavailableReason === undefined
        ? {}
        : { unavailableReason: held.unavailableReason }),
    };
  },
  equals: sameValue,
};
const UNREAD_RESTARTS = Atom.make(NO_RESTARTS);
const UNREAD_BUILDS = Atom.make<DeployBuildsInput["snapshot"]>({
  processes: NOT_READ_PROCESSES.processes,
  processHistory: NOT_READ_PROCESSES.history,
});

// The lookups are kept with the evidence they read (`keptWith`): a conversation returned to is
// handed the lookups it had while its project's evidence is the same, so what is derived through
// them (the thread's model) is not derived again.
const keptThreadProject = keptWith((lifecycle: Known<ZeropsLifecycle>) =>
  threadProjectOf(lifecycle),
);
const keptRestarts = keptWith(
  (evidence: Parameters<typeof readRestart>[0]) => (source: RestartProcess) =>
    readRestart(evidence, source),
);
const keptBuilds = keptWith(
  (
    snapshot: DeployBuildsInput["snapshot"],
    signedIn: DeployBuildsInput["signedIn"],
    thread: DeployBuildsInput["thread"],
    project: DeployBuildsInput["project"],
  ) => deployBuildLookup({ signedIn, thread, project, snapshot }),
);

/** The thread's builds lookup, and the project it reads. */
export function useDeployBuilds(lifecycle: Known<ZeropsLifecycle> | undefined): {
  readonly builds: (appVersionId: string) => DeployBuildRead;
  readonly projectId: string | null;
  readonly restarts: (process: RestartProcess) => RestartReading;
} {
  const session = useZeropsSessionOptional();
  const inventory = useInventoryRead() ?? NOT_READ_INVENTORY;
  const thread = useMemo(
    () => (lifecycle === undefined ? threadProjectOf(lifecycle) : keptThreadProject(lifecycle)),
    [lifecycle],
  );
  const projectId = typeof thread === "string" ? null : thread.projectId;
  const orgId = useAccountOrgId();
  const snapshot = useProjection(
    projectBuildProcesses,
    orgId === null || projectId === null ? null : { orgId, projectId },
    UNREAD_BUILDS,
  );
  const restartEvidence = useProjection(
    projectRestarts,
    orgId === null || projectId === null ? null : { orgId, projectId },
    UNREAD_RESTARTS,
  );
  const restarts = useMemo(() => keptRestarts(restartEvidence), [restartEvidence]);
  const signedIn = session !== null && session.status === "signed-in";
  const project =
    projectId === null ||
    inventory.lost.has(projectId) ||
    projectAuthority(inventory, projectId).kind === "withheld"
      ? "unreadable"
      : findInventoryProjectRef(inventory, projectId) !== null
        ? "readable"
        : inventory.isLoading
          ? "loading"
          : "unreadable";
  // An outage leaves what was read standing and what was not unread: it catches up, it never
  // turns unobservable on a timer.
  const builds = useMemo(
    () => keptBuilds(snapshot, signedIn, thread, project),
    [signedIn, thread, project, snapshot],
  );
  return { builds, projectId, restarts };
}

/**
 * Keeps the store reading the project while a running operation follows the build or restart
 * process its result named — whether or not its card is drawn.
 */
export function useRunningBuildDemand(
  projectId: string | null,
  running: ZeropsOperation | undefined,
): void {
  const follows =
    (running?.kind === "deploy" &&
      (running.version?.id !== undefined || (running.appVersionIds?.length ?? 0) > 0)) ||
    (running?.kind === "manage" && running.restartReading !== undefined);
  useProjectActivityDemand(follows ? projectId : null);
}
