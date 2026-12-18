/**
 * Why a typed project's name will not do (`projectNameWords`), at its field: one short line. Where
 * its holder is one the menu does not draw, the way out is one quiet link to where its code is kept,
 * for a reader offered it.
 */
import type { ProjectNameProblem as Problem } from "@t3tools/client-runtime/data";
import { projectNameHiddenHolder, projectNameWords } from "@t3tools/client-runtime/zerops/hq";

import type { ProjectNames } from "~/zerops/useProjectNames";
import { GitBrowserLink } from "./gitBrowser/GitBrowserLink";

export function ProjectNameProblem({
  problem,
  opensKeptCode,
}: {
  readonly problem: Problem;
  readonly opensKeptCode: ProjectNames["opensKeptCode"];
}) {
  const words = projectNameWords(problem);
  if (problem.kind !== "taken" || problem.drawn || !opensKeptCode(problem.appId)) return words;
  return (
    <>
      {projectNameHiddenHolder(problem.name)}{" "}
      <GitBrowserLink to={{ tab: "kept" }} tone="muted">
        Open it in Kept code
      </GitBrowserLink>
    </>
  );
}
