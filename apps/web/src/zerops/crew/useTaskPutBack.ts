/**
 * *Put back* on a task the Mate took, as every surface of the Mate presses it: the task goes back
 * on the Board at HQ first, and only once HQ took it back does the Mate's crew that has it up next
 * drop it (`dropUpNext`). Dropped first, the Mate would hear the still-taken task as its main
 * conversation's and start a turn for it. A Mate that hears HQ's put back has its crews let go by
 * themselves (a run working the task stops, one that has it up next drops it); a Mate from before
 * that does not, so the press still asks the crew, and what it reports is what the crew holds
 * afterwards, never whose request got there first.
 */
import { crewHoldOf } from "@t3tools/client-runtime/zerops/crew/crews";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { CrewSnapshot, EnvironmentId } from "@t3tools/contracts";

import { useAtomCommand } from "../../state/use-atom-command";
import { useBoardTaskWrites } from "../useTaskSourceSettings";
import { crewCommands } from "./crewCommands";
import { crewFailureSentence } from "./useCrewCommand";

/** Where Put back stopped: HQ kept the task (`board`), or the crew kept it up next (`crew`). */
export interface PutBackFailure {
  readonly at: "board" | "crew";
  readonly words: string;
}

/**
 * Puts the task back; `crewId` names the crew that has it up next where the surface knows it,
 * else the Mate's crews are read for it. `null` once it is back and no crew holds it up next.
 */
export type TaskPutBack = (taskId: string, crewId?: string) => Promise<PutBackFailure | null>;

/** `appId`: the Mate's application (`useMateAppId`). `null` while its Board cannot be written. */
export function useTaskPutBack(
  environmentId: EnvironmentId,
  appId: string | null,
): TaskPutBack | null {
  const writes = useBoardTaskWrites(appId);
  const runCommand = useAtomCommand(crewCommands.command, "zerops crew command");
  const runRead = useAtomCommand(crewCommands.snapshot, "zerops crew snapshot");
  if (writes === null) return null;

  /** A crew's snapshot; `null` where its feed could not answer (a Mate with no crew feed). */
  const read = async (crewId: string): Promise<CrewSnapshot | null> => {
    const result = await runRead({ environmentId, crewId });
    return result._tag === "Success" ? result.value : null;
  };
  /** The Mate's crew that has the task up next, from the crews its feed lists. */
  const upNextOf = async (taskId: string): Promise<string | undefined> => {
    const first = await read("");
    if (first === null) return undefined;
    for (const crewId of first.crews.length === 0 ? [first.crewId] : first.crews) {
      const crew = crewId === first.crewId ? first : await read(crewId);
      if (crew !== null && crewHoldOf(crew, taskId)?.kind === "up-next") return crewId;
    }
    return undefined;
  };

  return async (taskId, crewId) => {
    const back = await writes.release(taskId);
    if (back.kind !== "done") return { at: "board", words: back.words };
    const holder = crewId ?? (await upNextOf(taskId));
    if (holder === undefined) return null;
    const dropped = await runCommand({
      environmentId,
      input: { _tag: "dropUpNext", task: taskId, crewId: holder },
    });
    if (dropped._tag === "Success" || isAtomCommandInterrupted(dropped)) return null;
    // Refused because the crew let go on HQ's word first: it holds the task no more, which is
    // what the press was for.
    const crew = await read(holder);
    if (crew !== null && crewHoldOf(crew, taskId)?.kind !== "up-next") return null;
    return { at: "crew", words: crewFailureSentence(squashAtomCommandFailure(dropped)) };
  };
}
