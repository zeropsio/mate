/**
 * What an open main preview popover shows (`SitesPopovers.tsx`): the Mate's own running copy of
 * everything merged (`MateMainPreview`). Loaded when a popover first opens.
 */
import { MateMainPreview } from "./MateMainPreview";

export function MateSitesOpen({
  groupId,
  mateProjectId,
  form,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly form: "pop" | "menu";
}) {
  return <MateMainPreview form={form} groupId={groupId} mateProjectId={mateProjectId} />;
}
