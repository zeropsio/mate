/**
 * What a review's sheet names beside its own reads, off the candidate list the left menu reads
 * too: the project's name and its Draft.
 */
import {
  buildCanonicalGroupTree,
  changeReadoutOfCompare,
  changeReadoutOfRecord,
  flowChange,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import {
  changeReadOwner,
  hqChangeMetadata,
  type HqChangeMetadata,
} from "@t3tools/client-runtime/data";
import { partDraftLook } from "@t3tools/client-runtime/zerops/partLook";
import type {
  ChangeReviewLook,
  DraftDisposition,
  DraftLook,
} from "@t3tools/client-runtime/zerops/draftLook";
import { classicCopyRead } from "@t3tools/client-runtime/zerops/serviceMap";
import type { ChangeLink, ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { useHqAppDetail, useHqAppReleases } from "~/zerops/useHqAppDetail";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";

import { useHqAddress } from "~/zerops/projectFlows";
import { useHqPictureSource } from "~/zerops/useProjectedHqPicture";
import { useLinkedChange, type LinkedChangeState } from "~/zerops/useLinkedChange";
import { useZeropsCandidates, useZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsChangeCommits } from "~/zerops/useZeropsChangeCommits";
import { useZeropsChangeFileDiffs } from "~/zerops/useZeropsChangeFileDiffs";

import { useReviewFold } from "./ZeropsReviewSurface";

const UNREAD_CHANGE = Atom.make<HqChangeMetadata>({ kind: "reading" });

/** The held metadata read follows the change while the sheet is open. */
export function useChangeReviewRead(link: ChangeLink, version?: number, versionsAfter?: string) {
  const account = useAccountDataOptional();
  const app = useHqAppDetail(link.appId);
  const owner = changeReadOwner({
    link,
    ...(version === undefined ? {} : { snapshot: { version } }),
    ...(versionsAfter === undefined ? {} : { versionsAfter }),
  });
  useDetailDemand("hqChangeMetadata", undefined, owner);
  const read = useProjection(
    hqChangeMetadata,
    account?.orgId == null ? null : { orgId: account.orgId, owner },
    UNREAD_CHANGE,
  );
  const retryDetail = account?.retryDetail;
  const readAgain = useCallback(
    () => retryDetail?.({ family: "hqChangeMetadata", ownerId: owner }),
    [owner, retryDetail],
  );
  return {
    read,
    readAgain,
    openChanges: app.openChanges,
    changes: app.changes,
    releases: app.releases,
    repos: app.repos,
  };
}

/**
 * A change's record as its review's read holds it (every version accepted, who merged it), asked
 * for only while `link` is given: a change's card wants it as its history is about to unfold.
 */
export function useChangeRecord(link: ChangeLink | null) {
  const account = useAccountDataOptional();
  const owner = link === null ? null : changeReadOwner({ link });
  useDetailDemand("hqChangeMetadata", undefined, owner);
  const read = useProjection(
    hqChangeMetadata,
    account?.orgId == null || owner === null ? null : { orgId: account.orgId, owner },
    UNREAD_CHANGE,
  );
  return read.kind === "read" ? read.detail.change : undefined;
}

/** Files that HQ hasn't recorded can be compared at the displayed ref when asked. */
export function useReviewFiles(detail: ChangeMetadataResponse, look: ChangeReviewLook) {
  const ref = look.version?.headRef ?? look.head;
  const [askedRef, setAskedRef] = useState<string>();
  const waiting = detail.review.files === null;
  const asked = waiting && ref !== null && askedRef === ref;
  const { views, again } = useGitBrowseReads(
    asked
      ? [
          {
            appId: detail.change.appId,
            repo: detail.change.repo,
            read: "compare",
            params: { base: look.version?.main ?? "main", head: ref },
          },
        ]
      : [],
    true,
  );
  const compared = views[0];
  const recorded = changeReadoutOfRecord(detail.change, detail.review);
  return {
    readout:
      compared?.state === "known" ? changeReadoutOfCompare(recorded, compared.answer) : recorded,
    show: waiting && ref !== null && !asked ? () => setAskedRef(ref) : undefined,
    loading: asked && (compared === undefined || compared.state === "unread"),
    reason:
      compared?.state === "failed" || compared?.state === "refused" ? compared.words : undefined,
    retry: again,
  };
}

/** The sheet and panel open the same on-demand files, diffs and commits for the version shown. */
export function useChangeReviewSections(detail: ChangeMetadataResponse, look: ChangeReviewLook) {
  const { appId, repo, number } = detail.change;
  const link = { appId, repo, number };
  const files = useReviewFiles(detail, look);
  const diffs = useZeropsChangeFileDiffs({
    ...link,
    base: files.readout.diffBase,
    head: look.head ?? undefined,
  });
  const commitsFold = useReviewFold();
  const recorded = detail.review.commits !== null;
  const commits = useZeropsChangeCommits(
    commitsFold.open && !recorded
      ? { link, head: look.head ?? undefined, version: look.version?.number, main: undefined }
      : null,
  );
  const readout = commits.readout;
  const shown = recorded
    ? { kind: "read" as const, value: files.readout.commits }
    : readout.kind === "read"
      ? { kind: "read" as const, value: readout.value.commits }
      : readout;
  const sha = look.version?.headRef ?? look.head;
  const pictures = useHqPictureSource();
  return {
    code: sha === null ? undefined : { appId, repo, sha },
    files,
    diffs,
    commits: shown,
    commitsFold,
    onRetryCommits: commits.retry,
    pictures,
  };
}

/** The project's name, as the menu names it. */
export function useGroupName(groupId: string): string | undefined {
  const { listing } = useZeropsCandidates();
  return useMemo(
    () =>
      buildCanonicalGroupTree(heldCandidates(listing).rows, { order: "name" }).groups.find(
        (entry) => entry.group.groupId === groupId,
      )?.group.name,
    [groupId, listing],
  );
}

/**
 * The change named by a draft pane, kept through a gap between HQ's lists, and HQ's own read of it
 * while neither list holds it.
 */
export function useDraftChange(change: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}): { readonly pull: FlowPullRequest | undefined; readonly read: LinkedChangeState } {
  const detail = useHqAppDetail(change.groupId);
  const address = useHqAddress();
  const record = detail.changes?.find(
    (entry) => entry.repo === change.repository && entry.number === change.number,
  );
  const linked = useLinkedChange(
    record === undefined
      ? { appId: change.groupId, repo: change.repository, number: change.number }
      : null,
  );
  const linkedPull = linked.kind === "read" ? linked.pull : undefined;
  const current = useMemo(
    () => (record === undefined ? linkedPull : flowChange(record, address)),
    [record, linkedPull, address],
  );
  const [held, setHeld] = useState(current);
  const visible = linked.kind === "gone" ? undefined : (current ?? held);
  if (visible !== held) setHeld(visible);
  return { pull: visible, read: linked };
}

/** The on-demand Draft copy and its state. */
export function usePartDraftLook(
  appId: string,
  mateProjectId: string,
  mateTier: string | undefined,
  repository: string,
  repositoryUrl: string | undefined,
  disposition: DraftDisposition,
  mateGone: boolean,
  branch: string | undefined,
): DraftLook {
  const { listing } = useZeropsDetailCandidates();
  const appIds = useMemo(() => [appId], [appId]);
  const repo = useHqAppReleases(appIds)
    .repos.get(appId)
    ?.find((entry) => entry.name === repository);
  const repositoryRemote = repo?.remote?.url ?? repo?.follows;
  const copies = useMatesLeases([{ projectId: mateProjectId }])[mateProjectId];
  const leases = copies?.leases;
  const poolPairs = copies?.poolPairs;
  const row = heldCandidates(listing).rows.find((entry) => entry.project.id === mateProjectId);
  const classic = classicCopyRead(repository, copies?.copies);
  const classicBranch = classic.branch;
  const classicState = classic.copyState;
  return useMemo(
    () =>
      partDraftLook({
        project:
          row?.services === undefined
            ? undefined
            : {
                routes: row.routes ?? [],
                hostnames: row.services.hostnames,
                pools: row.services.pools,
                controlPlane: row.service?.name,
              },
        tier: mateTier,
        repository,
        repositoryUrl,
        repositoryRemote,
        poolPairs,
        disposition,
        mateGone,
        branch,
        leases,
        classic: { branch: classicBranch, copyState: classicState },
      }),
    [
      row,
      mateTier,
      repository,
      repositoryUrl,
      repositoryRemote,
      disposition,
      mateGone,
      branch,
      leases,
      poolPairs,
      classicBranch,
      classicState,
    ],
  );
}
