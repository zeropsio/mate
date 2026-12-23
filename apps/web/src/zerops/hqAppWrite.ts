/** A dialog waits for HQ's answer to one application verb, preserving its refusal. */
import { KEPT_GIT_UNCONFIRMED } from "@t3tools/client-runtime/data";
import type { AccountOperations } from "./accountOperations";

type AppWrite = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { readonly kind: "answer-kept-git" }
>;

export async function submitHqAppWrite(
  operations: AccountOperations,
  intent: AppWrite,
  requestId?: string,
): Promise<void> {
  const { progress, evidence } = await operations.submit(intent, requestId);
  switch (progress.stage) {
    case "refused":
      throw new Error(progress.reason);
    case "unsent":
      throw new Error(progress.reason ?? "No answer right now.");
    case "uncertain":
      throw new Error(KEPT_GIT_UNCONFIRMED);
    case "unresolved":
      throw new Error(progress.reason ?? progress.nextAction ?? "Check the project.");
    case "done":
      if (progress.outcome !== "succeeded")
        throw new Error(progress.reason ?? evidence ?? "It couldn't be done.");
      return;
    default:
      throw new Error("There is no answer yet.");
  }
}
