import type { ReactElement } from "react";

import { useCreationEnds } from "~/zerops/creations";
import type { StoppedCreation } from "./SidebarZeropsTree.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";

export interface SharedBirthRow {
  readonly line: string;
  readonly attention: boolean;
  /** HQ holds it for a Continue it does not offer the person reading. */
  readonly waitsOnMaker?: boolean;
}

/** The local creation ends here. An uncertain outcome only offers Dismiss. */
export function StoppedCreationDialog({
  creation,
  row,
}: {
  readonly creation: StoppedCreation;
  readonly row: ReactElement;
}) {
  const { birth, member, reason, mayStartOver } = creation;
  const actions = useCreationEnds();
  return (
    <Dialog>
      <DialogTrigger render={row} />
      <DialogPopup size="sm">
        <DialogHeader>
          <DialogTitle>Couldn’t create {member.name}</DialogTitle>
          <DialogDescription>{reason}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose
            render={<Button onClick={() => actions.dismiss(birth)} variant="secondary" />}
          >
            Dismiss
          </DialogClose>
          {mayStartOver ? (
            <DialogClose render={<Button onClick={() => actions.startOver(birth)} />}>
              Start over
            </DialogClose>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
