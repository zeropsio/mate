/**
 * A result row's Restart: the apps that run a value's old copy restart, so they use the new one.
 * Each is one `service-restart` the person asks for, all sent at the press, so none waits on this
 * tab. What the row says is read (`restartsUnderway`), the same in every tab and for every person:
 * "Restarting…" while any of them restarts, whoever pressed it, and why one did not beside the
 * press to try again.
 */
import { isUnderway } from "@t3tools/client-runtime/data";
import { listWords } from "@t3tools/shared/listWords";
import { use } from "react";

import { useServiceRestarts } from "~/zerops/useServiceRestarts";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { Failure } from "../ui/failure";
import { Spinner } from "../ui/spinner";
import { notRestartedWords } from "../zerops/vault/readerRestarts";
import type { VaultAskRestart } from "../zerops/vault/vaultRequest.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { Button } from "~/components/ui/button";

export function RestartAction({ services }: { readonly services: ReadonlyArray<VaultAskRestart> }) {
  const row = use(TimelineRowCtx) as TimelineRowSharedState | null;
  const project = useZeropsEnvironmentProject(row?.threadRef?.environmentId ?? null);
  const { restarts, restart } = useServiceRestarts(
    project,
    services.map((service) => service.serviceId),
  );
  if (restart === null || services.length === 0) return null;
  const restarting = services.some((service) => isUnderway(restarts[service.serviceId]));
  const failed = services.flatMap(({ serviceId, hostname }) => {
    const reason = restarts[serviceId]?.failure;
    return reason === undefined ? [] : [{ hostname, reason }];
  })[0];
  return (
    <>
      {failed === undefined || restarting ? null : (
        <Failure size="line" cause={notRestartedWords(failed)} />
      )}
      <Button
        aria-label={`Restart ${listWords(services.map((service) => service.hostname))}`}
        aria-busy={restarting}
        size="sm"
        variant="ghost"
        disabled={restarting}
        onClick={() => services.forEach(({ serviceId }) => restart(serviceId))}
      >
        {restarting ? <Spinner size="xs" /> : null}
        {restarting ? "Restarting…" : failed === undefined ? "Restart" : "Try again"}
      </Button>
    </>
  );
}
