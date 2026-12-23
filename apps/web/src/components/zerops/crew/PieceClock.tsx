import { formatRunClock } from "@t3tools/client-runtime/zerops";
import type { CrewPieceTime } from "@t3tools/client-runtime/zerops/crew/crewPieceTime";

import { TurnClock } from "./TurnClock";

/** How long a piece has taken: by the second while it is under way, else what it took. */
export function PieceClock({ time }: { readonly time: CrewPieceTime }) {
  return "since" in time ? <TurnClock since={time.since} /> : formatRunClock(time.tookMs);
}
