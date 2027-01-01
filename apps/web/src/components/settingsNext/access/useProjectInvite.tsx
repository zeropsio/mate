import { useState } from "react";

import { TeamInvitation } from "~/components/settings/TeamInvitePage";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { useOrgRight } from "~/zerops/useHqOffers";

/**
 * Inviting a person into the organization from a project, on its access page and its own page:
 * the press for whom HQ lets change access (`useOrgRight`, and the account can write), and the dialog it opens.
 */
export function useProjectInvite(groupId: string, writable: boolean) {
  const invite = useOrgRight("access");
  const [inviting, setInviting] = useState(false);
  return {
    open:
      invite && writable
        ? () => {
            setInviting(true);
          }
        : undefined,
    dialog: inviting ? (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) setInviting(false);
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Invite a person</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <TeamInvitation embedded from={groupId} onSent={() => setInviting(false)} />
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    ) : null,
  };
}
