/** The person lets one of their computers into a Mate's project, from their own session. */
import { letComputerIn } from "@t3tools/client-runtime/zerops/computerEntry";
import type { EnvironmentId } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";

import { usePreparedConnection } from "../state/session";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";

/** What came of letting a computer in: `left` where the person closed Zerops' question. */
export interface LetIn {
  readonly took: boolean;
  readonly refused?: string;
  readonly left?: boolean;
}

/** The press that lets a computer's key into `projectId`, and the address its line calls the Mate at. */
export function useComputerEntry(
  environmentId: EnvironmentId,
  projectId: string | undefined,
): {
  readonly letIn: (key: string) => Promise<LetIn>;
  readonly mateAddress: string | undefined;
} {
  const session = useZeropsSessionOptional();
  const connection = usePreparedConnection(environmentId);
  return {
    mateAddress: connection._tag === "Some" ? connection.value.httpBaseUrl : undefined,
    letIn: async (key) => {
      if (session === null || projectId === undefined) {
        return { took: true, refused: "Zerops isn't reachable from here. Reload the page." };
      }
      try {
        const { client, zeropsHq } = session;
        const isIn = await letComputerIn(client.door, zeropsHq, projectId, key);
        return isIn ? { took: true } : { took: true, left: true };
      } catch (cause) {
        return { took: true, refused: failureWords(cause, "Zerops didn't take it. Try again.") };
      }
    },
  };
}
