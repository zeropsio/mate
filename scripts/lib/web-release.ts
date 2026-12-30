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

/**
 * Whether a release CI started may cut a newer green commit than its own. Started again (`rerun`) with a
 * tag that already holds its commit (`heldBy`), it names that tag: its watch deploys the failed build
 * again, which a newer commit that changes no web input would never do.
 */
export function mayAdvance(rerun: boolean, heldBy: string | undefined): boolean {
  return !(rerun && heldBy !== undefined);
}

/**
 * The web tag that already holds `source`, from the tags in ascending version order. Each release
 * contains the one before it, so the newest tag answers for all of them. `contains(ancestor,
 * descendant)` starts a git process, and one per tag took minutes at 2,000 tags.
 */
export function releasedBy<Tag extends { readonly commit: string }>(
  source: string,
  ascending: ReadonlyArray<Tag>,
  contains: (ancestor: string, descendant: string) => boolean,
): Tag | undefined {
  const newest = ascending.at(-1);
  return newest !== undefined && contains(source, newest.commit) ? newest : undefined;
}

/** What a web release may take: up to the commit the connector was published from, or main's head without one. */
export function webRange(
  main: string,
  from: string | undefined,
  connector: string | undefined,
  contains: (ancestor: string, descendant: string) => boolean,
) {
  const through = connector ?? main;
  const source = from ?? through;
  const sha = /^[0-9a-f]{40}$/u;
  if (!sha.test(through)) throw new Error("--connector-sha requires a full commit SHA");
  if (!sha.test(source)) throw new Error("--from-sha requires a full commit SHA");
  if (connector !== undefined && !contains(connector, main))
    throw new Error(`connector commit ${connector} is not on origin/main`);
  if (!contains(source, through)) {
    if (connector !== undefined)
      throw new Error(`The connector commit ${connector} does not include source ${source}.`);
    throw new Error(`source ${source} is not on origin/main`);
  }
  return { source, newer: `${source}..${through}` };
}
