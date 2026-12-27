/**
 * What this organization may set a new service of each Zerops type to (`serviceTypeLimits`), and
 * whether it is on Zerops' free tier, which has no dedicated processors (docs billing/overview,
 * Limits): read while the put-live dialog sets production's services.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  freeTierAtom,
  type FreeTier,
  type SampledRead,
  serviceTypeOf,
  serviceTypesLimits,
  type ServiceTypeLimits,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useAccountDataOptional, useProjection } from "./ZeropsAccountData";

const NO_TIER = Atom.make<FreeTier | null>(null);
const UNREAD = Atom.make<Readonly<Record<string, SampledRead<ServiceTypeLimits>>>>({});

export interface OrganizationServiceLimits {
  /** A type's bounds as Zerops answered them; `undefined` until it did or where it could not. */
  readonly of: (importType: string) => ServiceTypeLimits | undefined;
  /** Each type was answered, or could not be. */
  readonly read: boolean;
  /** A known free tier: no dedicated processors until the organization's first top-up. */
  readonly freeTier: boolean;
}

export function useServiceTypeLimits(
  importTypes: ReadonlyArray<string>,
  /** Whether to ask for the free tier too: it bounds what a service is set to, never its price. */
  { tier: asksTier }: { readonly tier: boolean },
): OrganizationServiceLimits {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const demandDetail = account?.demandDetail;
  const typesKey = [...new Set(importTypes.map(serviceTypeOf))].toSorted().join(",");
  const types = useMemo(() => (typesKey === "" ? [] : typesKey.split(",")), [typesKey]);
  useEffect(() => {
    if (demandDetail === undefined || orgId === null) return;
    const releases = types.map((type) =>
      demandDetail({ family: "serviceTypeLimits", ownerId: type }),
    );
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, orgId, types]);
  const reads = useProjection(
    serviceTypesLimits,
    orgId === null || types.length === 0 ? null : { orgId, types },
    UNREAD,
  );
  const tier = useAtomValue(orgId === null || !asksTier ? NO_TIER : freeTierAtom(orgId));
  return {
    of: (importType) => reads[serviceTypeOf(importType)]?.value,
    read: types.every((type) => {
      const read = reads[type];
      return read?.value !== undefined || read?.status === "failed";
    }),
    freeTier: tier !== null,
  };
}
