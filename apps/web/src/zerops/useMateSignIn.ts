import { mateSignIn } from "@t3tools/client-runtime/data";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";

const UNKNOWN = Atom.make(UNKNOWN_MATE_SIGN_IN);

export function useMateSignIn(projectId: string | undefined) {
  const orgId = useAccountOrgId();
  const viewer = useZeropsSessionOptional()?.user?.id;
  return useProjection(
    mateSignIn,
    orgId === null || projectId === undefined ? null : { orgId, projectId, viewer },
    UNKNOWN,
  );
}
