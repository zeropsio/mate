/**
 * Observe HQ's discussion for the open review. The account store retains its last read and
 * keeps it current while the review is open, including while Comments is folded.
 */
import {
  changeDiscussion,
  discussionDemand,
  type ChangeDiscussionRead,
} from "@t3tools/client-runtime/data";
import type { ChangeDiscussionLink } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useAccountDataOptional, useProjection } from "./ZeropsAccountData";

export interface ChangeDiscussion {
  readonly state: ChangeDiscussionRead;
  readonly retry?: (() => void) | undefined;
}

const READING = Atom.make<ChangeDiscussionRead>({ kind: "reading" });

export function useChangeDiscussion({
  appId,
  repo,
  number,
  version,
}: ChangeDiscussionLink): ChangeDiscussion {
  const account = useAccountDataOptional();
  const orgId = account?.orgId;
  const demandDetail = account?.demandDetail;
  const change = useMemo<ChangeDiscussionLink>(
    () => ({ appId, repo, number, ...(version === undefined ? {} : { version }) }),
    [appId, number, repo, version],
  );
  const key = useMemo(() => (orgId == null ? null : { orgId, link: change }), [change, orgId]);
  useEffect(() => demandDetail?.(discussionDemand(change)), [change, demandDetail]);
  return { state: useProjection(changeDiscussion, key, READING), retry: account?.retry };
}
