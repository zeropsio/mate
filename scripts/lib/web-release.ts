/**
 * The workflow files among the paths main changed since a release source. GitHub refuses a tag
 * pushed with the workflow token when its commit's workflow files differ from main's ("refusing to
 * allow a GitHub App to create or update workflow ... without `workflows` permission"), so a
 * source with any cuts no tag: main's own CI run releases its change.
 */
export function workflowsChangedSince(paths: ReadonlyArray<string>): string[] {
  return paths.filter((path) => path.startsWith(".github/workflows/"));
}

/**
 * What deploying the failed release `failed` again cuts, from the remote's web tags in ascending
 * version order: a new tag at its commit only while the newest tag is at that same commit (a tag
 * an earlier deploy-again cut there counts as the same release). A newest tag at another commit
 * contains it and its own run judges production, so a tag at the older commit would only build
 * older code over newer.
 */
export function againVerdict(
  ascending: ReadonlyArray<{ readonly name: string; readonly commit: string }>,
  failed: string,
):
  | { readonly state: "cut"; readonly commit: string }
  | { readonly state: "superseded"; readonly by: string }
  | { readonly state: "unknown" } {
  const own = ascending.find((tag) => tag.name === failed);
  const latest = ascending.at(-1);
  if (own === undefined || latest === undefined) return { state: "unknown" };
  return latest.commit === own.commit
    ? { state: "cut", commit: own.commit }
    : { state: "superseded", by: latest.name };
}
