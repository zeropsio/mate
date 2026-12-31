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

export function useStageFile(
  appId: string,
  draft: StageDraft,
): {
  readonly file: StageFile;
  /** Reads the branch and its file again. */
  readonly reread: () => void;
} {
  const asked = useDebouncedValue(draft.branch.trim(), BRANCH_DEBOUNCE_MS);
  const wanted = draft.source === "branch" && branchProblem(asked) === undefined;
  const at = { appId, repo: RECIPE_REPO };
  const homes = useGitBrowseReads(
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
  );
  const home = homes.views[0];
  const sha = home?.state === "known" ? home.answer.sha : null;
  const blobs = useGitBrowseReads(
    sha === null
      ? []
      : [{ ...at, read: "blob" as const, params: { sha, path: RECIPE_TIER_PATHS.stage } }],
    true,
  );
  return {
    file: stageFileOf({ draft, asked, home, blob: blobs.views[0] }),
    reread: () => {
      homes.again();
      blobs.again();
    },
  };
}
