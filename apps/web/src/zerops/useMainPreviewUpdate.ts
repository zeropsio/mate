/**
 * A Mate's main preview's presses, its stage's: Hold, Keep it on the latest main and Update, each
 * one account operation (`mateStageWrite`), which its ⋯ menu (`stageMenuOffers`) and its pop's
 * Update both send. HQ's answer is a press's end; after an Update its main preview says it builds,
 * and Behind main leaves once HQ no longer holds it behind. Until the answer the pop's Update says
 * it is updating and takes no second one; a refusal is said in its own words.
 */
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useCallback, useState } from "react";

import { captureAccountLifetime } from "./accountLifetime";
import { useAccountOperationsOptional } from "./accountOperations";
import { useAccountDataOptional } from "./accountData";
import { submitZeropsWrite, type ZeropsWrite } from "./zeropsWrite";

/** A press on a Mate's stage: hold it where it is, keep it on the latest main, or update it once. */
export type StagePress = "hold" | "follow" | "update";

/** The operation a press on a Mate's stage sends: Update, or Hold and Follow setting `follows`. */
export function mateStageWrite(press: StagePress, projectId: string): ZeropsWrite {
  return press === "update"
    ? { kind: "update-mate-stage", projectId }
    : { kind: "set-mate-stage-follows", projectId, follows: press === "follow" };
}

export interface MainPreviewUpdate {
  readonly update: () => void;
  readonly updating: boolean;
  /** Why the last one failed; `null` when none did. */
  readonly trouble: string | null;
}

/**
 * None to update before its Mate's project is known (`mateProjectId` undefined), nor outside an
 * account: a change's card also stands where the session is read without one (a turn's report).
 */
export function useMainPreviewUpdate(mateProjectId: string | undefined): MainPreviewUpdate {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const [updating, setUpdating] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const update = useCallback(() => {
    if (updating || mateProjectId === undefined || operations === null || orgId === undefined)
      return;
    // A sign-out mid-flight must not write state back onto the next account.
    const isCurrent = captureAccountLifetime();
    setUpdating(true);
    setTrouble(null);
    void submitZeropsWrite(operations, orgId, mateStageWrite("update", mateProjectId))
      .catch((cause: unknown) => {
        if (isCurrent()) setTrouble(zeropsErrorMessage(cause));
      })
      .finally(() => {
        if (isCurrent()) setUpdating(false);
      });
  }, [mateProjectId, operations, orgId, updating]);
  return { update, updating, trouble };
}
