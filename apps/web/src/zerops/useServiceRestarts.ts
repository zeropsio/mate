/**
 * Named services' restarts as every tab and person sees them (`restartsUnderway`), and the press
 * that restarts one. The project's process history, which says how a restart ended, is held while
 * this is drawn.
 */
import { restartsUnderway, type Underway } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useCallback } from "react";

import { useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useProjectActivityDemand } from "./activity/useProjectActivity";

const NONE = Atom.make<Readonly<Record<string, Underway>>>({});

export function useServiceRestarts(
  project: { readonly orgId: string; readonly projectId: string } | undefined,
  serviceIds: ReadonlyArray<string>,
): {
  /** Each service's restart, by service; none where nothing is to say. */
  readonly restarts: Readonly<Record<string, Underway>>;
  /** Asks Zerops to restart one; `null` until the project is known. */
  readonly restart: ((serviceId: string) => void) | null;
} {
  const operations = useAccountOperationsOptional();
  const orgId = project?.orgId;
  const projectId = project?.projectId;
  const unnamed = orgId === undefined || projectId === undefined;
  useProjectActivityDemand(unnamed || serviceIds.length === 0 ? null : projectId);
  const restarts = useProjection(
    restartsUnderway,
    unnamed || serviceIds.length === 0 ? null : { orgId, projectId, serviceIds },
    NONE,
  );
  const restart = useCallback(
    (serviceId: string) => {
      if (operations === null || orgId === undefined || projectId === undefined) return;
      // How it went is read above; a press after a lost answer asks about that one first.
      void operations
        .press({ kind: "service-restart", orgId, projectId, serviceId })
        .catch(() => undefined);
    },
    [operations, orgId, projectId],
  );
  return { restarts, restart: unnamed || operations === null ? null : restart };
}
