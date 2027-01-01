import { useCallback, useMemo } from "react";
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { mateHealthAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import { ContainerPress } from "./zerops/ContainerPress";
import { useMateRecoveryAction } from "./zerops/useMateRecoveryAction";
import { useReviveFailedMate } from "../zerops/mateRestart";
import { useTryMateAgain } from "../zerops/accountEnvironments";
import { zeropsMateAt, type ZeropsMateDirectory } from "../zerops/mateIdentities";
import type { WebMateVoice } from "../zerops/mateNoticeVoice";
import { mateAwayLine } from "../zerops/mateRecovery.logic";
import type { ComposerBannerStackItem } from "./chat/ComposerBannerStack";
import { useComputerDoorBanner } from "./chat/ComputerDoorBanner";
import { mateHealthBannerItem } from "./chat/MateHealthBanner";
import { servicesNotBuiltBannerItem } from "./chat/ServicesNotBuiltBanner";
import { useMateServicesNotBuilt } from "./zerops/MateServicesNotBuilt";
import { useComputersInWords } from "./zerops/useComputerDoor";
import {
  environmentConnectionBannerItem,
  mateVoiceBannerItem,
} from "./chat/EnvironmentConnectionBanner";

export type EnvironmentUnavailableState = {
  readonly environmentId: EnvironmentId;
  readonly connection: EnvironmentConnectionPresentation;
};

/** The notices of the Mate's link, its services that never built and its health, in the composer's card (`systemComposerBannerItems` in `ConversationView`). */
export function useSystemComposerBannerItems({
  zeropsMates,
  environmentId,
  mateLinkVoice,
  activeEnvironmentUnavailableState,
  reconnectWarningGraceElapsed,
  handleReconnectActiveEnvironment,
}: {
  zeropsMates: ZeropsMateDirectory;
  environmentId: EnvironmentId;
  mateLinkVoice: WebMateVoice;
  activeEnvironmentUnavailableState: EnvironmentUnavailableState | null;
  reconnectWarningGraceElapsed: boolean;
  handleReconnectActiveEnvironment: (environmentId: EnvironmentId) => Promise<void>;
}) {
  const reviveFailedMate = useReviveFailedMate();
  const recoveryMate = zeropsMateAt(zeropsMates, environmentId);
  const mateRecoveryAction = useMateRecoveryAction(
    recoveryMate.kind === "mate" ? (recoveryMate.mate.projectId ?? null) : null,
  );
  const tryMateAgain = useTryMateAgain();
  const healthRead = useAtomValue(
    mateHealthAtom(recoveryMate.kind === "mate" ? (recoveryMate.mate.projectId ?? "") : ""),
  );
  const mateProjectId =
    recoveryMate.kind === "mate" ? (recoveryMate.mate.projectId ?? undefined) : undefined;
  const notBuilt = useMateServicesNotBuilt(mateProjectId);
  const computerDoor = useComputerDoorBanner(
    useComputersInWords(environmentId, mateProjectId),
    recoveryMate.kind === "mate" ? recoveryMate.mate.name : "",
  );
  const routeServiceId = recoveryMate.kind === "mate" ? recoveryMate.mate.serviceId : undefined;
  // A container that failed is stopped and started; any other Mate is asked again, its exchange as
  // well as its link.
  const retry = useCallback(() => {
    if (!reviveFailedMate(routeServiceId)) tryMateAgain(environmentId);
  }, [environmentId, reviveFailedMate, routeServiceId, tryMateAgain]);
  // The same words and press, for the one line the Design tab says them on.
  const mateAway = useMemo(() => {
    if (recoveryMate.kind !== "mate") return null;
    const line = mateAwayLine({
      voice: mateLinkVoice,
      presses: mateRecoveryAction.presses,
      busy: mateRecoveryAction.busy,
      onRetry: retry,
    });
    // A press held now says why beside it, which the line's own button has no place for.
    return line?.press?.held === undefined
      ? line
      : { ...line, press: null, control: <ContainerPress {...line.press} /> };
  }, [
    mateLinkVoice,
    mateRecoveryAction.presses,
    mateRecoveryAction.busy,
    recoveryMate.kind,
    retry,
  ]);
  const systemComposerBannerItems = useMemo<ComposerBannerStackItem[]>(() => {
    const items: ComposerBannerStackItem[] = [];
    const unavailableConnection = activeEnvironmentUnavailableState?.connection ?? null;
    const environmentReconnecting =
      unavailableConnection !== null &&
      (unavailableConnection.phase === "connecting" ||
        unavailableConnection.phase === "reconnecting");
    const suppressUnavailableBanner = environmentReconnecting && !reconnectWarningGraceElapsed;
    // A Mate's link speaks with one voice, the route's (`mateVoice`): its banner, not the
    // connection's.
    const routeMateAt = zeropsMateAt(zeropsMates, environmentId);
    if (routeMateAt.kind === "mate") {
      const banner = mateVoiceBannerItem({
        environmentId,
        voice: mateLinkVoice,
        presses: mateRecoveryAction.presses,
        busy: mateRecoveryAction.busy,
        recoveryFeedback: mateRecoveryAction.feedback,
        projectUrl: routeMateAt.mate.projectUrl,
        onRetry: retry,
        projects: <Link to="/zerops" />,
      });
      if (banner !== null) items.push(banner);
      const notBuiltBanner =
        mateProjectId === undefined ? null : servicesNotBuiltBannerItem(mateProjectId, notBuilt);
      if (notBuiltBanner !== null) items.push(notBuiltBanner);
      const healthBanner = mateHealthBannerItem({
        name: routeMateAt.mate.name,
        read: healthRead,
        projectUrl: routeMateAt.mate.projectUrl,
      });
      if (healthBanner !== null) items.push(healthBanner);
      return items;
    }
    if (activeEnvironmentUnavailableState && unavailableConnection && !suppressUnavailableBanner) {
      const { environmentId } = activeEnvironmentUnavailableState;
      const mateAt = zeropsMateAt(zeropsMates, environmentId);
      const banner = environmentConnectionBannerItem({
        environmentId,
        connection: unavailableConnection,
        mateName: mateAt.kind === "mate" ? mateAt.mate.name : null,
        onRetry: () => void handleReconnectActiveEnvironment(environmentId),
      });
      if (banner !== null) items.push(banner);
    }
    return items;
  }, [
    activeEnvironmentUnavailableState,
    environmentId,
    mateLinkVoice,
    healthRead,
    mateProjectId,
    notBuilt,
    mateRecoveryAction.presses,
    mateRecoveryAction.busy,
    mateRecoveryAction.feedback,
    reconnectWarningGraceElapsed,
    retry,
    handleReconnectActiveEnvironment,
    zeropsMates,
  ]);
  // What the Mate's turn stopped on stands over what only holds for the Mate.
  const items =
    computerDoor === null
      ? systemComposerBannerItems
      : [computerDoor, ...systemComposerBannerItems];
  return { items, mateAway };
}
