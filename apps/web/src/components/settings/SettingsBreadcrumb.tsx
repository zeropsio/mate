import { Link, useNavigate } from "@tanstack/react-router";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { PageTrail, type Crumb } from "../zerops/system/Crumbs";
import { SETTINGS_SECTION_LABELS } from "./settingsSearch";

const SETTINGS_BREADCRUMB_LABELS: Readonly<Record<string, string | undefined>> =
  SETTINGS_SECTION_LABELS;

function settingsBreadcrumbLabel(pathname: string): string | null {
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  return SETTINGS_BREADCRUMB_LABELS[normalizedPathname] ?? null;
}

/** A page under the team — the invitation, or one person — says which, under *Team*. */
function teamPageLabel(pathname: string): string | null {
  const page = /^\/settings\/team\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (page === undefined) return null;
  return page === "invite" ? "Invite" : "Member";
}

export function SettingsBreadcrumb({
  narrow,
  onExit,
  pathname,
}: {
  readonly narrow: boolean;
  readonly onExit: () => void;
  readonly pathname: string;
}) {
  const navigate = useNavigate();
  const sectionLabel = settingsBreadcrumbLabel(pathname);
  const teamPage = teamPageLabel(pathname);
  if (narrow) {
    const trail: Crumb[] = [];
    if (sectionLabel === null && teamPage === null) {
      trail.push({ label: "Back", onClick: onExit });
    } else {
      trail.push({
        label: "Settings",
        onClick: () => void navigate({ to: "/settings" }),
      });
    }
    if (teamPage !== null) {
      trail.push({
        label: SETTINGS_SECTION_LABELS["/settings/team"],
        onClick: () => void navigate({ to: "/settings/team" }),
      });
    }
    trail.push({ label: teamPage ?? sectionLabel ?? "Settings" });
    return <PageTrail trail={trail} />;
  }

  if (teamPage !== null)
    return (
      <WorkspaceBreadcrumb ariaLabel="Settings breadcrumb">
        <WorkspaceBreadcrumbItem>Settings</WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
        <WorkspaceBreadcrumbItem>
          <Link className="hover:text-foreground" to="/settings/team">
            Team
          </Link>
        </WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
        <WorkspaceBreadcrumbItem current>{teamPage}</WorkspaceBreadcrumbItem>
      </WorkspaceBreadcrumb>
    );

  return (
    <WorkspaceBreadcrumb ariaLabel="Settings breadcrumb">
      {sectionLabel ? (
        <>
          <WorkspaceBreadcrumbItem>Settings</WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator />
        </>
      ) : null}
      <WorkspaceBreadcrumbItem current className="truncate">
        {sectionLabel ?? "Settings"}
      </WorkspaceBreadcrumbItem>
    </WorkspaceBreadcrumb>
  );
}
