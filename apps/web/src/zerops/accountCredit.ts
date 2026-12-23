/** The organization's money as the menu reads it, where Zerops shows this person its finances. */
import { useAtomValue } from "@effect/atom-react";
import { organizationBillingAtom, type OrganizationBilling } from "@t3tools/client-runtime/data";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { Atom } from "effect/reactivity";

import { useLoadFilled } from "~/lib/loadFills";

import { useZeropsSessionOptional } from "./sessionContext";

const NO_BILLING = Atom.make<OrganizationBilling | null>(null);

/** It stands with the menu's fill (`loadFills`), never before it. */
export function useMenuBilling(): OrganizationBilling | null {
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const reads = organization !== null && mayReadBilling(organization.roleCode);
  const billing = useAtomValue(reads ? organizationBillingAtom(organization.id) : NO_BILLING);
  return useLoadFilled("menu") ? billing : null;
}
