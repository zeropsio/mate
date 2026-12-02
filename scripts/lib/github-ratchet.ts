// @effect-diagnostics nodeBuiltinImport:off -- host Git reads for the ratchets.
import * as Schema from "effect/Schema";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const GitHubEvent = Schema.Struct({
  before: Schema.optional(Schema.String),
  ref: Schema.optional(Schema.String),
  pull_request: Schema.optional(Schema.Struct({ base: Schema.Struct({ sha: Schema.String }) })),
});
export const decodeGitHubEvent = Schema.decodeUnknownSync(Schema.fromJsonString(GitHubEvent));

/**
 * What a GitHub run's ratchet compares with: a pull request's base, a push's previous head. A
 * new branch, tag or event without a previous SHA compares with `base`, main.
 */
export const githubRatchetRevision = (event: typeof GitHubEvent.Type, base: string): string => {
  const revision = event.pull_request?.base.sha ?? event.before;
  if (revision !== undefined && /^[a-f0-9]{40}$/u.test(revision) && !/^0+$/u.test(revision))
    return revision;
  return base;
};

/**
 * The commit a ratchet's committed baseline is compared with: the merge base of `base` and HEAD,
 * or, in a GitHub run, of the run's own comparison, fetched first when the checkout lacks it.
 */
export function ratchetBase(root: string, base: string): string {
  const git = (...args: string[]): string =>
    NodeChildProcess.execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  let comparison = base;
  if (process.env.GITHUB_ACTIONS === "true") {
    const event = decodeGitHubEvent(NodeFS.readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
    comparison = githubRatchetRevision(event, base);
    const fetchComparison =
      comparison === "origin/main" ? "refs/heads/main:refs/remotes/origin/main" : comparison;
    if (git("rev-parse", "--is-shallow-repository") === "true")
      git("fetch", "--no-tags", "--unshallow", "origin", fetchComparison);
    else if (
      NodeChildProcess.spawnSync("git", ["cat-file", "-e", `${comparison}^{commit}`], { cwd: root })
        .status !== 0
    )
      git("fetch", "--no-tags", "origin", fetchComparison);
  }
  return git("merge-base", comparison, "HEAD");
}
