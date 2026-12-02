/** When a person answered an ask, as its card's told line says it. */
import { useCallback } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";

/** When a person answered, in the reader's day-aware time. */
export function useAnsweredAt(): (at: number) => string {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useCallback(
    (at: number) => formatDayAwareTimestamp(new Date(at).toISOString(), timestampFormat),
    [timestampFormat],
  );
}
