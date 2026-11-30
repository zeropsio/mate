import { hqDetailTarget } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useOfficialHq } from "./accountHq";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./accountData";

const UNAVAILABLE = Atom.make(null);

/** The paired HQ session and account-store key that may start this detail read. */
export function useHqDetailTarget(kind: "app" | "mate", id: string | null) {
  const hq = useOfficialHq();
  const store = useAccountStoreForAdapters();
  const shownOrgId = useAccountOrgId();
  const key = useProjection(
    hqDetailTarget,
    id === null ? null : { kind, id, shownOrgId, sessionOrgId: hq?.orgId ?? null },
    UNAVAILABLE,
  );
  return { api: hq?.api ?? null, store, key };
}
