import { useAtomValue } from "@effect/atom-react";

import { useHqAppDetail } from "~/zerops/useHqAppDetail";
/**
 * A project's places on its row (the menu by project): the project's places panel
 * (`ProjectPlacesRead`) behind two doors. The globe sits in the row's hover slot and ⌘-click opens
 * production; the environment tag sits among the row's tags only while a place is not calm.
 */
import { type AppPlaceAddressRead, type ZeropsPublicRoute } from "@t3tools/client-runtime/zerops";

import { PROJECT_PLACES_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { GlobeIcon, LayoutDashboardIcon } from "lucide-react";
import { useId, useMemo, useState, type ReactElement, type ReactNode } from "react";

import { isMacPlatform } from "~/lib/utils";

import { useAppPlaceAddresses } from "~/zerops/useAppAddresses";

import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { usePutLiveStanding } from "~/zerops/putLive";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

import { useHeadingLine } from "./SidebarHeadingLine";
import { useAddressTime } from "./system/useAddressTime";
import type { HeadingLineInput } from "./SidebarHeadingLine.logic";

import { EnvDot } from "./SidebarProductionChip";
import type { ChipMenuModel, ProductionChip } from "./SidebarProductionChip.logic";
import {
  productionShortcut,
  applicationSetupOf,
  projectSitesStatus,
  type SitesStageDeploy,
  type SitesStatus,
  type SitesTone,
} from "./SidebarProjectSites.logic";

import type { ZeropsMateOwner } from "~/zerops/useZeropsMateOwners";

import { ProjectPlacesPopover, ProjectPlacesRead } from "./ProjectPlaces";

/** One of the project's Mates, as the globe and the addresses sheet read it. */
export interface SitesMate {
  /** The listing's row (`ZeropsCandidatePresentation`): its routes where read. */
  readonly candidate: {
    readonly project: { readonly id: string };
    readonly routes?: ReadonlyArray<ZeropsPublicRoute>;
  };
  readonly name: string;
  /** Whose it is, where it is a colleague's (ZeropsMateOwner): "Vira · Theo's". */
  readonly owner: ZeropsMateOwner | undefined;
}

export interface ProjectSitesInput {
  readonly groupId: string;
  readonly projectName: string;
  /** Production's menu model as of the moment the popover opens (`productionMenu`); undefined where the project has none. */
  readonly production: ((nowMs: number) => ChipMenuModel) | undefined;
  /** Production facts already held by the menu, for the globe's direct shortcut. */
  readonly productionAddressRead?: AppPlaceAddressRead | undefined;
  /** The stages' menu model (`stageMenu`), each stage and each being created; undefined where none. */
  readonly stages: ((nowMs: number) => ChipMenuModel) | undefined;
  /** Every Mate of the project, in the menu's kid order (yours first, then colleagues', each by creation). */
  readonly mates: ReadonlyArray<SitesMate>;
  /** Production's and the stages' chips as drawn (`drawnChip`), for the environment tag. */
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  /** The heading line's input (`HeadingLineInput`): what comes up, lands, deploys. */
  readonly line: HeadingLineInput | undefined;
  /** The Stage jobs that can speak for a merged change on the project row. */
  readonly mergeDeploys?: ReadonlyArray<SitesStageDeploy> | undefined;
  /** The project's own page; absent, no door to it is drawn. */
  readonly onOpenPage?: (() => void) | undefined;
}

const NO_PLACE_READ: AppPlaceAddressRead = {
  groupFlow: undefined,
  flow: undefined,
  productionSince: undefined,
};
const productionStageTitle = (name: string) => name;

const sameStatus = (left: SitesStatus | undefined, right: SitesStatus | undefined) =>
  left?.tone === right?.tone &&
  left?.word === right?.word &&
  left?.sentence === right?.sentence &&
  left?.section === right?.section;

/** One popover, two doors: the row places `tag` among its tags and `globe` in its hover slot. */
export function ProjectSites(
  props: ProjectSitesInput & {
    readonly children: (parts: { readonly tag: ReactNode; readonly globe: ReactNode }) => ReactNode;
  },
): ReactNode {
  const { projectName, production, stages, mates, line, mergeDeploys, children } = props;
  const { landing } = useHeadingLine(line);
  const { changes } = useHqAppDetail(mergeDeploys?.length ? props.groupId : null);
  const status = projectSitesStatus({
    prodChip: props.prodChip,
    stageChip: props.stageChip,
    line,
    landing,
    mergeDeploys,
    changes,
    releasing: usePutLiveStanding(props.groupId).kind === "going",
    setup: applicationSetupOf(useAtomValue(applicationOperationAtom(props.groupId))),
  });
  const [open, setOpen] = useState(false);
  const [door, setDoor] = useState<"globe" | "tag">("globe");
  // The tag stays while the popover it opened is open, so the popover never loses its anchor.
  const [held, setHeld] = useState(status);
  if (status !== undefined && !sameStatus(status, held)) setHeld(status);
  const shown = status ?? (open && door === "tag" ? held : undefined);
  const id = useId();
  const globeId = `${id}-globe`;
  const tagId = `${id}-tag`;

  // What the doors say needs no moment: addresses do not age.
  const restingProduction = production?.(0);
  const restingStages = stages?.(0);
  const noPlaceAddresses = [restingProduction, restingStages].every(
    (menu) =>
      menu?.stops.every(({ routes, empty, git }) => routes.length === 0 || empty || git) ?? true,
  );
  const none = noPlaceAddresses && mates.every(({ candidate }) => candidate.routes?.length === 0);
  const formatMoment = useAddressTime();
  const { addresses } = useAppPlaceAddresses(
    props.productionAddressRead ?? NO_PLACE_READ,
    useMemo(() => ({ stageTitle: productionStageTitle, formatMoment }), [formatMoment]),
  );
  const prodUrl = productionShortcut(addresses)?.url;
  const mac = typeof navigator !== "undefined" && isMacPlatform(navigator.platform);
  const globeTip = none
    ? "No addresses yet"
    : prodUrl === undefined
      ? "Addresses"
      : `Addresses · ${mac ? "⌘" : "Ctrl"}-click opens production`;
  const openProduction = () => {
    if (prodUrl !== undefined) window.open(prodUrl, "_blank", "noopener,noreferrer");
  };

  const close = () => {
    setOpen(false);
  };
  const globe = (
    <Tooltip>
      <TooltipTrigger
        render={
          <PopoverTrigger
            id={globeId}
            onAuxClick={(event) => {
              if (event.button !== 1 || prodUrl === undefined) return;
              event.preventDefault();
              openProduction();
            }}
            onClick={(event) => {
              if (!(event.metaKey || event.ctrlKey) || prodUrl === undefined) return;
              event.preventBaseUIHandler();
              openProduction();
            }}
            render={
              <Button
                aria-label={`Addresses of ${projectName}`}
                // A finger never hovers: the row's ··· holds its addresses ("Addresses").
                className="group/globe pointer-coarse:hidden"
                data-empty={none ? "" : undefined}
                data-zerops-surface="sidebar-project-sites"
                size="icon-sm"
                variant="sidebar"
              />
            }
          />
        }
      >
        {/* Dimmed, still pressable, where nothing anywhere has an address yet. */}
        <GlobeIcon
          aria-hidden="true"
          className={
            none
              ? "size-3.5 opacity-45 transition-opacity group-hover/globe:opacity-100 group-data-popup-open/globe:opacity-100"
              : "size-3.5"
          }
        />
      </TooltipTrigger>
      {open ? null : <TooltipPopup side="bottom">{globeTip}</TooltipPopup>}
    </Tooltip>
  );
  const tag =
    shown === undefined ? null : (
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              id={tagId}
              render={
                <Button
                  aria-label={shown.sentence}
                  className="flex shrink-0"
                  data-zerops-surface="sidebar-project-env-tag"
                  variant="bare"
                />
              }
            />
          }
        >
          <Badge door tone={SITES_TONE[shown.tone]}>
            <span className="flex items-center gap-1.5">
              <EnvDot dot={shown.dot} label={shown.word} />
              {/* In a narrow menu the dot alone stands for it; the tooltip and its name say the
                  rest. */}
              <span className="@max-[400px]/menu-row:hidden">{shown.word}</span>
            </span>
          </Badge>
        </TooltipTrigger>
        {open ? null : <TooltipPopup side="bottom">{shown.sentence}</TooltipPopup>}
      </Tooltip>
    );
  return (
    <Popover
      onOpenChange={(next, details) => {
        if (next) setDoor(details.trigger?.id === tagId ? "tag" : "globe");
        setOpen(next);
      }}
      open={open}
      triggerId={door === "tag" && shown !== undefined ? tagId : globeId}
    >
      {children({
        tag,
        // The project's own page sits beside its addresses, as a link: a row's press may open a
        // Mate or fold its group, so the page needs a door of its own (the owner, 2026-10-14).
        globe: (
          <>
            {props.onOpenPage === undefined ? null : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={`${projectName}'s page`}
                      // A finger never hovers: the row's ··· holds it ("Open project").
                      className="pointer-coarse:hidden"
                      data-zerops-surface="sidebar-project-page"
                      onClick={props.onOpenPage}
                      size="icon-sm"
                      variant="sidebar"
                    />
                  }
                >
                  <LayoutDashboardIcon aria-hidden="true" className="size-3.5" />
                </TooltipTrigger>
                <TooltipPopup side="bottom">Project page</TooltipPopup>
              </Tooltip>
            )}
            {globe}
          </>
        ),
      })}
      <PopoverPopup
        align="end"
        // Kept at the door's end and slid to fit, never flipped to its start, and never out to the
        // side over the conversation: where neither below nor above holds it whole, it takes the
        // roomier one and its list scrolls in what it has (`--available-height`).
        collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }}
        collisionPadding={8}
        padding="none"
        side="bottom"
        sideOffset={6}
        width="xl"
        aria-label={PROJECT_PLACES_WORDS.label(projectName)}
        data-zerops-surface="sidebar-project-sites-popover"
        // A press opens it calm, nothing lit as if picked; the keyboard lands on its first press.
        initialFocus={(openType) => openType === "keyboard"}
      >
        <ProjectPlacesRead groupId={props.groupId} onClose={close} projectName={projectName} />
      </PopoverPopup>
    </Popover>
  );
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

/**
 * The application header's places: the project's places popover (`ProjectPlacesPopover`), opened from the
 * header's Sites door.
 */
export function ApplicationSites({
  sites,
  surface,
  trigger,
  children,
}: {
  readonly sites: Pick<ProjectSitesInput, "groupId" | "projectName">;
  readonly surface: "project-sites" | "chat-header-sites";
  readonly trigger: ReactElement;
  readonly children: ReactNode;
}) {
  return (
    <ProjectPlacesPopover
      align="end"
      groupId={sites.groupId}
      projectName={sites.projectName}
      surface={surface}
      trigger={trigger}
    >
      {children}
    </ProjectPlacesPopover>
  );
}
