/**
 * *Add crew ports*: the Mate reserves a crew port on a dev service (`addCrewPorts`) and the ask to
 * declare it in run.ports of that service's setup in zerops.yaml, then redeploy, is left in the
 * conversation's composer for the person to read and send: the Mate edits the app's setup. One
 * press, one outcome: the ask written, or the Mate's refusal in its words.
 */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { crewPortsAsk } from "@t3tools/client-runtime/zerops/crew/phrases";

import { useAskMate } from "../useAskMate";
import { crewPressFailedWords, useCrewCommand } from "./useCrewCommand";

/** Adds a crew port on `host`; `null` once the ask is written, else why not. */
export function useCrewAddPorts(
  environmentId: EnvironmentId,
  crewId: string,
  mateProjectId: string | undefined,
  threadRef: ScopedThreadRef | null,
): (host: string) => Promise<string | null> {
  const commands = useCrewCommand(environmentId, undefined, crewId);
  const askMate = useAskMate();
  return async (host) => {
    const result = await commands.send({ _tag: "addCrewPorts", host, count: 1 });
    if (result?._tag !== "crewPorts") return crewPressFailedWords(commands.lastFailure());
    askMate(mateProjectId, crewPortsAsk(result.host, result.ports), {
      ...(threadRef === null ? {} : { threadId: threadRef.threadId }),
      send: false,
    });
    return null;
  };
}
