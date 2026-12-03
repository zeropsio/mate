import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";

import type { MateProjectPage } from "~/zerops/mateIdentities";
import { projectBoardLocation } from "~/zerops/projectBoardLocation";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export function ChatHeaderLinks({
  page,
  projectInMenu,
}: {
  readonly page: MateProjectPage | undefined;
  readonly projectInMenu: boolean;
}) {
  const navigate = useNavigate();
  return (
    <HeaderLinksView
      page={page}
      projectInMenu={projectInMenu}
      onOpenProject={(groupId) => {
        void navigate(projectBoardLocation(groupId));
      }}
    />
  );
}

/** A phone opens the Board from its actions menu. */
export function HeaderLinksView({
  page,
  projectInMenu = false,
  onOpenProject,
}: {
  readonly projectInMenu?: boolean;
  readonly page: MateProjectPage | undefined;
  readonly onOpenProject: (groupId: string) => void;
}) {
  if (projectInMenu || page?.kind === "none" || page === undefined) return null;
  if (page.kind === "unknown") {
    return (
      <span aria-hidden="true" className="invisible contents" data-header-link-held="" inert>
        <ProjectPageLink onOpen={() => {}} projectName={undefined} />
      </span>
    );
  }
  return (
    <ProjectPageLink onOpen={() => onOpenProject(page.groupId)} projectName={page.projectName} />
  );
}

export function ProjectPageLink({
  projectName,
  onOpen,
}: {
  readonly projectName: string | undefined;
  readonly onOpen: (() => void) | undefined;
}) {
  if (onOpen === undefined) return null;
  const label = projectName === undefined ? "Open the Board" : `Open the ${projectName} Board`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            data-zerops-surface="header-project-page"
            onClick={onOpen}
            size="xs"
            variant="sidebar"
          />
        }
      >
        Board
        <ArrowUpRightIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}
