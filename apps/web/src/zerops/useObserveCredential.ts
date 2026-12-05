/** Opening this page demands read-only observation metadata. */
import { observeCredential, type ObserveCredentialRead } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useLayoutEffect, useMemo } from "react";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useHqDetailTarget } from "./useHqDetailTarget";

const UNREAD = Atom.make<ObserveCredentialRead>({
  metadata: { state: "unread" },
});

export function useObserveCredential(projectId: string | null) {
  const { store: account, key: target } = useHqDetailTarget("mate", projectId);
  const key = useMemo(
    () => (target === null ? null : { orgId: target.orgId, projectId: target.id }),
    [target],
  );
  const host = useSettingsReadHost("observeCredential");
  const state = useAtomValue(
    account === null || key === null ? UNREAD : account.data.project(observeCredential, key),
  );
  useLayoutEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  return {
    state,
    available: host !== null && key !== null,
    again: () => {
      if (host !== null && key !== null) host.again(key);
    },
  };
}
