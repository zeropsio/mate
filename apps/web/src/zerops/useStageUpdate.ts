/**
 * A Stage's *Update*: builds it from its source's head now, one HQ write (`update-stage`) by the
 * Stage's environment name. HQ's answer is the press's end; its navigation then says the Stage
 * builds, and Behind leaves once it runs its source's head. A refusal is said in its own words.
 * Each Stage's Update is its own (`stageUpdateStarted`): one on its way holds only its own Stage.
 */
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useCallback, useState } from "react";

import { captureAccountLifetime } from "./accountLifetime";
import { useAccountOperations } from "./accountOperations";
import { stageUpdateEnded, stageUpdateStarted, type StageUpdatesState } from "./stage.logic";
import { useAccountData } from "./ZeropsAccountData";
import { submitZeropsWrite } from "./zeropsWrite";

export interface StageUpdates {
  readonly update: (environment: string) => void;
  /** Each Stage's Update on its way, or why its last one failed, by its environment name. */
  readonly stages: StageUpdatesState;
}

export function useStageUpdate(appId: string): StageUpdates {
  const operations = useAccountOperations();
  const { orgId } = useAccountData();
  const [stages, setStages] = useState<StageUpdatesState>({});
  const update = useCallback(
    (environment: string) => {
      const next = stageUpdateStarted(stages, environment);
      if (next === null) return;
      // A sign-out mid-flight must not write state back onto the next account.
      const isCurrent = captureAccountLifetime();
      setStages((current) => stageUpdateStarted(current, environment) ?? current);
      void submitZeropsWrite(operations, orgId, { kind: "update-stage", appId, name: environment })
        .then(
          () => null,
          (cause: unknown) => zeropsErrorMessage(cause),
        )
        .then((words) => {
          if (isCurrent()) setStages((current) => stageUpdateEnded(current, environment, words));
        });
    },
    [appId, operations, orgId, stages],
  );
  return { update, stages };
}
