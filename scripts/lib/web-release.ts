/**
 * The workflow files among the paths main changed since a release source. GitHub refuses a tag
 * pushed with the workflow token when its commit's workflow files differ from main's ("refusing to
 * allow a GitHub App to create or update workflow ... without `workflows` permission"), so a
 * source with any cuts no tag: main's own CI run releases its change.
 */
export function workflowsChangedSince(paths: ReadonlyArray<string>): string[] {
  return paths.filter((path) => path.startsWith(".github/workflows/"));
}
