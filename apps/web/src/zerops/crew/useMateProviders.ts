import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";

import { useServerConfigs } from "~/state/entities";

const NONE_READ: ReadonlyArray<ServerProvider> = [];

/** A Mate's logins with their catalogs, which name what its crewmates run on; none before they are read. */
export const useMateProviders = (environmentId: EnvironmentId): ReadonlyArray<ServerProvider> =>
  useServerConfigs().get(environmentId)?.providers ?? NONE_READ;
