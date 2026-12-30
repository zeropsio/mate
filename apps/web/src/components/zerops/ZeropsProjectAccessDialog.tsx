/**
 * *Project access…*, from a Mate's ···: who reaches the Mate's Zerops project. A Mate of an app
 * shows it read only, linked to its column on the app's page, where it is changed with the app's
 * other places; a Mate on its own is changed here, as people chips.
 */
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { PlaceAccess, ProjectAccess, useProjectGroup } from "./projects/ProjectPeople";

export function ZeropsProjectAccessDialog({
  projectId,
  name,
  onClose,
}: {
  readonly projectId: string;
  /** The Mate's name. */
  readonly name: string;
  readonly onClose: () => void;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Project access</DialogTitle>
          <DialogDescription>Who reaches {name}’s project in Platform, and how.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <MateProjectAccess name={name} onLeave={onClose} projectId={projectId} />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * Who reaches a Mate's project: read only and linked to its app's page for a Mate of an app, changed
 * here as people chips for a Mate on its own. Its dialog and the Mate's Settings page draw it.
 */
export function MateProjectAccess({
  projectId,
  name,
  onLeave,
}: {
  readonly projectId: string;
  readonly name: string;
  /** Called as the link to its app's page is followed: a dialog closes. */
  readonly onLeave?: () => void;
}) {
  const group = useProjectGroup(projectId);
  return group === undefined ? (
    <ProjectAccess heading={false} name={name} projectId={projectId} />
  ) : (
    <PlaceAccess
      groupId={group.groupId}
      groupName={group.name}
      kind="mate"
      name={name}
      projectId={projectId}
      {...(onLeave === undefined ? {} : { onLeave })}
    />
  );
}
