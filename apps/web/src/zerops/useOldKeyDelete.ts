import { useAccountDataOptional } from "./accountData";
import { useOperationPresses, type OperationPresses } from "./useOperationPresses";
import type { WaitingOldKey } from "./waiting.logic";

/** The press that deletes a handed-over Mate's old key: the Continue of HQ's deletion, in `word`. */
export function useOldKeyDelete(
  { groupId, operationId }: WaitingOldKey,
  word: string | undefined,
): OperationPresses {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  return useOperationPresses(
    orgId === null
      ? undefined
      : { kind: "continue-operation", orgId, id: operationId, appId: groupId },
    undefined,
    word,
    "Deleting…",
  );
}
