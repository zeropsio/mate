export { UNOBSERVED_PHASES } from "../streamMachine.ts";
/**
 * Where a verb waiting on its operation stops waiting: the operation's progress once it is final
 * for now — done, refused, not taken, uncertain with the person to ask again, unresolved — or
 * `unobserved` when the executor's link or the detail that the operation awaits stops observing.
 * `null` while it is still under way and followed.
 * The operation itself stands either way; only the wait ends. No clock decides it.
 *
 * @module data/projections/operationEnd
 */
import type { OperationRecord } from "../model.ts";
import { outOfSight } from "../operations/standing.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";
import type { OperationProgress } from "../../zerops/operationProgress.ts";

export type OperationEnd = OperationProgress | { readonly stage: "unobserved" } | null;

export const operationEnd: Projection<
  { readonly requestId: string; readonly orgId: string },
  OperationEnd
> = {
  name: "operationEnd",
  keyOf: ({ requestId, orgId }) => `${orgId}:${requestId}`,
  equals: sameValue,
  derive: (read, { requestId, orgId }) => {
    const progress = read.derived(operationProgress, requestId);
    switch (progress.stage) {
      case "unknown":
      case "submitting":
        return null;
      case "uncertain":
        return progress.next === "asking-owner" ? null : progress;
      case "accepted":
      case "reflected": {
        const record = read.operation(requestId);
        if (record === undefined || record.receipt === null) return null;
        return outOfSight(read, record, record.receipt, orgId) ? { stage: "unobserved" } : null;
      }
      default:
        return progress;
    }
  },
};

/** What stopped an operation, as its step says it (`operationStop`). */
interface OperationStop {
  /** The owner's or the door's words; `null` where only the step can say it lost sight of it. */
  readonly reason: string | null;
  /** It may have landed: asked again, it could be done twice. */
  readonly uncertain: boolean;
  /** The owner's own code for a refusal (`conflict`), where it named one. */
  readonly code?: string;
}

/**
 * What an ended operation stopped on, in the words its owner, the door before it or its facts
 * gave: `null` for one done and succeeded.
 */
export function operationStop(
  end: NonNullable<OperationEnd>,
  record: Pick<OperationRecord, "unsentBecause" | "uncertainBecause"> | undefined,
): OperationStop | null {
  const said = record?.unsentBecause ?? record?.uncertainBecause ?? null;
  switch (end.stage) {
    case "done":
      return end.outcome === "succeeded"
        ? null
        : {
            reason: end.reason ?? `Zerops reported it ${end.outcome}.`,
            uncertain: false,
            ...(end.code === undefined ? {} : { code: end.code }),
          };
    case "refused":
      return {
        reason: end.reason,
        uncertain: false,
        ...(end.code === undefined ? {} : { code: end.code }),
      };
    case "unsent":
      return { reason: said, uncertain: false };
    case "unresolved":
      return { reason: end.nextAction ?? `${end.nextActor} must act next.`, uncertain: true };
    default:
      // Its answer lost, or its end out of sight: it may have landed.
      return { reason: end.stage === "uncertain" ? said : null, uncertain: true };
  }
}
