import type { ProviderApprovalOption } from "@t3tools/contracts";

/** The answers of an ask whose standing grant ends with the agent's session. */
export const SESSION_APPROVAL_OPTIONS: ReadonlyArray<ProviderApprovalOption> = [
  { decision: "cancel", label: "Cancel" },
  { decision: "decline", label: "Deny" },
  { decision: "acceptForSession", label: "Always allow this session" },
  { decision: "accept", label: "Approve" },
];
