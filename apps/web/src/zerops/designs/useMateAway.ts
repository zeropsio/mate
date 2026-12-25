/**
 * A Mate that does not answer, as its designs know it (`mateAwayBy`): the route stands its Mate's
 * stage in place of the conversation with more to say than that it opens (`MateNotHere`), the
 * route's one voice of its link (`mateVoice`, the words the banner over the composer says) speaks, or
 * the conversation has been waited for long (`useLongWait`). An opening and a blip read nothing through HQ. Its words and press are the banner's
 * (`mateAwayLine`) or the stage's.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { createContext, use, useMemo } from "react";

import { zeropsMateAt } from "../mateIdentities";
import { useLongWait } from "../conversationWaits";
import { mateAwayBy } from "../mateOpeningStage";
import { useMateVoice } from "../mateVoiceContext";
import { useMateDesignsReadable } from "../useMateReadOnly";
import { useZeropsMateDirectory } from "../useZeropsMates";

/** Whether the designs are read through HQ: the Mate away, and who may read them there. */
export interface MateAwayRead {
  /** The voice of the Mate's link speaks: it is asleep, starting, updating or unreachable. */
  readonly away: boolean;
  /** The Mate's application, where HQ holds the project's designs; null while unknown. */
  readonly appId: string | null;
  /** The person may open this Mate's designs (`useMateDesignsReadable`). */
  readonly readable: boolean;
}

/**
 * The route stands the Mate's stage where its conversation would be, and no conversation is about to
 * come: nothing of the Mate is here, its designs neither.
 */
export const MateNotHere = createContext(false);

const mateOf = (
  directory: ReturnType<typeof useZeropsMateDirectory>,
  environmentId: EnvironmentId | null,
) => {
  const at = environmentId === null ? null : zeropsMateAt(directory, environmentId);
  return at?.kind === "mate" ? at.mate : null;
};

export function useMateAwayRead(environmentId: EnvironmentId | null): MateAwayRead {
  const voice = useMateVoice();
  const notHere = use(MateNotHere);
  const mate = mateOf(useZeropsMateDirectory(), environmentId);
  const readable = useMateDesignsReadable(mate?.projectId ?? null);
  const longWait = useLongWait(mate?.projectId);
  const away = notHere || longWait || mateAwayBy(voice);
  const appId = mate?.groupId ?? null;
  return useMemo(() => ({ away, appId, readable }), [appId, away, readable]);
}
