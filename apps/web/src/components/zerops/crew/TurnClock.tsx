import { formatRunClock } from "@t3tools/client-runtime/zerops";

import { useSecondsNowMs } from "~/zerops/useNowMs";

/** How long a crewmate's turn has run, by the second. */
export function TurnClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  const ms = nowMs - Date.parse(since);
  return Number.isNaN(ms) ? null : formatRunClock(Math.max(0, ms));
}
