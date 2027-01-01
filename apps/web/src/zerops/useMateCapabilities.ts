import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

/** What the connected Mate's server says it can do; `undefined` while it is not connected. */
export function useMateCapabilities(environmentId: EnvironmentId) {
  return useEnvironment(environmentId)?.serverConfig?.environment.capabilities;
}
