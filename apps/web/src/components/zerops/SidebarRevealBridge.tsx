/**
 * The left menu comes out to show what a surface asked it to show.
 *
 * A reveal (`sidebarReveal.ts`) is answered by the tree, and the tree is only
 * drawn while the menu is: a phone's menu is a sheet, and a collapsed menu is
 * out of sight. So an ask opens the menu —
 * the sheet on a phone, the panel on a desktop — and the tree, drawn again,
 * answers it. On the settings pages the menu is the settings' own and shows
 * no tree (`showable`).
 *
 * A phone's menu goes away again for what was asked in front of it (`inFront.ts`): a pressed
 * notification's conversation opened unseen behind it.
 *
 * Lives inside the sidebar's provider, beside its toggle, because only there
 * can the menu be opened.
 */
import { useEffect, useRef } from "react";

import { useFoldsForAsk } from "~/zerops/inFront";
import { useSidebarReveal } from "~/zerops/sidebarReveal";

import { useSidebar } from "../ui/sidebar";

export function SidebarRevealBridge() {
  const { isMobile, openMobile, setOpenMobile, open, setOpen } = useSidebar();
  const seq = useSidebarReveal((state) => state.revealing?.seq ?? null);
  const answered = useRef<number | null>(null);

  useFoldsForAsk(isMobile && openMobile, () => setOpenMobile(false));

  useEffect(() => {
    if (seq === null || seq === answered.current) return;
    answered.current = seq;
    if (isMobile) {
      if (!openMobile) setOpenMobile(true);
    } else if (!open) {
      void setOpen(true);
    }
  }, [isMobile, open, openMobile, seq, setOpen, setOpenMobile]);

  return null;
}
