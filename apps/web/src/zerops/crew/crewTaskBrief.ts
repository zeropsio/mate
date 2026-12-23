/**
 * The brief a Give writes for a Mate that does not start a Take's crew itself (`useCrewGive.ts`).
 * It is fetched at the press, because it reads the crew home's YAML and a project card, which can
 * give a task, stands on the first screen.
 */
import type { CrewFiles } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
  type CrewHomeFile,
} from "@t3tools/shared/crewHome";

import { withBrief } from "./crewHome";

/** The crew home's files a Give writes: the brief, and the home that names its title. */
const BRIEF_FILES: ReadonlySet<string> = new Set([CREW_HOME_FILE, CREW_BRIEF_FILE]);

const briefFilesOf = (files: ReadonlyArray<CrewHomeFile>): ReadonlyArray<CrewHomeFile> =>
  files.filter((file) => BRIEF_FILES.has(file.path));

/**
 * The files that make `task` the crew's brief, with those they replace; `null` where the crew's
 * files do not parse as its home.
 */
export function crewTaskBrief(
  files: CrewFiles["files"],
  task: { readonly title: string; readonly brief?: string | null | undefined },
): {
  readonly had: ReadonlyArray<CrewHomeFile>;
  readonly written: ReadonlyArray<CrewHomeFile>;
} | null {
  const { definition } = parseCrewHome("crew", files);
  if (definition === undefined) return null;
  const brief = `${task.title}\n\n${task.brief ?? ""}`.trim();
  return {
    had: briefFilesOf(files),
    written: briefFilesOf(renderCrewHome(withBrief(definition, task.title, `${brief}\n`))),
  };
}
