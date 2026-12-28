import { PanelLeftCloseIcon } from "lucide-react";
import type { ReactNode } from "react";
import { memo } from "react";
import { Link } from "@tanstack/react-router";

import { cn } from "~/lib/utils";

import { APP_BASE_NAME } from "../../branding";
import { MateMark } from "../MateMark";
import { Button } from "../ui/button";
import { SidebarFooter, SidebarHeader } from "../ui/sidebar";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
  status,
  find,
  order,
  scope,
  capsule,
}: {
  isElectron: boolean;
  /** The person and their Chief (`SidebarAccount`), its edge 16 px in from the screen's. */
  capsule?: ReactNode;
  /**
   * How current the menu is, while it is not (`SidebarHqStatus`): between the capsule and the
   * presses, so saying it moves neither. A phone's bar has no room beside them, and it stands in
   * Search's seat.
   */
  status?: ReactNode;
  /**
   * Search, the order the list goes by and whose Mates it shows, on the row's end edge 22 px in: the line the counts and
   * times under it end on. Absent where the menu does not offer them. A bar too narrow for the order (every phone's)
   * leaves it to Settings.
   */
  find?: ReactNode;
  order?: ReactNode;
  scope?: ReactNode;
}) {
  return (
    // The row is the top bar's (`--workspace-topbar-height`), so a page's header beside it shares
    // its centre and its bottom edge. Beside a desktop's traffic lights the bar is the title bar's
    // height, centred on them.
    <SidebarHeader variant="bar" dragRegion={isElectron} className="@container/sidebar-header">
      {capsule === undefined ? (
        <SidebarBrand />
      ) : (
        // Its round end stands on the centre of the faces under it, 41 px in.
        <span className="ms-[max(var(--workspace-controls-left),21px)] flex flex-none [-webkit-app-region:no-drag]">
          {capsule}
        </span>
      )}
      {status === undefined && find === undefined && scope === undefined ? null : (
        <div
          className="flex min-w-0 flex-1 items-center justify-end gap-2 pe-5.5"
          data-zerops-surface="sidebar-top-actions"
        >
          {status}
          {find === undefined ? null : (
            <span
              className={cn(
                status === undefined
                  ? "flex"
                  : "hidden pointer-fine:flex @min-[24.5rem]/sidebar-header:flex",
              )}
            >
              {find}
            </span>
          )}
          {order === undefined ? null : (
            <span
              className={cn(
                "hidden pointer-fine:@min-[22.5rem]/sidebar-header:flex",
                status === undefined
                  ? "@min-[24.5rem]/sidebar-header:flex"
                  : "@min-[27.125rem]/sidebar-header:flex",
              )}
            >
              {order}
            </span>
          )}
          {scope}
        </div>
      )}
    </SidebarHeader>
  );
});

function SidebarBrand() {
  return (
    // The mark leads to the page of all projects. It stands on the menu's faces' column, its centre
    // theirs (the owner, 2026-10-11: "alignment of Mate logo against mates below is shit").
    <Link
      aria-label={APP_BASE_NAME}
      className="ml-[max(var(--workspace-controls-left),22px)] flex h-9 w-7.5 min-w-0 shrink-0 items-center rounded-control text-foreground outline-hidden ring-ring focus-visible:ring-2"
      to="/zerops"
    >
      {/* The live mark alone, 30 x 36 centred in the row (the owner, 2026-10-12: "logo is too
          big, it can be smaller and still centered with the mates below"). Awake as it mounts:
          the boot frame painted the same mark in the same box, and this one takes over from it. */}
      <MateMark awake playful className="h-9 w-7.5" />
    </Link>
  );
}

/** A phone's way to close the menu, at its foot, beside a swipe and a tap outside it. */
export function SidebarCloseButton({ onClose }: { readonly onClose: () => void }) {
  return (
    <Button aria-label="Close the menu" onClick={onClose} size="icon-md" variant="sidebar">
      <PanelLeftCloseIcon aria-hidden="true" />
    </Button>
  );
}

/** The menu's foot: what stands to be known, then the row given (`SidebarNewProjectRow`). */
export const SidebarChromeFooter = memo(function SidebarChromeFooter({
  children,
}: {
  readonly children?: ReactNode;
}) {
  return (
    <SidebarFooter>
      <SidebarProviderUpdatePill />
      {children}
    </SidebarFooter>
  );
});
