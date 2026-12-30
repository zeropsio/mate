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
import type { CrewFiles, CrewFilesPut, EnvironmentId } from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import { crewJobFile } from "@t3tools/shared/crewHome";
import { useCallback } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { crewCommands } from "./crewCommands";
import { crewJobWithLine } from "./crewHome";
import { crewFailureSentence } from "./useCrewCommand";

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

export function crewJobLinePut(
  crewId: string,
  files: CrewFiles["files"],
  handle: string,
  line: string,
): CrewFilesPut {
  const path = crewJobFile(handle);
  const job = files.find((file) => file.path === path)?.content ?? "";
  return {
    crewId,
    files: [{ path, content: crewJobWithLine(job, line) }],
    presses: [{ _tag: "jobSave", handle, apply: "nextTurn" }],
  };
}

export function useCrewJobLine(environmentId: EnvironmentId): CrewJobLineSave {
  const runFilesGet = useAtomCommand(crewCommands.filesGet, "zerops crew files get");
  const runFilesPut = useMateCommand(crewCommands.filesPut, "zerops crew files put");
  return useCallback(
    async (crewId, handle, line) => {
      const read = await runFilesGet({ environmentId, crewId });
      if (read._tag !== "Success") return failureOf(read);
      const put = await runFilesPut({
        environmentId,
        input: crewJobLinePut(crewId, read.value.files, handle, line),
      });
      if (put._tag !== "Success") return failureOf(put);
      // The Crew tab's editors read the crew home as it is now.
      void runFilesGet({ environmentId, crewId });
      return null;
    },
    [environmentId, runFilesGet, runFilesPut],
  );
}
