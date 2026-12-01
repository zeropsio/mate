import { draftDisposition, draftLook } from "./draftLook.ts";
import { displayChangeTitle, type FlowPullRequest } from "./projectFlow.ts";
import { classicCopyRead } from "./serviceMap.ts";
import { resolveCommit, sameCommit } from "./versionName.ts";
import type { PreviewAtAddress } from "./yourAppHas.ts";
import type { ZeropsLease } from "@t3tools/contracts";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

export const addressRoleTitle = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

export type MateAddressRole = keyof typeof addressRoleTitle;

export type AddressVersion =
  | { readonly role: "draft"; readonly title?: string; readonly number?: number }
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
  change.repo !== RECIPE_REPO &&
  draftDisposition(change) === "open";

/** The HQ Draft that owns this address, by the copy's repository and branch. */
export function draftAtAddress(input: {
  readonly drafts: ReadonlyArray<HqChange> | undefined;
  readonly service: string;
  readonly pooled: boolean;
  readonly lease: ZeropsLease | undefined;
  readonly repositories: ReadonlyArray<RepoListEntry> | undefined;
  readonly copies: Parameters<typeof classicCopyRead>[1];
}): HqChange | undefined {
  const { drafts, service, pooled, lease, repositories, copies } = input;
  return drafts?.find((change) => {
    const repository = repositories?.find((repo) => repo.name === change.repo);
    return (
      draftLook({
        disposition: "open",
        mateGone: change.mateGone === true,
        branch: change.branch,
        repositoryUrl: repository?.url,
        repositoryRemote: repository?.remote?.url ?? repository?.follows,
        leases: lease === undefined ? [] : [lease],
        classic:
          !pooled && service === change.repo
            ? { hostname: service, ...classicCopyRead(service, copies) }
            : null,
      }).kind === "openable"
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

/** What the panel's version line and tab still read while they move to AppAddress. */
export interface MateAddress {
  readonly role: MateAddressRole | undefined;
  readonly url: string;
  readonly name: string;
  readonly version?: AddressVersion;
}
