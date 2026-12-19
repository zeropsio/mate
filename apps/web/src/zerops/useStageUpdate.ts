/**
 * A Stage's *Update*: builds it from its source's head now, one HQ write (`update-stage`) by the
 * Stage's environment name. HQ's answer is the press's end; its navigation then says the Stage
 * builds, and Behind leaves once it runs its source's head. A refusal is said in its own words.
 */
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useCallback, useState } from "react";

import { captureAccountLifetime } from "./accountLifetime";
import { useAccountOperations } from "./accountOperations";
import { useAccountData } from "./ZeropsAccountData";
import { submitZeropsWrite } from "./zeropsWrite";

export interface StageUpdates {
  readonly update: (environment: string) => void;
  /** The Stage whose Update is on its way, by its environment name. */
  readonly updating: string | null;
  /** Why the last one failed, and on which Stage; `null` when none did. */
  readonly trouble: { readonly environment: string; readonly words: string } | null;
}

export function useStageUpdate(appId: string): StageUpdates {
  const operations = useAccountOperations();
  const { orgId } = useAccountData();
  const [updating, setUpdating] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<StageUpdates["trouble"]>(null);
  const update = useCallback(
    (environment: string) => {
      if (updating !== null) return;
      // A sign-out mid-flight must not write state back onto the next account.
      const isCurrent = captureAccountLifetime();
      setUpdating(environment);
      setTrouble(null);
      void submitZeropsWrite(operations, orgId, { kind: "update-stage", appId, name: environment })
        .catch((cause: unknown) => {
          if (isCurrent()) setTrouble({ environment, words: zeropsErrorMessage(cause) });
        })
        .finally(() => {
          if (isCurrent()) setUpdating(null);
        });
    },
    [appId, operations, orgId, updating],
  );
  return { update, updating, trouble };
}
