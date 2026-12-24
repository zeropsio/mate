/**
 * What the viewer may do on a Mate is the Mate door's answer (`mateReach`): HQ's entry and their
 * role in HQ's person facts, the standing the Mate's own gate reads. Signers never establish it.
 */
import { readerReach, readerReaches } from "@t3tools/client-runtime/data/projections/mate";
import { mateConversationOffers, OWN_MATE_REACH } from "@t3tools/client-runtime/zerops/mateAccess";
import type { EnvironmentId } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useEnvironmentMateEntry } from "../state/session";
import { useAccountOrgId, useProjection } from "./accountData";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

export function useMateConversationOffers(
  environmentId: EnvironmentId | null,
  listedEntry: HqMateEntry | undefined,
) {
  return mateConversationOffers(useEnvironmentMateEntry(environmentId) ?? listedEntry);
}

/** A connection HQ admits nobody to (a local or desktop server): its person's own. */
const UNSAID = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: OWN_MATE_REACH,
  conversation: { read: false, write: false, live: false },
});

/**
 * The Mate door's reach for this connection's Mate; unsaid for a connection HQ admits nobody to.
 */
function useConnectionReach(environmentId: EnvironmentId | null) {
  const orgId = useAccountOrgId();
  const project = useEnvironmentProjectRef(environmentId);
  return useProjection(
    readerReach,
    orgId === null || project === null ? null : { orgId, projectId: project.projectId },
    UNSAID,
  );
}

/** Whether the viewer watches this Mate: HQ lets them read its conversations and not write. */
export function useMateWatching(environmentId: EnvironmentId | null): boolean {
  const { said, conversation } = useConnectionReach(environmentId);
  return said && conversation.read && !conversation.write;
}

/**
 * The viewer may open this Mate's designs, as HQ said it: its `work` door, the door the Mate's own
 * gate asks for them. Unsaid is no: what HQ holds of them is read for nobody on a guess.
 */
export function useMateDesignsReadable(projectId: string | null): boolean {
  const orgId = useAccountOrgId();
  // By the project HQ names for the Mate: with the Mate down from the first load, Zerops' listing
  // may not have tied its environment to a project yet.
  const { said, doors } = useProjection(
    readerReach,
    orgId === null || projectId === null ? null : { orgId, projectId },
    UNSAID,
  );
  return said && doors.work;
}

/** The viewer only reads this Mate once HQ has said they do not operate it. */
export function useMateReadOnly(environmentId: EnvironmentId | null): boolean {
  const { said, doors } = useConnectionReach(environmentId);
  return said && !doors.operate;
}

const NO_REACHES = Atom.make<ReturnType<typeof readerReaches.derive>>({});

/** Every Mate the viewer only reads (`useMateReadOnly`), by project id. */
export function useReadOnlyMates(): ReadonlySet<string> {
  const reaches = useProjection(readerReaches, useAccountOrgId(), NO_REACHES);
  return useMemo(
    () =>
      new Set(
        Object.entries(reaches).flatMap(([projectId, { said, doors }]) =>
          said && !doors.operate ? [projectId] : [],
        ),
      ),
    [reaches],
  );
}

/**
 * What the viewer reaches in this Mate, by door: the Mate door's answer once HQ said it. Until
 * then, and on a connection HQ admits nobody to, every door is offered and the Mate's gate decides.
 */
export function useMateReach(environmentId: EnvironmentId | null) {
  const { said, doors } = useConnectionReach(environmentId);
  return said ? doors : OWN_MATE_REACH;
}
