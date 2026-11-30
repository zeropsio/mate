/**
 * Why a typed project's name will not do (`projectNameWords`), at its field. Where its holder is
 * one the menu does not draw, the words naming where its code is kept open that place, for a reader
 * offered it.
 */
import type { ProjectNameProblem as Problem } from "@t3tools/client-runtime/data";
import { KEPT_CODE_PLACE, projectNameWords } from "@t3tools/client-runtime/zerops/hq";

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
  // The last one: the name before it is a person's words.
  const at = words.lastIndexOf(KEPT_CODE_PLACE);
  return (
    <>
      {words.slice(0, at)}
      <GitBrowserLink to={{ tab: "kept" }}>{KEPT_CODE_PLACE}</GitBrowserLink>
      {words.slice(at + KEPT_CODE_PLACE.length)}
    </>
  );
}
