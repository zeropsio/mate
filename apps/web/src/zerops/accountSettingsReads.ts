import {
  makeAccountSettingsReads,
  type AccountSettingsReads,
  type AccountStore,
  type SettingsReadKind,
} from "@t3tools/client-runtime/data";
import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";

import { randomUUID } from "../lib/utils";
import { browserPlatformSignals } from "./browserSignals";
import { useOfficialHq } from "./accountHq";
import { taskPressPort } from "./taskPressPort";

export const SettingsReadHostsContext = createContext<AccountSettingsReads | null>(null);

export function useAccountSettingsReads(store: AccountStore) {
  const hq = useOfficialHq();
  const { show } = useMemo(
    () => makeAccountSettingsReads(store, randomUUID, browserPlatformSignals, taskPressPort(store)),
    [store],
  );
  const [held, setHeld] = useState<{
    readonly store: AccountStore;
    readonly scope: AccountSettingsReads;
  } | null>(null);

  useLayoutEffect(
    () => () => {
      show(null);
    },
    [show],
  );
  // Only a committed organization change can end the previous scope's reads.
  useLayoutEffect(() => {
    const scope = show(hq);
    setHeld(scope === null ? null : { store, scope });
  }, [hq, show, store]);

  if (hq === null || held?.store !== store) return null;
  const { target } = held.scope;
  return target.orgId === hq.orgId && target.api === hq.api ? held.scope : null;
}

export function useSettingsReadHost<Kind extends SettingsReadKind>(kind: Kind) {
  const scope = useContext(SettingsReadHostsContext);
  return scope?.settingsReadHost(scope.target.api, kind) ?? null;
}
