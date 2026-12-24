/**
 * A crewmate's job written in place on its page: the job's first line, saved into its job file
 * and picked up with its next message, as the Crew tab's Save does (`jobSave` `nextTurn`). The
 * file is read at the save, so what anyone else wrote past the line since stays; nothing is read
 * until a save asks.
 */
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import { crewJobFile } from "@t3tools/shared/crewHome";
import { useCallback } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { crewCommands } from "./crewCommands";
import { crewJobWithLine } from "./crewHome";
import { crewFailureSentence } from "./useCrewCommand";
import { useMateRunsCrewPresses } from "./useMateMakesCrews";

/** A save's outcome: `null` once saved, else why not (empty where it was interrupted). */
export type CrewJobLineSave = (
  crewId: string,
  handle: string,
  line: string,
) => Promise<string | null>;

/** Why a request did not go through; empty where it was interrupted, which says nothing. */
const failureOf = (
  result: AtomCommandResult<unknown, unknown> & { readonly cause: Cause.Cause<unknown> },
): string =>
  isAtomCommandInterrupted(result) ? "" : crewFailureSentence(squashAtomCommandFailure(result));

export function useCrewJobLine(environmentId: EnvironmentId): CrewJobLineSave {
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useMateCommand(crewCommands.filesPut, "zerops crew files put");
  const runCommand = useMateCommand(crewCommands.command, "zerops crew command");
  const runsPresses = useMateRunsCrewPresses(environmentId);
  return useCallback(
    async (crewId, handle, line) => {
      const read = await runFilesGet({ environmentId, crewId });
      if (read._tag !== "Success") return failureOf(read);
      const path = crewJobFile(handle);
      const job = read.value.files.find((file) => file.path === path)?.content ?? "";
      // The job written and saved, one job of the Mate's (a Mate before it pressed for a put:
      // the save follows from here).
      const save = { _tag: "jobSave", handle, apply: "nextTurn" } as const;
      const put = await runFilesPut({
        environmentId,
        input: {
          crewId,
          files: [{ path, content: crewJobWithLine(job, line) }],
          ...(runsPresses ? { presses: [save] } : {}),
        },
      });
      if (put._tag !== "Success") return failureOf(put);
      if (!runsPresses) {
        const applied = await runCommand({ environmentId, input: { ...save, crewId } });
        if (applied._tag !== "Success") return failureOf(applied);
      }
      // The Crew tab's editors read the crew home as it is now.
      void runFilesGet({ environmentId, crewId });
      return null;
    },
    [environmentId, runCommand, runFilesGet, runFilesPut, runsPresses],
  );
}
