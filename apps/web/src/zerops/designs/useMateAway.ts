/**
 * A Mate that does not answer, as its designs know it: the route's one voice of its link
 * (`mateVoice`, the words the banner over the composer says) speaks. Silent voice, nothing here
 * either, so a blip reads nothing through HQ. Its words and press: `useMateAwayPress`.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { zeropsMateAt } from "../mateIdentities";
import { useMateVoice } from "../mateVoiceContext";
import { useMateDesignsReadable } from "../useMateReadOnly";
import { useZeropsMateDirectory } from "../useZeropsMates";

/** What the designs say while their Mate is away, and the one press that brings it back. */
export interface MateAway {
  readonly words: string;
  readonly press: {
    readonly label: string;
    readonly onPress: () => void;
    readonly busy?: boolean;
  } | null;
}

/** Whether the designs are read through HQ: the Mate away, and who may read them there. */
export interface MateAwayRead {
  /** The voice of the Mate's link speaks: it is asleep, starting, updating or unreachable. */
  readonly away: boolean;
  /** The Mate's application, where HQ holds the project's designs; null while unknown. */
  readonly appId: string | null;
  /** The person may open this Mate's designs (`useMateDesignsReadable`). */
  readonly readable: boolean;
}

export const mateOf = (
  directory: ReturnType<typeof useZeropsMateDirectory>,
  environmentId: EnvironmentId | null,
) => {
  const at = environmentId === null ? null : zeropsMateAt(directory, environmentId);
  return at?.kind === "mate" ? at.mate : null;
};

export function useMateAwayRead(environmentId: EnvironmentId | null): MateAwayRead {
  const voice = useMateVoice();
  const mate = mateOf(useZeropsMateDirectory(), environmentId);
  const readable = useMateDesignsReadable(environmentId);
  const away = voice.surface !== "none" && voice.text !== null;
  const appId = mate?.groupId ?? null;
  return useMemo(() => ({ away, appId, readable }), [appId, away, readable]);
}
