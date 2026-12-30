/**
 * The setup file a drafted Stage is imported from (`stageFileOf`), read where HQ will read it: the
 * setup repository at the head of the branch the person typed, through HQ's Git browser.
 */
import { RECIPE_TIER_PATHS } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { useDebouncedValue } from "~/state/queries";
import { stageFileOf, type StageFile } from "./addStage.logic";
import { branchProblem, type StageDraft } from "./stage.logic";
import { useGitBrowseReads } from "./useGitBrowse";

/** How long the typed branch rests before it is read: a read per name, not per letter. */
const BRANCH_DEBOUNCE_MS = 300;

export function useStageFile(appId: string, draft: StageDraft): StageFile {
  const asked = useDebouncedValue(draft.branch.trim(), BRANCH_DEBOUNCE_MS);
  const wanted = draft.source === "branch" && !draft.ownMate && branchProblem(asked) === undefined;
  const at = { appId, repo: RECIPE_REPO };
  const home = useGitBrowseReads(
    wanted
      ? [
          {
            ...at,
            read: "home" as const,
            params: { rev: `refs/heads/${asked}`, content: "revision" as const },
          },
        ]
      : [],
    true,
  ).views[0];
  const sha = home?.state === "known" ? home.answer.sha : null;
  const blob = useGitBrowseReads(
    sha === null
      ? []
      : [{ ...at, read: "blob" as const, params: { sha, path: RECIPE_TIER_PATHS.stage } }],
    true,
  ).views[0];
  return stageFileOf({ draft, asked, home, blob });
}
