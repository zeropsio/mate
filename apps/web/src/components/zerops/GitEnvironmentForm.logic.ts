import { CONNECTION_STOPPED, remoteStop } from "@t3tools/client-runtime/zerops/repoState";
import {
  RepoName,
  type HqGitAdoption,
  type HqTokenCiAccess,
  type RepoListEntry,
} from "@t3tools/shared/hqChanges";
import { HqGitBranch } from "@t3tools/shared/hqEnvironment";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import * as Schema from "effect/Schema";
import { gitTokenGuide } from "@t3tools/shared/gitTokenGuide";

const leftOutWords = (stop: ReturnType<typeof remoteStop>) =>
  stop?.via === "token"
    ? "The remote refused its token. Replace it before adding this repository."
    : stop && (stop.line ?? CONNECTION_STOPPED);

/** The streamed roster owns connectivity; an operation answer never invents a repository. */
export function gitSetupRepositories(repos: ReadonlyArray<RepoListEntry> | undefined) {
  if (repos === undefined) return undefined;
  return repos
    .filter((repo) => repo.name !== RECIPE_REPO)
    .map((repo) => ({
      repo,
      leftOut:
        repo.remote == null ? "No verified remote connected." : leftOutWords(remoteStop(repo)),
    }));
}

export const gitSetupBranchValid = Schema.is(HqGitBranch);
/**
 * The branch the form proposes. A repository connected through GitHub's app is worked in on GitHub too, and a production
 * on its `main` would stop HQ bringing `main` there between releases.
 */
export const gitSetupProposedBranch = (
  tier: "stage" | "production",
  via: "app" | "token" | undefined,
): string => (tier === "stage" ? "staging" : via === "app" ? "production" : "main");

const gitSetupRepoNameValid = Schema.is(RepoName);

/** Any changed tip, identity, branch or included roster needs the person's review again. */
export function gitSetupReview(
  repos: ReadonlyArray<RepoListEntry> | undefined,
  branch: string,
  adoption: ReadonlyArray<HqGitAdoption> | undefined,
): "unread" | "empty" | "needed" | "stale" | "ready" {
  const roster = gitSetupRepositories(repos);
  if (roster === undefined) return "unread";
  const included = roster.filter((entry) => entry.leftOut === undefined);
  if (included.length === 0) return "empty";
  if (adoption === undefined) return "needed";
  if (
    adoption.length !== included.length ||
    new Set(adoption.map((entry) => entry.repo)).size !== adoption.length
  )
    return "stale";
  return included.every(({ repo }) =>
    adoption.some(
      (review) =>
        review.repo === repo.name &&
        review.branch === branch &&
        review.mainHead === repo.mainHead &&
        review.remote.url === repo.remote?.url &&
        review.remote.repositoryId === repo.remote?.repositoryId,
    ),
  )
    ? "ready"
    : "stale";
}

/** What the first push does to the branch the form names above it, by repository where it reads several. */
export function gitAdoptionSentence(
  review: HqGitAdoption,
  reviewed: ReadonlyArray<{ readonly repo: string }>,
): string {
  const said =
    review.remoteHead === null
      ? review.seed
        ? `The first push creates ${review.branch}.`
        : `The first push creates ${review.branch} with ${review.changedFiles} files.`
      : review.changedFiles === 0
        ? `The first push changes nothing on ${review.branch}.`
        : `The first push changes ${review.changedFiles} files on ${review.branch}. Mate's copy wins.`;
  return reviewed.every(({ repo }) => repo === review.repo) ? said : `${review.repo}: ${said}`;
}

/** The CI reads the kept token has on the branch; none of them is needed to add the environment. */
export function gitCiAccessRows(ci: HqTokenCiAccess): ReadonlyArray<string> {
  return (
    [
      ["Checks: Read", ci.checks],
      ["Commit statuses: Read", ci.statuses],
      ["Actions: Read", ci.actions],
    ] as const
  ).map(([permission, access]) =>
    access === "granted"
      ? `${permission}: granted`
      : access === "missing"
        ? `${permission}: missing. Add it to the token on GitHub.`
        : `${permission}: Mate couldn't test it.`,
  );
}

/** Explain rejected local input without guessing its host or changing the address. */
export function gitSetupRepositoryHint(address: string): string {
  const input = address.trim();
  if (/^(?:ssh:\/\/|[^/]+@[^/]+:)/i.test(input))
    return "SSH URLs are not supported. Enter an HTTPS repository address.";
  if (/^(?:https?:\/\/)?[^/]+@/i.test(input))
    return "Enter a repository address without credentials.";
  return "Enter the full address, like github.com/owner/repo.";
}

/** Resolve the person's address against HQ's code repositories, never the recipe. */
export function gitSetupRepository(
  repos: ReadonlyArray<RepoListEntry> | undefined,
  address: string,
  project = "",
) {
  const url = /^https:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`;
  const guide = gitTokenGuide(url, project);
  if (guide.kind !== "guide") return undefined;
  const roster = gitSetupRepositories(repos);
  if (roster === undefined) return undefined;
  const sameAddress = (value: string) => value.replace(/\.git\/?$/, "").replace(/\/$/, "");
  const existing =
    roster.find(
      ({ repo }) => repo.remote != null && sameAddress(repo.remote.url) === sameAddress(url),
    )?.repo ??
    (roster.length === 1 && roster[0]?.repo.remote == null ? roster[0]?.repo : undefined);
  const name = existing?.name ?? guide.repository.split("/").at(-1);
  if (!gitSetupRepoNameValid(name) || name === RECIPE_REPO) return undefined;
  const remote = existing?.remote;
  const sameRemote = remote != null && sameAddress(remote.url) === sameAddress(url);
  const stop = sameRemote && existing ? remoteStop(existing) : undefined;
  const connected = sameRemote && stop === undefined;
  // No token opens a repository its GitHub app reaches.
  const stopped = stop?.via === "app" ? leftOutWords(stop) : undefined;
  return { name, url, existing, guide, connected, sameRemote, stopped };
}
