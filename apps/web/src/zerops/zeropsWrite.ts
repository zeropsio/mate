/**
 * A Zerops write a surface asks for, as one of the account's operations: submitted in the open
 * organization, rejected with what to tell the person. It resolves once Zerops took the write
 * (`submitZeropsWrite`) or once the write ended (`finishZeropsWrite`).
 */
import { ownTrouble, type OperationProgress } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";

import { HQ_UNFOLLOWED, type AccountOperations } from "./accountOperations";

type Intent = Parameters<AccountOperations["submit"]>[0];

/** An intent of the open organization: its `orgId` is the account's to add. */
export type ZeropsWrite = Intent extends infer Each
  ? Each extends { readonly orgId: string }
    ? Omit<Each, "orgId">
    : never
  : never;

/** What the person is told of a write Zerops did not take, or ended failed; `null` otherwise. */
export function writeTrouble(progress: OperationProgress, evidence: string | null): string | null {
  switch (progress.stage) {
    case "refused":
      return progress.reason;
    case "unsent":
      return progress.reason ?? "Zerops did not take the change. Try again.";
    case "uncertain":
      return evidence ?? HQ_UNFOLLOWED;
    case "unresolved":
      return `${progress.nextAction ?? "Check it in Platform"}.`;
    case "done":
      return progress.outcome === "succeeded"
        ? null
        : (progress.reason ?? evidence ?? "Zerops could not do it.");
    default:
      return null;
  }
}

/** What the surface that pressed says of it: a lost answer is told by the press itself. */
export const pressTrouble = (cause: unknown): string | null =>
  ownTrouble(zeropsErrorMessage(cause)) ?? null;

export async function submitZeropsWrite(
  operations: AccountOperations,
  orgId: string | null,
  write: ZeropsWrite,
): Promise<{ readonly requestId: string; readonly progress: OperationProgress }> {
  if (orgId === null) throw new Error("No organization is open.");
  const { requestId, progress, evidence } = await operations.submit({
    ...write,
    orgId,
  } as Intent);
  const trouble = writeTrouble(progress, evidence);
  if (trouble !== null) throw new Error(trouble);
  return { requestId, progress };
}

/** Submits a write and follows it to its end: rejected where Zerops took it and then failed. */
export async function finishZeropsWrite(
  operations: AccountOperations,
  orgId: string,
  write: ZeropsWrite,
): Promise<void> {
  const { requestId } = await submitZeropsWrite(operations, orgId, write);
  const end = await operations.untilEnd(requestId, orgId);
  const trouble = end.stage === "unobserved" ? HQ_UNFOLLOWED : writeTrouble(end, null);
  if (trouble !== null) throw new Error(trouble);
}
