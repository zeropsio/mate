import { seenDeletion, type MateRecovery, type SeenDeletion } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useState } from "react";

import { hqPlacementsAtom, hqPlacementStatusAtom } from "../state/zerops";

/** The deletion this tab watched of the Mate whose conversation is open (`seenDeletion`). */
export function useMateSeenGoing(input: {
  readonly environmentId: string | null;
  readonly projectId: string | undefined;
  readonly name: string | undefined;
  readonly standing: MateRecovery["standing"];
}): SeenDeletion {
  const placements = useAtomValue(hqPlacementsAtom);
  const placementStatus = useAtomValue(hqPlacementStatusAtom);
  const now = { ...input, placements, placementStatus };
  const [held, setHeld] = useState(() => seenDeletion(null, now));
  const seen = seenDeletion(held, now);
  if (seen !== held) setHeld(seen);
  return seen;
}
