import type { HourClock } from "@t3tools/shared/dateWords";

import { personClock } from "../timestampFormat";
import { useClientSettings } from "./useSettings";

/** The person's clock, which every time of day on a screen is said on. */
export const useHourClock = (): HourClock =>
  useClientSettings((settings) => personClock(settings.timestampFormat));
