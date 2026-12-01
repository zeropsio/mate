/**
 * What a review's sheet names beside its own reads, off the candidate list the left menu reads
 * too: the project's name, its Draft, and the stage that follows `main`.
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
import { partLook, type PartLook } from "@t3tools/client-runtime/zerops/partLook";
import { mateParts } from "@t3tools/client-runtime/zerops/mateParts";
import type { ChangeReviewLook, DraftDisposition } from "@t3tools/client-runtime/zerops/draftLook";
import { classicCopyRead } from "@t3tools/client-runtime/zerops/serviceMap";
import type { ChangeLink, ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { useHqAppDetail, useHqAppReleases } from "~/zerops/useHqAppDetail";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";

import { draftSite, type DraftSite } from "~/zerops/draftOpening";
import { useHqAddress } from "~/zerops/projectFlows";
import { useLinkedChange, type LinkedChangeState } from "~/zerops/useLinkedChange";
import { useZeropsCandidates, useZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";

const UNREAD_CHANGE = Atom.make<HqChangeMetadata>({ kind: "reading" });

/** The held metadata read follows the change while the sheet is open. */
export function useChangeReviewRead(link: ChangeLink, version?: number, versionsAfter?: string) {
  const account = useAccountDataOptional();
  const app = useHqAppDetail(link.appId);
  const mateRecipe = app.recipes.mate;
  const mateTier = mateRecipe?.state === "present" ? mateRecipe.importYaml : undefined;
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
    mateTier,
    openChanges: app.openChanges,
    changes: app.changes,
    releases: app.releases,
    repos: app.repos,
  };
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

/**
 * Your app and the change's Draft, as `partLook` decides them for every surface, and the address
 * the Draft's copy answers at.
 */
export function useMatePreviews(
  appId: string,
  mateProjectId: string,
  mateTier: string | undefined,
  repository: string,
  repositoryUrl: string | undefined,
  disposition: DraftDisposition,
  mateGone: boolean,
  branch: string | undefined,
): PartLook & { readonly draftSite: DraftSite | undefined } {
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
  return useMemo(() => {
    const look = partLook({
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
    });
    if (row?.services === undefined || look.draft.kind !== "openable")
      return { ...look, draftSite: undefined };
    const { parts } = mateParts({
      services: row.services.hostnames.map((hostname) => ({ hostname })),
      routes: row.routes ?? [],
      pools: row.services.pools,
      controlPlane: row.service?.name,
      tier: mateTier,
      poolPairs,
      leases,
    });
    const { copy } = look.draft;
    const service = copy.kind === "lease" ? copy.alias : copy.hostname;
    return { ...look, draftSite: draftSite(parts, { service }) };
  }, [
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
  ]);
}
