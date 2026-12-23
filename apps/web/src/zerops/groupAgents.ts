/**
 * The agents a project's Mates are signed in with, as HQ records them (`applicationAgents`), so a
 * Mate born into that project offers the same ones instead of the platform's whole menu. HQ's list
 * is held already, so a press waits for nothing. With none known the import leaves `ZCP_AGENTS` out
 * and the container offers every agent.
 */
import { RegistryContext } from "@effect/atom-react";
import { applicationAgents } from "@t3tools/client-runtime/data/projections/mate";
import { BirthAgent } from "@t3tools/client-runtime/zerops";
import { useCallback, useContext } from "react";

import { useAccountDataOptional } from "./ZeropsAccountData";

export type GroupAgents = (appId: string | undefined) => ReadonlyArray<BirthAgent>;

export function useGroupAgents(): GroupAgents {
  const registry = useContext(RegistryContext);
  const account = useAccountDataOptional();
  return useCallback(
    (appId) => {
      const orgId = account?.orgId ?? null;
      if (account === null || orgId === null || appId === undefined) return [];
      const { byMate } = registry.get(account.data.project(applicationAgents, { orgId, appId }));
      const signedIn = new Set(Object.values(byMate).flat());
      return BirthAgent.literals.filter((agent) => signedIn.has(agent));
    },
    [account, registry],
  );
}
