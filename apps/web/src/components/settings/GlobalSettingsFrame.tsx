import { Navigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { isElectron } from "~/env";
import { SidebarInset } from "../ui/sidebar";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { SettingsBreadcrumb } from "./SettingsBreadcrumb";
import { SettingsSectionListPage } from "./SettingsNavigation";

export function GlobalSettingsFrame({
  children,
  narrow,
  pathname,
}: {
  readonly children?: ReactNode;
  readonly narrow: boolean;
  readonly pathname: string;
}) {
  const navigateToMainApp = useNavigateToMainApp();
  const index = pathname === "/settings" || pathname === "/settings/";

  useEffect(() => {
    if (narrow) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      event.preventDefault();

      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLElement) {
        activeElement.blur();
      }

      void navigateToMainApp();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [narrow, navigateToMainApp]);

  if (index && !narrow) return <Navigate to="/settings/general" replace />;

  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <WorkspacePageHeader electron={isElectron}>
          <SettingsBreadcrumb narrow={narrow} onExit={navigateToMainApp} pathname={pathname} />
        </WorkspacePageHeader>

        <div className="min-h-0 flex flex-1 flex-col">
          {index ? <SettingsSectionListPage pathname={pathname} /> : children}
        </div>
      </div>
    </SidebarInset>
  );
}
