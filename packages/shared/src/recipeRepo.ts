/**
 * The name of an application's recipe repository, beside its services': reserved for it. A plain
 * name with no wire, so a reader of a call's input can tell the setup repository without reaching
 * HQ's recipe schemas.
 *
 * @module recipeRepo
 */

/** An application's recipe repository, beside its services': the name is reserved for it. */
export const RECIPE_REPO = "group";

/** What people call the recipe repository; its own name is never shown to them. */
export const SETUP_FILES = "Setup files";

/**
 * The repositories a change holds code in. A Draft whose code reads a new variable, or that adds a
 * service, takes the recipe's own entries along at its handover: those are no second code of it. A
 * change of the recipe alone is the recipe's.
 */
export const codeReposOf = <R extends { readonly repo: string }>(
  repos: ReadonlyArray<R>,
): ReadonlyArray<R> => {
  const code = repos.filter(({ repo }) => repo !== RECIPE_REPO);
  return code.length > 0 ? code : repos;
};
