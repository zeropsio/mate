/**
 * The claim of a Mate whose state names no owner, for the press that signs in its agent
 * (`claimThenSignIn`): `null` for a Mate HQ names an owner of, one whose owner the page has not
 * read, or with no HQ to ask.
 */
import { mateOwnerless } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useProjection } from "./accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";

const UNREAD = Atom.make(false);

export function useMateClaim(
  project: { readonly orgId: string; readonly projectId: string } | null | undefined,
): (() => Promise<unknown>) | null {
  const orgId = project?.orgId;
  const projectId = project?.projectId;
  const ownerless = useProjection(
    mateOwnerless,
    orgId === undefined || projectId === undefined ? null : { orgId, projectId },
    UNREAD,
  );
  const operations = useAccountOperationsOptional();
  return useMemo(
    () =>
      !ownerless || orgId === undefined || projectId === undefined || operations === null
        ? null
        : () =>
            operations.run(
              { kind: "claim-mate", orgId, projectId },
              { orgId, unobserved: HQ_UNFOLLOWED },
            ),
    [operations, orgId, ownerless, projectId],
  );
}
