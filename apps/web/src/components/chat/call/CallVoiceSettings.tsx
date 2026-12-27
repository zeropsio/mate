import type { ComponentProps } from "react";

import { MateVoiceDialog } from "~/components/settingsNext/mates/MateVoiceDialog";
import { MateVoicePage } from "~/components/settingsNext/mates/MateVoicePage";
import { useAccountOrgId } from "~/zerops/accountData";

/** The Mate of the call whose Voice settings open. */
export type CallVoiceMate = Pick<
  ComponentProps<typeof MateVoicePage>,
  "environmentId" | "mateName" | "projectId"
>;

/**
 * Voice settings over the conversation, opened from a call. It stands beside the composer's form,
 * never in it: React passes a submit in a dialog on to the form that holds it.
 */
export function CallVoiceSettings({
  mate,
  open,
  onOpenChange,
}: {
  readonly mate: CallVoiceMate;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const orgId = useAccountOrgId();
  return (
    <MateVoiceDialog mateName={mate.mateName} onOpenChange={onOpenChange} open={open}>
      <MateVoicePage {...mate} orgId={orgId} writable />
    </MateVoiceDialog>
  );
}
