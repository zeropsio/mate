import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { createContext, useMemo, type ReactNode } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { useAccountFirstRun } from "~/zerops/firstRun";
import { useMenuRows } from "~/zerops/useMenuRows";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { NeedsYouBadge } from "../NeedsYouBadge";
import { useViewerWaits } from "./useSidebarWaiting";

export function useSidebarReading() {
  const { listing, refresh } = useZeropsCandidates();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const { rows, tree } = useMenuRows(held.rows);
  const waiting = useViewerWaits(rows);
  return useMemo(
    () => ({ listing, refresh, held, rows, tree, waiting }),
    [listing, refresh, held, rows, tree, waiting],
  );
}

export const SidebarReadingContext = createContext<ReturnType<typeof useSidebarReading> | null>(
  null,
);

export function SidebarReading({ children }: { readonly children: ReactNode }) {
  const reading = useSidebarReading();
  const orgId = useAccountOrgId();
  // At its first run the menu shows no number.
  const firstRun = useAccountFirstRun();
  return (
    <SidebarReadingContext.Provider value={reading}>
      <NeedsYouBadge count={firstRun ? 0 : reading.waiting.count} orgId={orgId} />
      {children}
    </SidebarReadingContext.Provider>
  );
}
