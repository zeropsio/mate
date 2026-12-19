import type { HourClock } from "@t3tools/shared/dateWords";
import { useMemo } from "react";

import { formatReleaseMoment, personClock } from "../timestampFormat";
import { useClientSettings } from "./useSettings";

/** The person's clock, which every time of day on a screen is said on. */
export const useHourClock = (): HourClock =>
  useClientSettings((settings) => personClock(settings.timestampFormat));

/** When a release went out, on the clock the person chose (`formatReleaseMoment`). */
export function useReleaseMoment(): (at: string | undefined) => string | undefined {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useMemo(
    () => (at) =>
      at === undefined ? undefined : formatReleaseMoment(at, timestampFormat) || undefined,
    [timestampFormat],
  );
}
