/**
 * What a review's sheet names beside its own reads: its Draft.
 */
import {
  changeReadoutOfCompare,
  changeReadoutOfRecord,
  flowChange,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import {
  changeReadOwner,
  hqChangeMetadata,
  type HqChangeMetadata,
} from "@t3tools/client-runtime/data";
import type { ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ChangeLink, ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";
import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";

import { useHqAddress } from "~/zerops/projectFlows";
import { useLinkedChange, type LinkedChangeState } from "~/zerops/useLinkedChange";

const UNREAD_CHANGE = Atom.make<HqChangeMetadata>({ kind: "reading" });

/**
 * The held metadata read follows the change while the sheet is open: its review of `repo`, the
 * change's first repository where none is chosen.
 */
export function useChangeReviewRead(
  link: ChangeLink,
  version?: number,
  versionsAfter?: string,
  repo?: string,
) {
  const account = useAccountDataOptional();
  const app = useHqAppDetail(link.appId);
  const snapshot = {
    ...(repo === undefined ? {} : { repo }),
    ...(version === undefined ? {} : { version }),
  };
  const owner = changeReadOwner({
    link,
    ...(Object.keys(snapshot).length === 0 ? {} : { snapshot }),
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
 * Files that HQ hasn't recorded can be compared at the displayed ref when asked, in the repository
 * the review reads (`shown`): the one asked for, else the change's first, with its head in the view
 * shown and the Accepted version's frozen refs there.
 */
export function useReviewFiles(
  detail: ChangeMetadataResponse,
  look: ChangeReviewLook,
  askedRepo: string | undefined,
) {
  const { repos } = detail.change;
  const repo = repos.find((entry) => entry.repo === askedRepo)?.repo ?? repos[0]?.repo ?? "";
  const version = look.version?.repos.find((entry) => entry.repo === repo);
  const head = look.heads[repo] ?? null;
  const shown = { repo, head, version, ref: version?.headRef ?? head };
  const { ref } = shown;
  const [askedRef, setAskedRef] = useState<string>();
  const waiting = detail.review.files === null;
  const asked = waiting && ref !== null && askedRef === ref;
  const { views, again } = useGitBrowseReads(
    asked
      ? [
          {
            appId: detail.change.appId,
            repo: shown.repo,
            read: "compare",
            params: { base: shown.version?.main ?? "main", head: ref },
          },
        ]
      : [],
    true,
  );
  const compared = views[0];
  const recorded = changeReadoutOfRecord(detail.change, detail.review);
  return {
    shown,
    readout:
      compared?.state === "known" ? changeReadoutOfCompare(recorded, compared.answer) : recorded,
    show: waiting && ref !== null && !asked ? () => setAskedRef(ref) : undefined,
    loading: asked && (compared === undefined || compared.state === "unread"),
    reason:
      compared?.state === "failed" || compared?.state === "refused" ? compared.words : undefined,
    retry: again,
  };
}

/**
 * The change named by a draft pane, kept through a gap between HQ's lists, and HQ's own read of it
 * while neither list holds it.
 */
export function useDraftChange(change: { readonly groupId: string; readonly number: number }): {
  readonly pull: FlowPullRequest | undefined;
  readonly read: LinkedChangeState;
} {
  const detail = useHqAppDetail(change.groupId);
  const address = useHqAddress();
  const record = detail.changes?.find((entry) => entry.number === change.number);
  const linked = useLinkedChange(
    record === undefined ? { appId: change.groupId, number: change.number } : null,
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
