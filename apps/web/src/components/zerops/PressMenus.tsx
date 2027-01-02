/**
 * What a right press lists, loaded apart from the first screen (`SidebarRowMenus`, `useProjectMenu`):
 * a project's acts (`ProjectMenuItems`), a Mate's, and on the row of a project's only Mate both, in
 * the order its title names them, one line between. They lead where a person goes from there: what
 * runs, what waits, the work, and a Mate's Start and Stop. What is set once (a name, settings) is on
 * the pages the row's marks open, and what cannot be taken back (Delete) on the Mate's.
 */
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { Link } from "@tanstack/react-router";
import {
  BellIcon,
  ExternalLinkIcon,
  MailIcon,
  MailOpenIcon,
  PlayIcon,
  PowerIcon,
  RotateCwIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { newMateView } from "~/zerops/newMate";

import { matePageOffers } from "../settingsNext/mates/mates.logic";
import { MenuItem, MenuSeparator, MenuShortcut, RightPressMenu } from "../ui/menu";
import { MateWorkMenuItem } from "./MateWorkMenuItem";
import { OpenMenuItem } from "./place/OpenMenuItem";
import { ProjectMenuItems, type ProjectMoves } from "./ProjectMenuItems";
import type { PressedRow, RowMenuMate } from "./SidebarRowMenus";

/** A row's menu in the left menu, where the row was pressed. */
export function RowMenu({
  pressed,
  project,
  moves,
  onClose,
  onLeave,
}: {
  readonly pressed: PressedRow;
  /** The project's name, where the row is its own. */
  readonly project: string | undefined;
  readonly moves: ProjectMoves | undefined;
  readonly onClose: () => void;
  readonly onLeave: () => void;
}) {
  const { mate, groupId } = pressed;
  return (
    <RightPressMenu
      at={pressed.at}
      finalFocus={() => pressed.row.querySelector<HTMLElement>("[data-zerops-row]")}
      label={mate === undefined ? (project ?? "Project") : MATE_BAR_WORDS.mateMenu(mate.name)}
      onClose={onClose}
      within={pressed.row}
    >
      {groupId === undefined ? null : (
        <ProjectMenuItems groupId={groupId} moves={moves} onClose={onClose} onLeave={onLeave} />
      )}
      {mate === undefined || groupId === undefined ? null : <MenuSeparator />}
      {mate === undefined ? null : (
        <MateItems
          groupId={pressed.inGroup}
          mate={mate}
          ofProject={groupId !== undefined}
          onClose={onClose}
          onLeave={onLeave}
        />
      )}
    </RightPressMenu>
  );
}

/** A project's menu under its name, where the name stands alone (the app bar). */
export function ProjectMenu({
  groupId,
  name,
  within,
  onClose,
}: {
  readonly groupId: string;
  readonly name: string | null;
  readonly within: HTMLElement;
  readonly onClose: () => void;
}) {
  return (
    <RightPressMenu
      finalFocus={() => within}
      label={name ?? "Project"}
      onClose={onClose}
      within={within}
    >
      <ProjectMenuItems groupId={groupId} onClose={onClose} />
    </RightPressMenu>
  );
}

function MateItems({
  mate,
  groupId,
  ofProject,
  onClose,
  onLeave,
}: {
  readonly mate: RowMenuMate;
  readonly groupId: string | undefined;
  /** Its project's acts stand over these, its own app among what they open. */
  readonly ofProject: boolean;
  readonly onClose: () => void;
  readonly onLeave: () => void;
}) {
  const { bell, start, restart, stop } = matePageOffers(mate.entries);
  // Named with the Mate: its run's own Stop is the row's ■. Restart and Stop ask before they act.
  const power = (offer: typeof start, icon: ReactNode) =>
    offer === undefined || offer.disabled ? null : (
      <MenuItem onClick={offer.onSelect}>
        {icon}
        {`${offer.label} ${mate.name}`}
      </MenuItem>
    );
  return (
    <>
      {power(start, <PlayIcon />)}
      {groupId === undefined || ofProject ? null : (
        <OpenMenuItem
          groupId={groupId}
          mateProjectId={mate.projectId}
          onClose={() => {
            onLeave();
            onClose();
          }}
        />
      )}
      {groupId === undefined || mate.work === 0 ? null : (
        <MateWorkMenuItem
          count={mate.work}
          groupId={groupId}
          mateProjectId={mate.projectId}
          name={mate.name}
          onLeave={onLeave}
        />
      )}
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
      {power(restart, <RotateCwIcon />)}
      {power(stop, <PowerIcon />)}
    </>
  );
}
