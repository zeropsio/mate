/**
 * A Chief's way out to its organization, in every header the Chief wears — its conversation's, the
 * Chief page's, its view while it comes up: *Overview*, the overview's cards in the conversation's
 * right panel, or the overview page where there is no conversation to hold a panel.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";

import { useRightPanelStore } from "~/rightPanelStore";

import { ProjectsIcon } from "../../Icons";
import { Button } from "../../ui/button";
import { PROJECTS_PAGE_NAME } from "../projects/projectsView.logic";
import { chiefOverviewWay } from "./chiefTop.logic";

export function ChiefOverviewButton({
  threadRef,
}: {
  /** The conversation whose panel holds the overview; null opens the overview page. */
  readonly threadRef: ScopedThreadRef | null;
}) {
  const navigate = useNavigate();
  return (
    <Button
      aria-label={PROJECTS_PAGE_NAME}
      data-zerops-surface="chief-overview"
      onClick={() => {
        const way = chiefOverviewWay(threadRef);
        if (way.kind === "page") void navigate({ to: way.to });
        else useRightPanelStore.getState().open(way.threadRef, way.panel);
      }}
      size="sm"
      variant="outline"
    >
      <ProjectsIcon />
      <span className="hidden text-line @3xl/header-actions:inline">{PROJECTS_PAGE_NAME}</span>
    </Button>
  );
}
