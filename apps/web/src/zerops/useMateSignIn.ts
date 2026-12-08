import { mateSignIn, mateSigners } from "@t3tools/client-runtime/data";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { ZeropsUserId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";

const UNKNOWN = Atom.make(UNKNOWN_MATE_SIGN_IN);
const NO_SIGNERS = Atom.make<Readonly<Record<string, ZeropsUserId>> | undefined>(undefined);

export function useMateSignIn(projectId: string | undefined) {
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  return useProjection(
    mateSignIn,
    orgId === null || projectId === undefined ? null : { orgId, projectId, viewer },
    UNKNOWN,
  );
}

/** Who signs each of the Mate's logins in now, as HQ says it (`mateSigners`). */
export function useMateSigners(projectId: string | undefined) {
  const orgId = useAccountOrgId();
  return useProjection(
    mateSigners,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_SIGNERS,
  );
}
