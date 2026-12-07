import { ForwardCompatibleArray } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";
import * as Schema from "effect/Schema";

import { storedValue } from "./lib/storedState";

export const PROVIDER_UPDATE_DISMISSALS_STORAGE_KEY = "t3code:provider-update-dismissals:v1";

const providerUpdateDismissals = storedValue(
  PROVIDER_UPDATE_DISMISSALS_STORAGE_KEY,
  Schema.Struct({ keys: ForwardCompatibleArray(Schema.String) }),
  { keys: [] },
);

export function useDismissedProviderUpdateNotificationKeys() {
  const [dismissals, setDismissals] = providerUpdateDismissals.useValue();
  const dismissedKeys = dismissals.keys;

  const dismissedKeySet = useMemo(() => new Set(dismissedKeys), [dismissedKeys]);

  const dismissNotificationKey = useCallback(
    (key: string) => {
      const trimmedKey = key.trim();
      if (trimmedKey.length === 0 || dismissedKeySet.has(trimmedKey)) {
        return;
      }

      setDismissals({
        keys: [...dismissedKeys, trimmedKey],
      });
    },
    [dismissedKeySet, dismissedKeys, setDismissals],
  );

  return {
    dismissedNotificationKeys: dismissedKeySet,
    dismissNotificationKey,
  };
}
