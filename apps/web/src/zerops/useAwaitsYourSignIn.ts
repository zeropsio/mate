import { mateSignInAsks } from "@t3tools/client-runtime/data/projections/mate";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { Atom } from "effect/reactivity";
import { useCallback } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";

const NO_ASKS = Atom.make<ReturnType<typeof mateSignInAsks.derive>>({});

/** A sign-in that holds the Add a Mate offer (`mateSignInAsks`), a first sign-in while connecting included. */
export function useAwaitsYourSignIn(): (candidate: ZeropsCandidate) => boolean {
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  const asks = useProjection(
    mateSignInAsks,
    orgId === null || viewer === undefined ? null : { orgId, viewer },
    NO_ASKS,
  );
  return useCallback((candidate: ZeropsCandidate) => asks[candidate.project.id] === true, [asks]);
}
