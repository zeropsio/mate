/**
 * The name, colour and face of the Mate the directory names for a panel's environment.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { activityOfNow, mateFaceFor } from "@t3tools/client-runtime/data";
import { mateIdentityPose, zeropsMateAt } from "../../zerops/mateIdentities";
import { useNowMs } from "../../zerops/useNowMs";
import { useMatesActivity } from "../../zerops/useZeropsAgentActivity";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";

export function useMateOnPanel(environmentId: EnvironmentId | undefined) {
  const mates = useZeropsMateDirectory();
  const activity = useMatesActivity();
  const nowMs = useNowMs();
  const whoLivesHere = environmentId === undefined ? null : zeropsMateAt(mates, environmentId);
  const identity = whoLivesHere?.kind === "mate" ? whoLivesHere.mate : undefined;
  // What it does now, where its attention is a word of now.
  const live =
    environmentId === undefined ? undefined : activityOfNow(activity.ofEnvironment(environmentId));
  if (identity === undefined) return undefined;
  return {
    name: identity.name,
    tint: identity.tint,
    shape: identity.shape,
    // Asleep until its socket is up or HQ's live word says what it does, as the lists draw it.
    face: mateFaceFor(
      identity.connected || live !== undefined,
      live,
      mateIdentityPose(identity, nowMs),
    ),
  };
}
