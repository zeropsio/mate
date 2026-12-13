/**
 * What the card of work no Draft holds yet opens: one place, by what the work is. A Board task's
 * work opens that task's sheet, the one its Board row opens, where HQ names the task; any other,
 * the sheet of the conversation's own work, one per copy its Mate changes.
 */
import type { MateWorkCopy } from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "../../zerops/review";

export function draftlessSheetTarget(input: {
  /** HQ's id of the Board task whose chapter the work stands in; `null` for none. */
  readonly taskId: string | null;
  /** The application the Mate is placed in, whose Board holds the task; none while unread. */
  readonly groupId: string | undefined;
  /** The conversation the card stands in, by its key. */
  readonly conversation: string;
  readonly copy: MateWorkCopy;
}): Extract<ReviewTarget, { readonly kind: "task" | "making" }> {
  const { taskId, groupId, conversation, copy } = input;
  if (taskId !== null && groupId !== undefined) return { kind: "task", groupId, taskId };
  return { kind: "making", key: [conversation, copy.repo, copy.host, copy.branch].join(":") };
}
