import { hqRepoGovernance, type RepoGovernanceProjection } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useLayoutEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { useHqDetailTarget } from "./useHqDetailTarget";

const EMPTY = Atom.make<RepoGovernanceProjection>({ wanted: false, of: {} });

export function useRepoGovernance(appId: string | null) {
  const { store, key: target } = useHqDetailTarget("app", appId);
  const key = useMemo(
    () => (target === null ? null : { orgId: target.orgId, appId: target.id }),
    [target],
  );
  const host = useSettingsReadHost("repoGovernance");
  const { wanted, of } = useAtomValue(
    store === null || key === null ? EMPTY : store.data.project(hqRepoGovernance, key),
  );
  useLayoutEffect(() => {
    if (wanted && host !== null && key !== null) return host.demand(key);
  }, [host, key, wanted]);
  const again = useCallback(() => {
    if (key !== null) host?.again(key);
  }, [host, key]);
  return { of, again };
}
