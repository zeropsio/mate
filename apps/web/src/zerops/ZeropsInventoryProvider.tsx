import { RegistryContext } from "@effect/atom-react";
import { NOT_READ_INVENTORY } from "@t3tools/client-runtime/data";
import { useContext, useEffect, type ReactNode } from "react";
import { zeropsSessionAtom } from "../state/zerops";
import { useZeropsData } from "./zeropsDataContext";
import { useZeropsSession } from "./ZeropsSessionProvider";
import {
  HeldInventoryContext,
  InventoryContext,
  AccountTroubleContext,
  useAccountTrouble,
  useHeldInventory,
  useInventoryRead,
} from "./inventoryContext";
export { useZeropsInventory } from "./inventoryContext";

/** The session is already verified. Navigation renders its own coverage, without a second grant gate. */
export function ZeropsInventoryProvider({ children }: { readonly children: ReactNode }) {
  const { activeOrganization, organizationStatus, status } = useZeropsSession();
  const { organizationRef } = useZeropsData();
  const registry = useContext(RegistryContext);
  const read = useInventoryRead() ?? NOT_READ_INVENTORY;
  useEffect(() => {
    registry.set(zeropsSessionAtom, {
      status,
      organizationStatus,
      activeOrganization:
        activeOrganization === null ? null : organizationRef(activeOrganization.id),
    });
  }, [registry, status, organizationStatus, activeOrganization, organizationRef]);
  const held = useHeldInventory() ?? NOT_READ_INVENTORY;
  return (
    <InventoryContext value={read}>
      <HeldInventoryContext value={held}>
        <InventoryTroubleProvider>{children}</InventoryTroubleProvider>
      </HeldInventoryContext>
    </InventoryContext>
  );
}

/** Only the account line subscribes to connection recovery. */
function InventoryTroubleProvider({ children }: { readonly children: ReactNode }) {
  return <AccountTroubleContext value={useAccountTrouble()}>{children}</AccountTroubleContext>;
}
