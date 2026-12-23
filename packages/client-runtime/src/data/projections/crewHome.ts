/**
 * What a crew's files say, parsed. It has its own door (`data/crewHome`), because the parser reads
 * YAML and `data` stands in the web's start-up script, which holds no YAML reader.
 */
import {
  mateCrewmates,
  parseCrewHome,
  type CrewDefinition,
  type CrewDefinitionIssue,
  type MateCrewmate,
} from "@t3tools/shared/crewHome";
import type { Known } from "../../zerops/knowledge/index.ts";
import type { MateFeedValues } from "../families/mateFeeds.ts";

/** Editors consume a parsed home; missing evidence never becomes an empty crew. */
export function crewHome(files: Known<MateFeedValues["mateCrewFiles"]>): {
  readonly definition: CrewDefinition | null;
  readonly issues: ReadonlyArray<CrewDefinitionIssue>;
} {
  if (files.state !== "known") return { definition: null, issues: [] };
  // The id only names the server directory and has no editor meaning.
  const parsed = parseCrewHome("crew", files.value.files);
  return { definition: parsed.definition ?? null, issues: parsed.issues };
}

/**
 * The Mate's crewmates, every crew's, as a crew's files carry `crewmates.yaml`; `null` while the
 * files are not read.
 */
export function crewmatesOfMate(
  files: Known<MateFeedValues["mateCrewFiles"]>,
): ReadonlyArray<MateCrewmate> | null {
  if (files.state !== "known") return null;
  return mateCrewmates(files.value.files);
}
