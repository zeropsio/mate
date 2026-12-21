/**
 * A result row's Restart: the apps that run a value's old copy restart, so they use the new one.
 * Each is one `service-restart` the person asks for, one after another as the Vault restarts its
 * readers (`restartInTurn`), each followed to its end: the press reads "Restarting…" until the
 * last ends, and a restart Zerops refused says so beside it, with the press to try again.
 */
import { listWords } from "@t3tools/shared/listWords";
import { use, useState } from "react";

import { useVaultRun } from "~/zerops/vaultRun";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { Failure } from "../ui/failure";
import { Spinner } from "../ui/spinner";
import {
  notRestartedWords,
  restartInTurn,
  restartLane,
  useRestartLanes,
  type NotRestarted,
} from "../zerops/vault/readerRestarts";
import type { VaultAskRestart } from "../zerops/vault/vaultRequest.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { Button } from "~/components/ui/button";

export function RestartAction({ services }: { readonly services: ReadonlyArray<VaultAskRestart> }) {
  const row = use(TimelineRowCtx) as TimelineRowSharedState | null;
  const project = useZeropsEnvironmentProject(row?.threadRef?.environmentId ?? null);
  const [failed, setFailed] = useState<NotRestarted | null>(null);
  useRestartLanes();
  const run = useVaultRun();
  if (run === null || project === undefined || services.length === 0) return null;
  // A restart under way in this tab, from this row or the Vault's card, holds the press.
  const restarting = services.some(
    (service) => restartLane(project.projectId, service.serviceId).restarting,
  );
  const restart = async () => {
    setFailed(null);
    const ended = await restartInTurn(run, project, services);
    setFailed(ended.failed);
  };
  return (
    <>
      {failed === null || restarting ? null : (
        <Failure size="line" cause={notRestartedWords(failed)} />
      )}
      <Button
        aria-label={`Restart ${listWords(services.map((service) => service.hostname))}`}
        aria-busy={restarting}
        size="sm"
        variant="link"
        disabled={restarting}
        onClick={() => void restart()}
      >
        {restarting ? <Spinner size="xs" /> : null}
        {restarting ? "Restarting…" : failed === null ? "Restart" : "Try again"}
      </Button>
    </>
  );
}
