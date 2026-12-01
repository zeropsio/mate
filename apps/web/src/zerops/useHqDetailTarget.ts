import { hqDetailTarget } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useOfficialHq } from "./accountHq";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";

const UNAVAILABLE = Atom.make(null);

/** The listed detail's account key and, where connected, the adapter that can demand it. */
export function useHqDetailTarget(kind: "app" | "mate", id: string | null) {
  const hq = useOfficialHq();
  const store = useAccountStoreForAdapters();
  const shownOrgId = useAccountOrgId();
  const sessionOrgId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  const key = useProjection(
    hqDetailTarget,
    id === null ? null : { kind, id, shownOrgId, sessionOrgId },
    UNAVAILABLE,
  );
  return { api: hq?.api ?? null, store, key };
}
