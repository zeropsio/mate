import { draftDisposition } from "./draftLook.ts";
import { displayChangeTitle, type FlowPullRequest } from "./projectFlow.ts";
import { classicCopyBranch } from "./serviceMap.ts";
import { resolveCommit, sameCommit } from "./versionName.ts";
import type { PreviewAtAddress } from "./yourAppHas.ts";
import type { ZeropsLease } from "@t3tools/contracts";
import { normalizeGitRemoteUrl } from "@t3tools/shared/git";
import {
  leaseMayBeOf,
  repoOfUrl,
  type HqChange,
  type RepoListEntry,
} from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

export type AddressVersion =
  | { readonly role: "draft"; readonly title?: string | undefined; readonly number?: number }
  | { readonly role: "preview"; readonly standing: PreviewAtAddress }
  | { readonly role: "stage"; readonly title?: string; readonly at?: string }
  | {
      readonly role: "production";
      readonly release?: string;
      readonly at?: string;
      readonly outside?: true;
    };

export const isMateDraft = (change: HqChange, projectId: string): boolean =>
  change.mateProjectId === projectId &&
  change.mateGone !== true &&
  change.repo !== RECIPE_REPO &&
  change.standing?.draft?.kind !== "rule-stopped" &&
  !(change.standing?.draft?.kind === "ready" && change.standing.draft.note === "stopped") &&
  draftDisposition(change) === "open";

function leaseMatchesDraft(
  lease: ZeropsLease,
  branch: string,
  repository: RepoListEntry | undefined,
): boolean {
  if (
    lease.branch !== branch ||
    (lease.state !== "held" && lease.state !== "parked" && lease.state !== "unmounted") ||
    lease.acquiredAt === undefined ||
    lease.repo === undefined
  )
    return false;

  const remote = repository?.remote?.url ?? repository?.follows;
  if (remote !== undefined && normalizeGitRemoteUrl(lease.repo) === normalizeGitRemoteUrl(remote))
    return true;

  const changeRepo = repository?.url === undefined ? null : repoOfUrl(repository.url);
  const leaseRepo = repoOfUrl(lease.repo);
  return (
    changeRepo !== null &&
    leaseRepo !== null &&
    changeRepo.hq.toLowerCase() === leaseRepo.hq.toLowerCase() &&
    leaseMayBeOf(lease.repo, changeRepo)
  );
}

/** The HQ Draft that owns this address, by the copy's repository and branch. */
export function draftAtAddress(input: {
  readonly drafts: ReadonlyArray<HqChange> | undefined;
  readonly service: string;
  readonly pooled: boolean;
  readonly lease: ZeropsLease | undefined;
  readonly repositories: ReadonlyArray<RepoListEntry> | undefined;
  readonly copies: Parameters<typeof classicCopyBranch>[1];
}): HqChange | undefined {
  const { drafts, service, pooled, lease, repositories, copies } = input;
  return drafts?.find((change) => {
    const { branch } = change;
    if (change.mateGone === true || branch === undefined) return false;
    const repository = repositories?.find((repo) => repo.name === change.repo);
    return (
      (lease !== undefined && leaseMatchesDraft(lease, branch, repository)) ||
      (!pooled && service === change.repo && classicCopyBranch(service, copies) === branch)
    );
  });
}

type StageChange =
  | Pick<HqChange, "repo" | "title" | "mergedSha" | "mergedAt">
  | Pick<FlowPullRequest, "kind" | "title" | "mergeCommitSha" | "mergedAt">;

/** A Stage's running commit can name only the merge that produced it. */
export function stageVersionChange<T extends StageChange>(
  commit: string | undefined,
  changes: ReadonlyArray<T> | undefined,
): T | undefined {
  if (commit === undefined || changes === undefined) return undefined;
  const shaOf = (change: StageChange) =>
    "repo" in change ? (change.mergedSha ?? undefined) : change.mergeCommitSha;
  const sha = resolveCommit(commit, changes.map(shaOf));
  return changes.find((change) => sameCommit(sha, shaOf(change)));
}

export function stageAddressVersion(
  commit: string | undefined,
  changes: ReadonlyArray<StageChange> | undefined,
): Extract<AddressVersion, { role: "stage" }> {
  const change = stageVersionChange(commit, changes);
  return change === undefined
    ? { role: "stage" }
    : {
        role: "stage",
        title: displayChangeTitle(change),
        ...(change.mergedAt == null ? {} : { at: change.mergedAt }),
      };
}
