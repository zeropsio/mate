import { useAccountDataOptional } from "./accountData";
import { useOperationPresses, type OperationPresses } from "./useOperationPresses";
import type { WaitingOperation } from "./waiting.logic";

/** The Continue of an operation known only as its waiting row, in `word`. */
export function useOperationContinue(
  { id, since }: WaitingOperation,
  word: string | undefined,
): OperationPresses {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  return useOperationPresses(
    orgId === null
      ? undefined
      : {
          kind: "continue-operation",
          orgId,
          id,
          row: true,
          ...(since === undefined ? {} : { since }),
        },
    undefined,
    word,
  );
}
