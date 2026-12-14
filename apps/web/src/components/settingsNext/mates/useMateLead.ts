import type { HqOperationStanding, MateProjectChange } from "@t3tools/client-runtime/data";
import type { MateStopStanding } from "@t3tools/client-runtime/data/projections/mate";
import type { ExecutionEnvironmentDescriptor, EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";

import type { ZeropsMenuAction } from "~/components/zerops/ZeropsProjectMenu";
import { askConfirm } from "~/confirmDialog";
import { useEnvironment } from "~/state/environments";
import { mateUpdateQuestion, NEWEST_MATE_VERSION } from "~/zerops/mateUpdate";
import { useMateUpdate } from "~/zerops/useMateUpdate";

import {
  matePowerFailure,
  mateUpdateAnswer,
  mateUpdateOffer,
  mateVersionRow,
  mateVersionStanding,
  type MateLeadLink,
  type MateVersionStanding,
} from "./mateLead.logic";
import type { MateConnection } from "@t3tools/client-runtime/data/mateStatus";

export function useMateLead({
  connection,
  environmentId,
  name,
  version: pageVersion,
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
  readonly connection: MateConnection | undefined;
  readonly environmentId: EnvironmentId | null;
  readonly name: string;
  /** Its version as its page reads it (`matePage`). */
  readonly version: string | undefined;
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
  const answer = mateUpdateAnswer(server, update.checked);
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

  function check() {
    setJustChecked(true);
    void update.check();
  }

  async function askToUpdate(descriptor: ExecutionEnvironmentDescriptor) {
    // Update installs what the release source says now. Refresh the offer before naming it in
    // the question, so a newer release during the page's stay does not change it behind the press.
    setJustChecked(false);
    const latest = descriptor.capabilities.mateUpdateCheck ? await update.check() : answer;
    const offer = mateUpdateOffer(latest);
    if (offer === null) return;
    const restart = offer.restart;
    const targets = offer.targets;
    const confirmed = await askConfirm(
      mateUpdateQuestion(
        name,
        offer.mate,
        restart,
        latest?.loader?.policy === "hold",
        targets === undefined ? undefined : { zcp: targets.zcp },
      ),
    );
    if (confirmed) {
      update.update(
        offer.mate ?? (restart?.zcp || targets?.zcp ? offer.name : NEWEST_MATE_VERSION),
        restart,
        targets,
      );
    }
  }

  /** Stops the run the Mate's update waits on; the update goes once the Mate proves idle. */
  function stopHeld() {
    if (standing.stops !== undefined) update.stop(standing.stops);
  }

  const primary =
    headHasPrimary || recovery.length > 0
      ? undefined
      : version.press !== undefined &&
          version.press !== "check" &&
          !version.disabled &&
          !version.busy
        ? "version"
        : undefined;
  return {
    onCheck: check,
    onStopHeld: stopHeld,
    onUpdate: server == null ? undefined : () => void askToUpdate(server),
    primary,
    version,
  } as const;
}
