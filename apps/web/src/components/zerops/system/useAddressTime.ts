import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { addressTime } from "../browserSites.logic";

/** Place and version lines read their moments on the clock the person chose in Settings. */
export function useAddressTime() {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useMemo(() => addressTime(timestampFormat), [timestampFormat]);
}
