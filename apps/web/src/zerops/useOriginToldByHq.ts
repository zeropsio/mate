import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

/** Whether HQ tells this Mate itself what it keeps of an asked origin; an older Mate waits on a client's answer. */
export function useOriginToldByHq(environmentId: EnvironmentId): boolean {
  return (
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.originTold === true
  );
}
