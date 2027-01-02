/**
 * The left menu's right press: on a Mate's or a project's row it opens that row's menu where it was
 * pressed (`RowMenu`). It listens once for the whole list and reads which row was pressed off the
 * row itself, so no row is handed anything for it, and a press that opens or closes it draws no row
 * again. A row that is neither (Automation, a project only Platform holds) keeps the browser's own.
 */
import {
  cloneElement,
  Suspense,
  useState,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";

import { appLazy } from "~/lib/appChunks";

import type { MenuPoint } from "../ui/menu";
import { useOptionalSidebar } from "../ui/sidebar";
import type { ProjectMoves } from "./ProjectMenuItems";
import type { ZeropsMenuEntry } from "./ZeropsProjectMenu";

/** Its code comes once the page has settled, or as the pointer reaches the list. */
const RowMenu = appLazy(() => import("./PressMenus").then(({ RowMenu }) => ({ default: RowMenu })));

/** A Mate as its row's menu reads it, in the draw on screen. */
export interface RowMenuMate {
  readonly projectId: string;
  readonly name: string;
  readonly unread: boolean;
  readonly toggleUnread: (() => void) | undefined;
  /** Its open work as its row counts it. */
  readonly work: number;
  /** The verbs its own menu holds for the reader (`mateMenuOffers`). */
  readonly entries: ReadonlyArray<ZeropsMenuEntry>;
}

export interface PressedRow {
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
  /** The list. */
  readonly children: ReactElement<ComponentProps<"nav">>;
}) {
  const sidebar = useOptionalSidebar();
  const [pressed, setPressed] = useState<PressedRow | null>(null);
  const groupId = pressed?.groupId;
  return (
    <>
      {/* The list itself listens: its rows stand as they were while a menu opens or closes. */}
      {cloneElement(children, {
        onContextMenu: (event: ReactMouseEvent) => {
          const row = pressedRow(event, mateOf);
          if (row === undefined) return;
          event.preventDefault();
          setPressed(row);
        },
        onPointerOver: RowMenu.preload,
      })}
      {pressed === null ? null : (
        <Suspense fallback={null}>
          <RowMenu
            // Each press is a menu of its own: one on another row opens there, never slides over.
            key={`${String(pressed.at.x)}:${String(pressed.at.y)}`}
            moves={groupId === undefined ? undefined : movesOf(groupId)}
            onClose={() => setPressed((now) => (now === pressed ? null : now))}
            onLeave={() => {
              if (sidebar?.isMobile) sidebar.setOpenMobile(false);
            }}
            pressed={pressed}
            project={groupId === undefined ? undefined : projectName(groupId)}
          />
        </Suspense>
      )}
    </>
  );
}
