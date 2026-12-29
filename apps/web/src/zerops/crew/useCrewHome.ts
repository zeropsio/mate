/**
 * The crew home's files as a definition, for an editor while it is mounted
 * (PRD §4.7): read through `zerops.crew.files.get` when the editor mounts,
 * parsed by the shared format (`parseCrewHome`), and written back file by
 * file — an editor sends only the files it changed, then reads them again.
 */
import { useAtomValue } from "@effect/atom-react";
import type { CrewCommand, CrewFiles, EnvironmentId } from "@t3tools/contracts";
import { crewHome, crewmatesOfMate } from "@t3tools/client-runtime/data/crewHome";
import {
  CREW_HOME_FILE,
  CREWMATES_FILE,
  renderCrewHome,
  type CrewDefinition,
  type CrewDefinitionIssue,
  type MateCrewmate,
} from "@t3tools/shared/crewHome";
import { useCallback, useMemo } from "react";

import { crewHomeWritten, crewmatesChanged } from "./crewHome";
import { crewFilesAtom } from "./crewCommands";
import { UNREAD_FILES, type UseCrewCommand } from "./useCrewCommand";

export interface CrewHomeRead {
  /** `null` while reading, or when the read failed (the command's error says why). */
  readonly definition: CrewDefinition | null;
  /** The files were read: until then `definition` is `null` though the crew may stand. */
  readonly read: boolean;
  readonly issues: ReadonlyArray<CrewDefinitionIssue>;
  /**
   * Writes `definition`'s files among `paths`, then has the Mate press `then` (an Apply), one job
   * of its own; whether all of it took.
   */
  readonly save: (
    definition: CrewDefinition,
    paths: ReadonlyArray<string>,
    then?: ReadonlyArray<CrewCommand>,
    origin?: string,
  ) => Promise<boolean>;
  /** Reads the files again: someone else — the Mate — may have written them. */
  readonly reload: () => Promise<void>;
}

export function useCrewHome(
  commands: Pick<UseCrewCommand, "files" | "readFiles" | "writeFiles">,
): CrewHomeRead {
  const { readFiles, writeFiles } = commands;
  const read = useMemo(() => crewHome(commands.files), [commands.files]);

  const save = useCallback(
    async (
      definition: CrewDefinition,
      paths: ReadonlyArray<string>,
      then: ReadonlyArray<CrewCommand> = [],
      origin?: string,
    ) => {
      // Who sits is in crew.yaml and who they are in the Mate's crewmates.yaml: one goes with
      // the other, and the server merges the crewmates with the Mate's other crews'.
      // Nothing before the files are read: the editor then holds a blank crew. A home never
      // written is written whole.
      const touched = crewHomeWritten(
        { read: commands.files.state === "known", written: read.definition !== null },
        definition,
        paths,
      );
      if (touched === null) return false;
      const files: CrewFiles["files"] = [
        ...renderCrewHome(definition).filter(
          (file) => file.path !== CREWMATES_FILE && touched.includes(file.path),
        ),
        ...(touched.includes(CREW_HOME_FILE) ? crewmatesChanged(read.definition, definition) : []),
      ];
      if (!(await writeFiles({ files }, then, origin))) return false;
      const saved = await readFiles();
      return saved !== null;
    },
    [commands.files.state, read.definition, readFiles, writeFiles],
  );

  const reload = useCallback(async () => {
    await readFiles();
  }, [readFiles]);

  return {
    definition: read.definition,
    read: commands.files.state === "known",
    issues: read.issues,
    save,
    reload,
  };
}

/**
 * The Mate's crewmates (`crewmates.yaml`), which every crew's files carry, as `crewId`'s files read
 * them; `null` while unread or for no crew to read them from. A new crew the page holds has no files
 * on the Mate: it reads them through a crew that stands.
 */
export function useMateCrewmates(
  environmentId: EnvironmentId | null,
  crewId: string | null,
): ReadonlyArray<MateCrewmate> | null {
  return crewmatesOfMate(
    useAtomValue(
      environmentId === null || crewId === null
        ? UNREAD_FILES
        : crewFilesAtom(environmentId)(crewId),
    ),
  );
}
