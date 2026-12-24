/**
 * The Mate's words while it is away and its press, for the one place a design or the list says
 * them: the route's voice (`mateVoice`) as the banner over the composer says it, with the press
 * that banner offers: Start or Restart its container where the person may, else ask it again.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { askAgainLabel } from "@t3tools/client-runtime/zerops/environments";
import { useMemo } from "react";

import { useTryMateAgain } from "~/zerops/accountEnvironments";
import { mateOf, type MateAway } from "~/zerops/designs/useMateAway";
import { useReviveFailedMate } from "~/zerops/mateRestart";
import { mateRecoveryActionLabel } from "~/zerops/mateRecovery.logic";
import { useMateVoice } from "~/zerops/mateVoiceContext";
import { useZeropsMateDirectory } from "~/zerops/useZeropsMates";

import { useMateRecoveryAction } from "../../useMateRecoveryAction";

export function useMateAwayPress(environmentId: EnvironmentId | null): MateAway | null {
  const voice = useMateVoice();
  const mate = mateOf(useZeropsMateDirectory(), environmentId);
  const { act, busy } = useMateRecoveryAction(mate?.projectId ?? null);
  const tryAgain = useTryMateAgain();
  const revive = useReviveFailedMate();
  const serviceId = mate?.serviceId;
  return useMemo((): MateAway | null => {
    if (voice.surface === "none" || voice.text === null || environmentId === null) return null;
    // A line of the head, not a sentence: "Juno is stopped", "Reconnecting to Juno…".
    const words = (voice.headline ?? voice.text).replace(/(?<!\.)\.$/u, "");
    const container = voice.actions.includes("start")
      ? "start"
      : voice.actions.includes("restart")
        ? "restart"
        : null;
    if (container !== null && act !== undefined)
      return {
        words,
        press: {
          label: mateRecoveryActionLabel(container, busy),
          onPress: () => void act(container),
          busy,
        },
      };
    const again = askAgainLabel(voice.actions);
    return {
      words,
      press:
        again === null
          ? null
          : {
              label: again,
              // A container that failed is stopped and started; any other Mate is asked again.
              onPress: () => {
                if (!revive(serviceId)) tryAgain(environmentId);
              },
            },
    };
  }, [act, busy, environmentId, revive, serviceId, tryAgain, voice]);
}
