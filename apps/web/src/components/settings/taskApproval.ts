/**
 * A Discord channel's approval choices, in the order its select offers them: which of its tasks
 * wait for an owner's or admin's Accept before a Mate takes one. The values are HQ's
 * `HqTaskApproval` by shape, so a write that sends one checks them against the wire.
 */
export type TaskApproval = "all" | "outside" | "none";

export const APPROVAL_CHOICES: ReadonlyArray<{
  readonly value: TaskApproval;
  readonly label: string;
}> = [
  { value: "none", label: "Only the team can ask" },
  { value: "outside", label: "Hold tasks from outside the team for approval" },
  { value: "all", label: "Hold every task for approval" },
];
