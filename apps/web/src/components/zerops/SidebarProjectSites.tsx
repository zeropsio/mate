/**
 * A project's places on its row (the menu by project): the environment tag sits among the row's
 * tags only while a place is not calm, and leads to the project's Overview, where each place stands
 * with its addresses. A quiet tag (a Stage being created) is its dot alone, named by its sentence.
 */
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type {
  ProjectSitesRead,
  SitesTone,
  SitesWork,
} from "@t3tools/client-runtime/data/projections/project";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useHeadingLine } from "./SidebarHeadingLine";
import { EnvDot } from "./SidebarProductionChip";
import type { ChipDot } from "./SidebarProductionChip.logic";
import { shownSitesTag } from "./SidebarProjectSites.logic";

export interface ProjectSitesInput {
  readonly groupId: string;
  /** The project's places tag (`projectSites`). */
  readonly sites: ProjectSitesRead;
}

/** The row places `tag` among its tags. */
export function ProjectSites(
  props: ProjectSitesInput & {
    /** The change its row's own Work says (`MateRow`'s line): the tag leaves that change to it. */
    readonly rowChange?: SitesWork | undefined;
    readonly children: (parts: { readonly tag: ReactNode }) => ReactNode;
  },
): ReactNode {
  const { sites, rowChange, children } = props;
  const { landing } = useHeadingLine(sites.line);
  const shown = shownSitesTag(sites, landing, rowChange);
  const tag =
    shown === undefined ? null : (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={shown.sentence}
              className="flex shrink-0"
              data-zerops-surface="sidebar-project-env-tag"
              render={
                <Link
                  params={{ groupId: props.groupId }}
                  search={{}}
                  to="/group/$groupId/settings"
                />
              }
              variant="bare"
            />
          }
        >
          <Badge door tone={SITES_TONE[shown.tone]}>
            <span className="flex items-center">
              <EnvDot dot={SITES_DOT[shown.tone]} label={shown.word} />
              {/* Where its row's title would give way for it, the dot alone stands for it
                  (`useTagsRoom`); the tooltip and its name say the rest. */}
              {shown.quiet === true ? null : (
                <span className="overflow-hidden in-data-tags-folded:max-w-0" data-menu-tag-word="">
                  <span className="block ps-1.5">{shown.word}</span>
                </span>
              )}
            </span>
          </Badge>
        </TooltipTrigger>
        <TooltipPopup side="bottom">{shown.sentence}</TooltipPopup>
      </Tooltip>
    );
  return children({ tag });
}

/** The tag's dot: failed, attention, moving or landed. */
const SITES_DOT: Readonly<Record<SitesTone, ChipDot>> = {
  red: "failed",
  amber: "attention",
  neutral: "off",
  busy: "spinner",
  ok: "ok",
};

/**
 * The environment tag's tone: red and amber on their status grounds, moving on the quiet ground a
 * Review mark wears, landed on the ok ground.
 */
const SITES_TONE: Readonly<Record<SitesTone, "danger" | "warning" | "neutral" | "success">> = {
  red: "danger",
  amber: "warning",
  neutral: "neutral",
  // oxlint-disable-next-line t3code/tone-meaning -- a moving tag wears the quiet ground a Review mark wears; its spinner says busy
  busy: "neutral",
  ok: "success",
};
