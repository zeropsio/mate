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

type MateProject = { readonly orgId: string; readonly projectId: string } | null | undefined;

/** HQ's state names nobody the Mate's owner; false while it is not read. */
export const useMateOwnerless = (project: MateProject): boolean =>
  useProjection(
    mateOwnerless,
    project == null ? null : { orgId: project.orgId, projectId: project.projectId },
    UNREAD,
  );

export function useMateClaim(project: MateProject): (() => Promise<unknown>) | null {
  const orgId = project?.orgId;
  const projectId = project?.projectId;
  const ownerless = useMateOwnerless(project);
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
