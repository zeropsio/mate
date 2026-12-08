/**
 * A project's places on its row (the menu by project): the environment tag sits among the row's
 * tags only while a place is not calm, and leads to the project's Overview, where each place stands
 * with its addresses.
 */
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { usePutLiveStanding } from "~/zerops/putLive";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useHeadingLine } from "./SidebarHeadingLine";
import type { HeadingLineInput } from "./SidebarHeadingLine.logic";
import { EnvDot } from "./SidebarProductionChip";
import type { ProductionChip } from "@t3tools/client-runtime/data/projections/place";
import {
  applicationSetupOf,
  projectSitesStatus,
  type SitesRowChange,
  type SitesStageDeploy,
  type SitesTone,
} from "./SidebarProjectSites.logic";

export interface ProjectSitesInput {
  readonly groupId: string;
  /** Production's and the stages' chips as drawn (`drawnChip`), for the environment tag. */
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  /** The heading line's input (`HeadingLineInput`): what comes up, lands, deploys. */
  readonly line: HeadingLineInput | undefined;
  /** The Stage jobs that can speak for a merged change on the project row, each naming its change. */
  readonly mergeDeploys?: ReadonlyArray<SitesStageDeploy> | undefined;
}

/** The row places `tag` among its tags. */
export function ProjectSites(
  props: ProjectSitesInput & {
    /** The change its row's own Work says (`MateRow`'s line): the tag leaves that change to it. */
    readonly rowChange?: SitesRowChange | undefined;
    readonly children: (parts: { readonly tag: ReactNode }) => ReactNode;
  },
): ReactNode {
  const { line, mergeDeploys, rowChange, children } = props;
  const { landing } = useHeadingLine(line);
  const shown = projectSitesStatus({
    prodChip: props.prodChip,
    stageChip: props.stageChip,
    line,
    landing,
    mergeDeploys,
    rowChange,
    releasing: usePutLiveStanding(props.groupId).kind === "going",
    setup: applicationSetupOf(useAtomValue(applicationOperationAtom(props.groupId))),
  });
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
              <EnvDot dot={shown.dot} label={shown.word} />
              {/* Where its row's title would give way for it, the dot alone stands for it
                  (`useTagsRoom`); the tooltip and its name say the rest. */}
              <span className="overflow-hidden in-data-tags-folded:max-w-0" data-menu-tag-word="">
                <span className="block ps-1.5">{shown.word}</span>
              </span>
            </span>
          </Badge>
        </TooltipTrigger>
        <TooltipPopup side="bottom">{shown.sentence}</TooltipPopup>
      </Tooltip>
    );
  return children({ tag });
}

/**
 * The environment tag's tone: red and amber on their status grounds, moving on the quiet ground a
 * Review mark wears, landed on the ok ground.
 */
const SITES_TONE: Readonly<Record<SitesTone, "danger" | "warning" | "neutral" | "success">> = {
  red: "danger",
  amber: "warning",
  busy: "neutral",
  ok: "success",
};
