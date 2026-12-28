/**
 * A Stage's settings' writes: its source (`set-stage-source`, `null` for main) and its After merge
 * rule (`set-stage-rule`, `null` for as the project's), by the Stage's environment name. HQ's
 * navigation then carries the Stage as it is; a refusal is said in its own words.
 */
import type { HqFollowValue } from "@t3tools/shared/hqFollow";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useCallback, useMemo, useState } from "react";

import { useCompactProjectFlows } from "./projectFlows";
import {
  stageTroubleSaid,
  type StageAsked,
  type StageRecord,
  type StageWriteTrouble,
} from "./stage.logic";

import { captureAccountLifetime } from "./accountLifetime";
import { useAccountOperations } from "./accountOperations";
import { useAccountData } from "./ZeropsAccountData";
import { submitZeropsWrite, type ZeropsWrite } from "./zeropsWrite";

export interface StageSettingsWrites {
  readonly saveSource: (branch: string | null) => Promise<boolean>;
  readonly saveRule: (value: HqFollowValue | null) => void;
  /** Which write is on its way. */
  readonly saving: "source" | "rule" | null;
  /** The last write's trouble in words, until the Stage shows what it asked for. */
  readonly trouble: string | null;
}

export function useStageSettings(appId: string, stage: StageRecord): StageSettingsWrites {
  const { environment } = stage;
  const operations = useAccountOperations();
  const { orgId } = useAccountData();
  const [saving, setSaving] = useState<StageSettingsWrites["saving"]>(null);
  const [trouble, setTrouble] = useState<StageWriteTrouble | null>(null);
  const send = useCallback(
    async (asked: StageAsked, write: ZeropsWrite): Promise<boolean> => {
      // A sign-out mid-flight must not write state back onto the next account.
      const isCurrent = captureAccountLifetime();
      setSaving(asked.what);
      setTrouble(null);
      try {
        await submitZeropsWrite(operations, orgId, write);
        return true;
      } catch (cause) {
        if (isCurrent()) setTrouble({ words: zeropsErrorMessage(cause), asked });
        return false;
      } finally {
        if (isCurrent()) setSaving(null);
      }
    },
    [operations, orgId],
  );
  const saveSource = useCallback(
    (branch: string | null) =>
      send(
        { what: "source", branch },
        { kind: "set-stage-source", appId, name: environment, branch },
      ),
    [appId, environment, send],
  );
  const saveRule = useCallback(
    (value: HqFollowValue | null) => {
      void send(
        { what: "rule", value },
        { kind: "set-stage-rule", appId, name: environment, value },
      );
    },
    [appId, environment, send],
  );
  return { saveSource, saveRule, saving, trouble: stageTroubleSaid(trouble, stage) };
}

/**
 * The Stage HQ records in `projectId`, of the application `appId`: its source, rule and selection
 * with its environment's name; none for another place, or before HQ carries it.
 */
export function useStageRecord(
  appId: string,
  projectId: string | undefined,
): StageRecord | undefined {
  const flow = useCompactProjectFlows(useMemo(() => [appId], [appId])).flows.get(appId);
  if (projectId === undefined) return undefined;
  const input = flow?.environmentInputs.find(
    (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
  return input?.stage === undefined
    ? undefined
    : { ...input.stage, environment: input.environment };
}
