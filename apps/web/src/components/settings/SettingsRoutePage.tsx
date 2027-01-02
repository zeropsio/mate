import type { ReactNode } from "react";

import { SidebarInset } from "../ui/sidebar";
import { SettingsFrame } from "./SettingsBar";

/**
 * A page behind the capsule, beside the menu, under the one bar they all share: every settings page,
 * and the two with an address of their own (Code at `/git`, Usage at `/usage`).
 */
export function SettingsRoutePage({ children }: { readonly children: ReactNode }) {
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none isolate">
      <div className="group/section flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <SettingsFrame>{children}</SettingsFrame>
      </div>
    </SidebarInset>
  );
}
