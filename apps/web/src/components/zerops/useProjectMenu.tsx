/** A project's menu where its name stands alone (the app bar), opened under it by a right press. */
import { useState, type MouseEvent, type ReactNode } from "react";

import { RightPressMenu } from "../ui/menu";
import { ProjectMenuItems } from "./ProjectMenuItems";
import { useProjectRename } from "./ZeropsProjectRenameMenu";

export function useProjectMenu(
  groupId: string | null,
  name: string | null,
): {
  /** The project's right press; none where there is no project. */
  readonly open: ((event: MouseEvent<HTMLElement>) => void) | undefined;
  /** The menu and the rename form it opens, mounted by who draws the name. */
  readonly menu: ReactNode;
} {
  const [pressed, setPressed] = useState<HTMLElement | null>(null);
  const { rename, dialog } = useProjectRename();
  const close = () => setPressed(null);
  if (groupId === null) return { open: undefined, menu: null };
  return {
    open: (event) => {
      event.preventDefault();
      // The bar around it opens the conversation's own menu.
      event.stopPropagation();
      setPressed(event.currentTarget);
    },
    menu: (
      <>
        {pressed === null ? null : (
          <RightPressMenu
            finalFocus={() => pressed}
            label={name ?? "Project"}
            onClose={close}
            within={pressed}
          >
            <ProjectMenuItems groupId={groupId} onClose={close} onRename={rename} />
          </RightPressMenu>
        )}
        {dialog}
      </>
    ),
  };
}
