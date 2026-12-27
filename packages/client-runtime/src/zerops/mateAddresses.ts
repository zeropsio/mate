import { draftDisposition } from "./draftLook.ts";
import { classicCopyBranch } from "./serviceMap.ts";
import type { ZeropsLease } from "@t3tools/contracts";
import { normalizeGitRemoteUrl } from "@t3tools/shared/git";
import {
  leaseMayBeOf,
  repoOfUrl,
  type HqChange,
  type RepoListEntry,
} from "@t3tools/shared/hqChanges";
import { isRecipeChange } from "./projectFlow.ts";
import { repoRelationship } from "./repoState.ts";

export const isMateDraft = (change: HqChange, projectId: string): boolean =>
  change.mateProjectId === projectId &&
  change.mateGone !== true &&
  !isRecipeChange(change) &&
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

  const remote = repoRelationship(repository).address;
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
    // One branch name in each repository the change touches: a copy of any of them is its.
    return change.repos.some(({ repo }) => {
      const repository = repositories?.find((entry) => entry.name === repo);
      return (
        (lease !== undefined && leaseMatchesDraft(lease, branch, repository)) ||
        (!pooled && service === repo && classicCopyBranch(service, copies) === branch)
      );
    });
  });
}
