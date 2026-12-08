import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import type { HqOperationStanding, MateProjectChange } from "@t3tools/client-runtime/data";
import type { MateStopStanding } from "@t3tools/client-runtime/data/projections/mate";
import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";
import type { ExecutionEnvironmentDescriptor, EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";

import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { requestConfirmDialog } from "~/confirmDialog";
import { useEnvironment } from "~/state/environments";
import { mateUpdateQuestion, NEWEST_MATE_VERSION } from "~/zerops/mateUpdate";
import { useMateUpdate } from "~/zerops/useMateUpdate";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useProjectTopology } from "~/zerops/useProjectTopology";

import {
  mateComputerReading,
  matePowerFailure,
  mateUpdateOffer,
  mateUpdateRunning,
  mateVersionRow,
  mateVersionStanding,
  type MateLeadLink,
  type MateVersionStanding,
} from "./mateLead.logic";
import type { MateConnection } from "@t3tools/client-runtime/data/mateStatus";

export function useMateLead({
  projectId,
  connection,
  environmentId,
  name,
  version: pageVersion,
  serviceId,
  stop,
  held,
  operationStopped,
  projectChange,
  restart,
  recovery,
  recoveryReason,
  mayConnect,
  operates,
  mayUpdate,
  headHasPrimary,
}: {
  readonly projectId: string;
  readonly connection: MateConnection | undefined;
  readonly environmentId: EnvironmentId | null;
  readonly name: string;
  /** Its version as its page reads it (`matePage`). */
  readonly version: string | undefined;
  readonly serviceId: string | undefined;
  readonly stop: MateStopStanding | undefined;
  readonly held: boolean;
  readonly operationStopped: boolean;
  readonly projectChange: MateProjectChange | undefined;
  readonly restart: HqOperationStanding | undefined;
  readonly recovery: ReadonlyArray<ZeropsMenuAction>;
  readonly recoveryReason: string | undefined;
  readonly mayConnect: boolean;
  readonly operates: boolean;
  /** Its page's word on Update (`matePageReach`). */
  readonly mayUpdate: boolean;
  readonly headHasPrimary: boolean;
}) {
  const environment = useEnvironment(environmentId);
  const server =
    environment?.connection.phase === "connected" ? environment.serverConfig?.environment : null;
  const update = useMateUpdate(environmentId, server ?? null);
  const { read: canOpenComputer } = useProjectCapabilities(projectId);
  const topology = useProjectTopology(environmentId, { metrics: mayConnect ? "current" : false });
  // A stopped operation waits on End or Continue: nothing will read the Mate until then.
  const link: MateLeadLink =
    stop === "stopped"
      ? "stopped"
      : operationStopped
        ? "away"
        : stop !== undefined || held
          ? "waiting"
          : server != null
            ? "ready"
            : connection === "not-answering" || environment?.connection.phase === "error"
              ? "away"
              : "waiting";
  const answer = update.checked === undefined ? server?.update : update.checked;
  const automatic = answer?.automatic;
  const manualEnd = update.state.phase === "updated" ? update.state : undefined;
  const completed = manualEnd
    ? JSON.stringify([manualEnd.to, manualEnd.zcp])
    : automatic?.phase === "updated" && automatic.runningVersion === server?.serverVersion
      ? automatic.runningVersion
      : undefined;
  const [opening, setOpening] = useState<{ readonly completed: string | undefined }>();
  if (opening === undefined && server != null) setOpening({ completed });
  const [justChecked, setJustChecked] = useState(false);
  const standing = mateVersionStanding({
    state: update.state,
    answer,
    justChecked,
    justUpdated:
      completed !== undefined && opening !== undefined && completed !== opening.completed,
  });

  // The disabled row keeps the last standing seen on this page as the Mate goes away.
  const [last, setLast] = useState<MateVersionStanding>();
  if (
    link === "ready" &&
    !standing.busy &&
    (standing.line !== last?.line || standing.press !== last?.press)
  ) {
    setLast(standing);
  }

  const updateSupported = server?.capabilities.mateUpdate === true;
  const checkSupported = server?.capabilities.mateUpdateCheck === true;
  const checkPress = standing.press === "check" || standing.press === "retry-check";
  const version = mateVersionRow({
    version: pageVersion,
    link,
    standing,
    last,
    failure: matePowerFailure(projectChange, restart),
    recoveryReason,
    mayUpdate:
      mayUpdate && (server == null ? operates : checkPress ? checkSupported : updateSupported),
    compact: !mayConnect,
  });

  const usage = topology.view?.services.find((service) => service.serviceId === serviceId)?.usage;
  const holdingUpdate = update.state.phase === "updating" || mateUpdateRunning(answer);
  const computerLink = holdingUpdate ? "waiting" : link;
  const failed =
    usage === undefined && (topology.error !== undefined || topology.view?.usageRead === true);
  const computer = mateComputerReading({
    link: computerLink,
    usage,
    last: useLastComputerReading(computerLink === "ready" ? usage : undefined),
    failed,
  });

  function check() {
    setJustChecked(true);
    void update.check();
  }

  async function askToUpdate(descriptor: ExecutionEnvironmentDescriptor) {
    // Update installs what the release source says now. Refresh the offer before naming it in
    // the question, so a newer release during the page's stay does not change it behind the press.
    setJustChecked(false);
    const latest = descriptor.capabilities.mateUpdateCheck ? await update.check() : answer;
    if (mateUpdateRunning(latest)) return;
    const offer = mateUpdateOffer(latest);
    if (offer === null) return;
    const restart = offer.restart;
    const confirmed = await requestConfirmDialog(mateUpdateQuestion(name, offer.mate, restart));
    if (confirmed) {
      update.update(offer.mate ?? (restart?.zcp ? offer.name : NEWEST_MATE_VERSION), restart);
    }
  }

  const primary =
    headHasPrimary || recovery.length > 0
      ? undefined
      : version.press !== undefined &&
          version.press !== "check" &&
          !version.disabled &&
          !version.busy
        ? "version"
        : computer.kind === "failed"
          ? "computer"
          : undefined;
  return {
    computer,
    computerUrl: canOpenComputer && serviceId ? serviceDashboardUrl(serviceId) : undefined,
    onCheck: check,
    onRetryComputer: topology.again,
    onUpdate: server == null ? undefined : () => void askToUpdate(server),
    primary,
    recovery,
    version,
  } as const;
}

function useLastComputerReading(reading: ZeropsServiceUsage | undefined) {
  const [last, setLast] = useState(reading);
  if (reading !== undefined && reading !== last) setLast(reading);
  return last;
}
