/**
 * The menu a right press opens on a Mate's or a project's row in the left menu, where it was
 * pressed: a Mate's acts, a project's (`ProjectMenuItems`), and on the row of a project's only Mate
 * both, in the order its title names them, one line between. Every act in it stands somewhere a person
 * sees it too. What is rare or cannot be taken back (Restart, Stop, Delete) stays on the Mate's page.
 *
 * It listens once for the whole list and reads which row was pressed off the row itself, so no row
 * is handed anything for it, and a press that opens or closes it draws no row again. A row that is
 * neither (Automation, a project only Platform holds) keeps the browser's own menu.
 */
import { Link } from "@tanstack/react-router";
import {
  BellIcon,
  ExternalLinkIcon,
  MailIcon,
  MailOpenIcon,
  PencilIcon,
  SettingsIcon,
} from "lucide-react";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { newMateView } from "~/zerops/newMate";

import { matePageOffers } from "../settingsNext/mates/mates.logic";
import { useMateSettingsLocation } from "../settingsNext/mates/useMateSettingsLocation";
import { MenuItem, MenuSeparator, MenuShortcut, RightPressMenu, type MenuPoint } from "../ui/menu";
import { useOptionalSidebar } from "../ui/sidebar";
import { ProjectMenuItems, type ProjectMoves } from "./ProjectMenuItems";
import type { ZeropsMenuEntry } from "./ZeropsProjectMenu";
import { useProjectRename } from "./ZeropsProjectRenameMenu";

/** A Mate as its row's menu reads it, in the draw on screen. */
export interface RowMenuMate {
  readonly projectId: string;
  readonly name: string;
  readonly unread: boolean;
  readonly toggleUnread: (() => void) | undefined;
  /** The verbs its own menu holds for the reader (`mateMenuOffers`). */
  readonly entries: ReadonlyArray<ZeropsMenuEntry>;
}

interface PressedRow {
  readonly at: MenuPoint;
  readonly row: HTMLElement;
  /** The Mate whose row it is, as the press found it. */
  readonly mate: RowMenuMate | undefined;
  /** The project the row stands in. */
  readonly inGroup: string | undefined;
  /** The project whose own row it is: a group's, an empty one's, an only Mate's. */
  readonly groupId: string | undefined;
}

/** The row a right press landed on, while there is anything to offer on it. */
function pressedRow(
  event: ReactMouseEvent,
  mateOf: (projectId: string) => RowMenuMate | undefined,
): PressedRow | undefined {
  const row =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-menu-row-box]")
      : null;
  if (row === null) return undefined;
  // A Mate the reader may not open (deleting, outside HQ, no access) has no acts of its own.
  const opens = row.querySelector("[data-zerops-row]")?.getAttribute("aria-disabled") !== "true";
  const { zeropsMateRow: mateId, zeropsProjectRow: groupId } = row.dataset;
  const mate = opens && mateId !== undefined ? mateOf(mateId) : undefined;
  if (mate === undefined && groupId === undefined) return undefined;
  return {
    at: { x: event.clientX, y: event.clientY },
    row,
    mate,
    inGroup: row.closest<HTMLElement>("[data-zerops-group]")?.dataset.zeropsGroup,
    groupId,
  };
}

function MateItems({
  mate,
  groupId,
  onLeave,
}: {
  readonly mate: RowMenuMate;
  readonly groupId: string | undefined;
  readonly onLeave: () => void;
}) {
  const settings = useMateSettingsLocation(groupId, mate.projectId);
  const { rename, bell } = matePageOffers(mate.entries);
  return (
    <>
      <MenuItem render={<Link {...newMateView(mate.projectId)} target="_blank" />}>
        <ExternalLinkIcon />
        Open chat in new tab
      </MenuItem>
      {mate.toggleUnread === undefined ? null : (
        <MenuItem onClick={mate.toggleUnread}>
          {mate.unread ? <MailOpenIcon /> : <MailIcon />}
          {mate.unread ? MATE_BAR_WORDS.markRead : MATE_BAR_WORDS.markUnread}
          <MenuShortcut>E</MenuShortcut>
        </MenuItem>
      )}
      {bell === undefined || bell.disabled ? null : (
        <MenuItem onClick={bell.onSelect}>
          <BellIcon />
          {bell.label}
        </MenuItem>
      )}
      {rename === undefined || rename.disabled ? null : (
        <MenuItem onClick={rename.onSelect}>
          <PencilIcon />
          {rename.label}
        </MenuItem>
      )}
      {settings === null ? null : (
        <MenuItem onClick={onLeave} render={<Link {...settings} />}>
          <SettingsIcon />
          {MATE_BAR_WORDS.settings(mate.name)}
        </MenuItem>
      )}
    </>
  );
}

export function SidebarRowMenus({
  mateOf,
  projectName,
  movesOf,
  children,
}: {
  /** A listed Mate by its project's id; none while it is being created. */
  readonly mateOf: (projectId: string) => RowMenuMate | undefined;
  readonly projectName: (groupId: string) => string | undefined;
  /** None where the projects stand in an order no one arranged by hand. */
  readonly movesOf: (groupId: string) => ProjectMoves | undefined;
  readonly children: ReactNode;
}) {
  const sidebar = useOptionalSidebar();
  const [pressed, setPressed] = useState<PressedRow | null>(null);
  const { rename, dialog } = useProjectRename();
  const close = () => setPressed((now) => (now === pressed ? null : now));
  const leave = () => {
    if (sidebar?.isMobile) sidebar.setOpenMobile(false);
  };
  const open = (event: ReactMouseEvent) => {
    const row = pressedRow(event, mateOf);
    if (row === undefined) return;
    event.preventDefault();
    setPressed(row);
  };
  const { mate, groupId } = pressed ?? {};
  const project = groupId === undefined ? undefined : projectName(groupId);
  return (
    <>
      <div className="contents" onContextMenu={open}>
        {children}
      </div>
      {pressed === null ? null : (
        <RightPressMenu
          at={pressed.at}
          finalFocus={() => pressed.row.querySelector<HTMLElement>("[data-zerops-row]")}
          // Each press is a menu of its own: one on another row opens there, never slides over.
          key={`${String(pressed.at.x)}:${String(pressed.at.y)}`}
          label={mate === undefined ? (project ?? "Project") : MATE_BAR_WORDS.mateMenu(mate.name)}
          onClose={close}
          within={pressed.row}
        >
          {groupId === undefined ? null : (
            <ProjectMenuItems
              groupId={groupId}
              moves={movesOf(groupId)}
              newTab={mate === undefined}
              onClose={close}
              onLeave={leave}
              onRename={rename}
            />
          )}
          {mate === undefined || groupId === undefined ? null : <MenuSeparator />}
          {mate === undefined ? null : (
            <MateItems groupId={pressed.inGroup} mate={mate} onLeave={leave} />
          )}
        </RightPressMenu>
      )}
      {dialog}
    </>
  );
}
