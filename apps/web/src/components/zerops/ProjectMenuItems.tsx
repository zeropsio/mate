/**
 * A project's acts as a right press lists them, the same wherever its name was pressed: its row in
 * the left menu and its place in the app bar. What the reader may not do now is left out: the
 * project's page and its ··· say why.
 */
import { Link } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ExternalLinkIcon,
  LayoutDashboardIcon,
  PencilIcon,
  PlusIcon,
  SquareKanbanIcon,
} from "lucide-react";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";

import { isMacPlatform } from "~/lib/utils";
import { useProjectActs } from "~/zerops/useProjectActs";

import { MenuItem, MenuShortcut } from "../ui/menu";
import { ProductionMenuItem } from "./place/ProductionMenuItem";

/** One place up or down in the left menu, each only where the project has somewhere to go. */
export interface ProjectMoves {
  readonly up: (() => void) | undefined;
  readonly down: (() => void) | undefined;
}

/** What is held while ↑ or ↓ moves a project's row (`projectKeyMove`). */
const MOVE_HOLD = isMacPlatform(navigator.platform) ? "⌥⇧" : "Alt+Shift+";

export function ProjectMenuItems({
  groupId,
  moves,
  newTab = true,
  onClose,
  onLeave,
  onRename,
}: {
  readonly groupId: string;
  /** Its moves, where its place in a list is what was pressed. */
  readonly moves?: ProjectMoves | undefined;
  /** Off beside a Mate's own acts, which open that Mate in a new tab. */
  readonly newTab?: boolean | undefined;
  /** Shuts the menu these stand in. */
  readonly onClose: () => void;
  /** The press leads off this view (a phone's menu steps aside). */
  readonly onLeave?: (() => void) | undefined;
  /** Opens the rename form, which outlives this menu (`useProjectRename`). */
  readonly onRename: (groupId: string) => void;
}) {
  const { addMate, renames } = useProjectActs(groupId);
  const page = { to: "/group/$groupId/settings", params: { groupId } } as const;
  return (
    <>
      <ProductionMenuItem groupId={groupId} onClose={onClose} onLeave={onLeave} />
      <MenuItem onClick={onLeave} render={<Link {...page} />}>
        <LayoutDashboardIcon />
        Project page
      </MenuItem>
      {newTab ? (
        <MenuItem render={<Link {...page} target="_blank" />}>
          <ExternalLinkIcon />
          Open in new tab
        </MenuItem>
      ) : null}
      <MenuItem onClick={onLeave} render={<Link params={{ groupId }} to="/group/$groupId/board" />}>
        <SquareKanbanIcon />
        {MATE_BAR_WORDS.taskBoard}
      </MenuItem>
      {addMate === undefined ? null : (
        <MenuItem
          onClick={() => {
            onLeave?.();
            addMate();
          }}
        >
          <PlusIcon />
          Add Mate
        </MenuItem>
      )}
      {renames ? (
        <MenuItem onClick={() => onRename(groupId)}>
          <PencilIcon />
          Rename project
        </MenuItem>
      ) : null}
      {moves?.up === undefined ? null : (
        <MenuItem onClick={moves.up}>
          <ArrowUpIcon />
          Move up
          <MenuShortcut>{`${MOVE_HOLD}↑`}</MenuShortcut>
        </MenuItem>
      )}
      {moves?.down === undefined ? null : (
        <MenuItem onClick={moves.down}>
          <ArrowDownIcon />
          Move down
          <MenuShortcut>{`${MOVE_HOLD}↓`}</MenuShortcut>
        </MenuItem>
      )}
    </>
  );
}
