import type { ReactNode } from "react";

import { SidebarInset } from "../ui/sidebar";
import { SettingsFrame } from "./SettingsBar";

/**
 * A page of the organization's that keeps an address of its own outside `/settings` (Code at
 * `/git`, Usage at `/usage`): beside the menu, under the same bar as every page behind the capsule.
 */
export function SettingsRoutePage({ children }: { readonly children: ReactNode }) {
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <SettingsFrame>{children}</SettingsFrame>
      </div>
    </SidebarInset>
  );
}
