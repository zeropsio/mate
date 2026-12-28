/** The person lets one of their computers into a Mate's project, from their own session. */
import { letComputerIn } from "@t3tools/client-runtime/zerops/computerEntry";
import type { EnvironmentId } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import { AsyncResult } from "effect/reactivity";

import { usePreparedConnection } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { zeropsCommands } from "../state/zeropsCommands";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";

const MATE_SILENT = "The Mate did not answer. Try again.";

/** What came of letting a computer in: `left` where the person closed Zerops' question. */
export interface LetInAnswer {
  readonly took: boolean;
  readonly refused?: string;
  readonly left?: boolean;
}

/** The press that lets a computer's key into `projectId`, and the address its line calls the Mate at. */
export function useComputerEntry(
  environmentId: EnvironmentId,
  projectId: string | undefined,
): {
  readonly letIn: (key: string) => Promise<LetInAnswer>;
  readonly mateAddress: string | undefined;
} {
  const session = useZeropsSessionOptional();
  const connection = usePreparedConnection(environmentId);
  const act = useAtomCommand(zeropsCommands.computerAct, "zerops computer act");
  return {
    mateAddress: connection._tag === "Some" ? connection.value.httpBaseUrl : undefined,
    letIn: async (key) => {
      if (session === null || projectId === undefined) {
        return { took: true, refused: "Zerops isn't reachable from here. Reload the page." };
      }
      try {
        const { client, zeropsHq } = session;
        const came = await letComputerIn(client.door, zeropsHq, projectId, key, async () => {
          const input = { computer: key, act: { kind: "let-in" }, readsAnswer: true } as const;
          const said = await act({ environmentId, input });
          return AsyncResult.isSuccess(said) ? said.value?.refused : MATE_SILENT;
        });
        if (came === "in") return { took: true };
        return came === "left" ? { took: true, left: true } : { took: true, ...came };
      } catch (cause) {
        return { took: true, refused: failureWords(cause, "Zerops didn't take it. Try again.") };
      }
    },
  };
}
