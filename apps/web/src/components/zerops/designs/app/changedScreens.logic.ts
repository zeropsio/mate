/**
 * The screens of a design a change touches, from its files as HQ lists them: a design stands at
 * `design/<name>/` of a repository (the project's setup repository holds the project's designs),
 * and each changed screen is drawn before and after in the change's review.
 */
import { DESIGNS_FOLDER, designFileKind, PROJECT_HOME } from "@t3tools/shared/design/format";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

/** A file of a change as its review lists it. */
interface ChangeFile {
  readonly path: string;
  readonly status: string;
}

/** One design a change touches, with the screens it changed, in the order the change lists them. */
export interface ChangedDesign {
  /** Its folder in the repository: `design/checkout`. */
  readonly folder: string;
  readonly screens: ReadonlyArray<{
    /** The screen's file in the folder: `home.html`. */
    readonly file: string;
    /** As the change lists it, from the repository's top folder. */
    readonly path: string;
    readonly status: string;
  }>;
}

const DESIGN_FILE = /^((?:.*\/)?design\/[^/]+)\/(.+)$/u;

export function changedDesigns(files: ReadonlyArray<ChangeFile>): ReadonlyArray<ChangedDesign> {
  const found = new Map<string, Array<ChangedDesign["screens"][number]>>();
  for (const each of files) {
    const match = DESIGN_FILE.exec(each.path);
    if (match === null || designFileKind(match[2]!) !== "screen") continue;
    const screens = found.get(match[1]!) ?? [];
    screens.push({ file: match[2]!, path: each.path, status: each.status });
    found.set(match[1]!, screens);
  }
  return [...found].map(([folder, screens]) => ({ folder, screens }));
}

/**
 * Where a changed design stands on a Mate, as its list names it: the project's designs are kept in
 * the application's setup repository at `design/<name>` and stand on every Mate of the project
 * under the same folder (`PROJECT_HOME`). Null for a design in any other repository (a service's
 * own code): where a Mate holds that is not known from the change.
 */
export function mateDesignPath(repo: string, folder: string): string | null {
  return repo === RECIPE_REPO && folder.startsWith(`${DESIGNS_FOLDER}/`)
    ? `${PROJECT_HOME}/${folder}`
    : null;
}
