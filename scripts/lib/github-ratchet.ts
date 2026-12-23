// @effect-diagnostics nodeBuiltinImport:off -- host Git reads for the ratchets.
import * as Schema from "effect/Schema";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import { githubApi, newestGreen } from "../ci-blame.ts";

const GitHubEvent = Schema.Struct({
  before: Schema.optional(Schema.String),
  ref: Schema.optional(Schema.String),
  pull_request: Schema.optional(
    Schema.Struct({
      base: Schema.Struct({ sha: Schema.String }),
      head: Schema.Struct({ sha: Schema.String }),
    }),
  ),
});
const decodeGitHubEvent = Schema.decodeUnknownSync(Schema.fromJsonString(GitHubEvent));

/**
 * What a GitHub run's ratchet compares with: the main a pull request's merge commit (`parents`,
 * HEAD's own) merges it into, a push's previous head. The event's base stays where main stood when
 * the pull request opened, so it is read only where HEAD is not that merge. A new branch, tag or
 * event without a previous SHA compares with `base`, main.
 */
export const githubRatchetRevision = (
  event: typeof GitHubEvent.Type,
  base: string,
  parents: ReadonlyArray<string>,
): string => {
  const pull = event.pull_request;
  const merged = pull !== undefined && parents.length === 2 && parents[1] === pull.head.sha;
  const revision = merged ? parents[0] : (pull?.base.sha ?? event.before);
  if (revision !== undefined && /^[a-f0-9]{40}$/u.test(revision) && !/^0+$/u.test(revision))
    return revision;
  return base;
};

/** `githubRatchetRevision` of this run's event and HEAD, whose parents a shallow checkout names too. */
export const readGitHubRatchetRevision = (root: string, base: string): string => {
  const commit = NodeChildProcess.execFileSync("git", ["cat-file", "commit", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  });
  const header = commit.slice(0, commit.indexOf("\n\n"));
  return githubRatchetRevision(
    decodeGitHubEvent(NodeFS.readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")),
    base,
    [...header.matchAll(/^parent ([a-f0-9]{40})$/gmu)].map((match) => match[1]!),
  );
};

/**
 * The ledgers a commit lets grow: each `Ratchet-grows: <ledger> - <reason>` trailer value names one
 * ledger path and why (only for a revert a maintainer decided). A value without a reason allows
 * nothing.
 */
export const ratchetGrowsOf = (trailerValues: ReadonlyArray<string>): ReadonlyArray<string> =>
  trailerValues.flatMap((value) => {
    const match = /^(\S+) - \S/u.exec(value.trim());
    return match === null ? [] : [match[1]!];
  });

/** Each commit in `revision..head`, newest first, with the ledgers its trailers let grow. */
function growthCommits(
  root: string,
  revision: string,
  head: string,
): ReadonlyArray<readonly [commit: string, ledgers: ReadonlyArray<string>]> {
  const log = NodeChildProcess.execFileSync(
    "git",
    [
      "log",
      "--format=%H%x00%(trailers:key=Ratchet-grows,valueonly,separator=%x01)%x02",
      `${revision}..${head}`,
    ],
    { cwd: root, encoding: "utf8" },
  );
  return log.split("\u0002").flatMap((record) => {
    const [commit, values] = record.trim().split("\u0000");
    if (commit === undefined || commit === "" || values === undefined) return [];
    return [[commit, ratchetGrowsOf(values.split("\u0001"))] as const];
  });
}

/**
 * Where each grown ledger's baseline stands: the newest commit in `revision..head` whose
 * `Ratchet-grows` trailer names it, so that commit's ledger is the baseline and only growth past
 * it is refused. A ledger no commit names is absent: it compares with `revision`.
 */
export function ratchetGrowth(
  root: string,
  revision: string,
  head: string,
): ReadonlyMap<string, string> {
  // The trailer allows only its own commit's growth: one whose parent already holds a grown ledger
  // allows nothing, so an earlier commit's growth is never bought by a later trailer.
  const sameBlob = (left: string, right: string): boolean => {
    const blob = (object: string) =>
      NodeChildProcess.spawnSync("git", ["rev-parse", "--verify", "-q", object], {
        cwd: root,
        encoding: "utf8",
      }).stdout.trim();
    return blob(left) === blob(right);
  };
  const grown = new Map<string, string>();
  for (const [commit, ledgers] of growthCommits(root, revision, head))
    for (const ledger of ledgers)
      if (!grown.has(ledger) && sameBlob(`${commit}^:${ledger}`, `${revision}:${ledger}`))
        grown.set(ledger, commit);
  return grown;
}

/**
 * The newest commit in `revision..head` whose `Ratchet-grows` trailer names `check`, a check
 * that counts the tree itself rather than a ledger: its tree is the check's baseline, and the
 * check holds the tree before it to `revision` so the trailer allows only its own commit's growth.
 */
export function ratchetGrownAt(
  root: string,
  revision: string,
  head: string,
  check: string,
): string | undefined {
  return growthCommits(root, revision, head).find(([, ledgers]) => ledgers.includes(check))?.[0];
}

/**
 * The commit a ratchet's committed baseline is compared with: the merge base of `base` and HEAD,
 * or, in a GitHub run, of the run's own comparison, fetched first when the checkout lacks it.
 */
export function ratchetBase(root: string, base: string): string {
  const git = (...args: string[]): string =>
    NodeChildProcess.execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  let comparison = base;
  if (process.env.GITHUB_ACTIONS === "true") {
    comparison = readGitHubRatchetRevision(root, base);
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

/**
 * What a check only CI runs compares with: `ratchetBase` and, on a push to main, the newest commit
 * before it whose CI was green too. The first keeps a decrease of the push before, the second keeps
 * growth red past the push that brought it. An unreadable run list fails the check.
 */
export function ratchetBases(root: string, base: string): ReadonlyArray<string> {
  const previous = ratchetBase(root, base);
  if (process.env.GITHUB_ACTIONS !== "true") return [previous];
  const event = decodeGitHubEvent(NodeFS.readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  if (event.pull_request || event.ref !== "refs/heads/main" || !event.before) return [previous];
  const history = NodeChildProcess.execFileSync(
    "git",
    ["rev-list", "--first-parent", "--max-count=300", "HEAD^"],
    { cwd: root, encoding: "utf8" },
  );
  const green = newestGreen(
    githubApi(root),
    process.env.GITHUB_REPOSITORY!,
    previous,
    "",
    history.trim().split("\n"),
  ).source;
  return [...new Set([previous, green])];
}

/**
 * The pairs of commits a counting check holds apart, each to no growth from the first to the
 * second: from every base to HEAD, except across a commit whose trailer lets it grow (`approved`,
 * newest first). Every approval in the range counts, and only its own commit's growth passes.
 */
export const heldSteps = (
  bases: ReadonlyArray<{ readonly base: string; readonly approved: ReadonlyArray<string> }>,
): ReadonlyArray<readonly [from: string, to: string]> =>
  bases.flatMap(({ base, approved }) => {
    const commits = approved.toReversed();
    return [base, ...commits].map(
      (from, index) => [from, index < commits.length ? `${commits[index]}^` : "HEAD"] as const,
    );
  });

/** The steps `check`, which counts the tree itself, holds in this run. */
export const ratchetSteps = (root: string, base: string, check: string) =>
  heldSteps(
    ratchetBases(root, base).map((revision) => ({
      base: revision,
      approved: growthCommits(root, revision, "HEAD")
        .filter(([, ledgers]) => ledgers.includes(check))
        .map(([commit]) => commit),
    })),
  );
