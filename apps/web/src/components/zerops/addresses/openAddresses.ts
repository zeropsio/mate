/**
 * Every door that names a place's addresses (a project card's menu, a stop's menu, a domain card
 * in a conversation) opens the one addresses sheet on that place.
 */
import { useCallback } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { useAddressesSheet, type AddressesSheetTarget } from "~/zerops/addressesSheet";

export type AddressesTarget = Omit<AddressesSheetTarget, "orgId">;

/** Opens a place's addresses sheet; without an organization there is none to open. */
export function useOpenAddresses(): (target: AddressesTarget) => void {
  const orgId = useAccountOrgId();
  return useCallback(
    (target) => {
      if (orgId !== null && orgId !== undefined)
        useAddressesSheet.getState().open({ ...target, orgId });
    },
    [orgId],
  );
}
