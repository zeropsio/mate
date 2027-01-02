/**
 * A project's acts as a right press lists them, the same wherever its name was pressed: its row in
 * the left menu and its place in the app bar. Where its app runs, the release that waits, its tasks
 * and one more Mate; what the reader may not do now is left out. Its page is the press of its name or
 * the mark beside it, and its name and settings are kept there.
 */
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { Link } from "@tanstack/react-router";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, RocketIcon, SquareKanbanIcon } from "lucide-react";

import { isMacPlatform } from "~/lib/utils";
import { PRODUCTION_SLOT_WORDS } from "~/zerops/putLive.logic";
import { useProjectActs } from "~/zerops/useProjectActs";

import { MenuItem, MenuShortcut } from "../ui/menu";
import { MenuCount } from "./MenuCount";
import { OpenMenuItem } from "./place/OpenMenuItem";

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
  onClose,
  onLeave,
}: {
  readonly groupId: string;
  /** Its moves, where its place in a list is what was pressed. */
  readonly moves?: ProjectMoves | undefined;
  /** Shuts the menu these stand in. */
  readonly onClose: () => void;
  /** The press leads off this view (a phone's menu steps aside). */
  readonly onLeave?: (() => void) | undefined;
}) {
  const { addMate, release } = useProjectActs(groupId);
  return (
    <>
      <OpenMenuItem
        groupId={groupId}
        onClose={() => {
          onLeave?.();
          onClose();
        }}
      />
      {release === undefined ? null : (
        <MenuItem
          onClick={() => {
            onLeave?.();
            release.open();
          }}
        >
          <RocketIcon />
          {release.waits.first === true
            ? PRODUCTION_SLOT_WORDS.putLiveOpen
            : MATE_BAR_WORDS.releaseReview}
          <MenuCount count={release.waits.count} />
        </MenuItem>
      )}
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
