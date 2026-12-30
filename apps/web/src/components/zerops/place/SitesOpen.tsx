/**
 * What an open main preview popover shows (`SitesPopovers.tsx`): the Mate's own running copy of
 * everything merged (`MateMainPreview`). Loaded when a popover first opens.
 */
import { MateMainPreview } from "./MateMainPreview";

export function MateSitesOpen({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return <MateMainPreview form="pop" groupId={groupId} mateProjectId={mateProjectId} />;
}
