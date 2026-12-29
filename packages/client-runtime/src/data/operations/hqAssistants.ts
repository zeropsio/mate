/**
 * The writes of connected apps (mate-hq `spec/assistants.md`): a person lets an app in from its
 * approval page (`POST /api/assistants`), removes one (`DELETE /api/assistants/:id`), and an Owner or
 * Admin lets members connect apps or not (`PUT /api/org/assistants`). HQ answers each at once; the
 * navigation value `assistants` then shows it.
 *
 * @module data/operations/hqAssistants
 */
import type { HqAssistantConnected } from "@t3tools/shared/hqAssistants";
import type { ProjectionReads } from "../store.ts";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "connect-assistant": {
      readonly orgId: string;
      readonly request: string;
      readonly mayAsk: boolean;
    };
    readonly "remove-assistant": { readonly orgId: string; readonly id: string };
    readonly "set-assistants-allowed": { readonly orgId: string; readonly allowed: boolean };
  }
  interface OperationResults {
    readonly "connect-assistant": HqAssistantConnected;
  }
}

/** The person's apps as navigation says them; `null` from an HQ that says none. */
const assistantsOf = (read: ProjectionReads, orgId: string) => {
  const fact = read.fact("hqAssistants", orgId);
  if (fact.kind !== "known") return null;
  return fact.value;
};

/** HQ's answer is the approval's end: the page leaves for where it says. */
export const connectAssistant: OperationKind<"connect-assistant"> = {
  kind: "connect-assistant",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

/** Answered, it shows once the person's list holds it no more; an HQ that sends no list has said all. */
export const removeAssistant: OperationKind<"remove-assistant"> = {
  kind: "remove-assistant",
  executor: "hq",
  reflected: (read, intent, receipt) =>
    receipt.outcome.kind === "succeeded" &&
    assistantsOf(read, intent.orgId)?.mine.some(({ id }) => id === intent.id) !== true,
};

/** Answered, it shows once the navigation says the organization's switch as it was set. */
export const setAssistantsAllowed: OperationKind<"set-assistants-allowed"> = {
  kind: "set-assistants-allowed",
  executor: "hq",
  reflected: (read, intent, receipt) => {
    const assistants = assistantsOf(read, intent.orgId);
    return (
      receipt.outcome.kind === "succeeded" &&
      (assistants === null || assistants.allowed === intent.allowed)
    );
  },
};
