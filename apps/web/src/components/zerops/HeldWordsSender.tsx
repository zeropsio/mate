import type { HeldWords } from "~/zerops/draftStorage";
import { isRefused, useHeldWords } from "~/zerops/heldWords";
import { useHeldWordsSend } from "~/zerops/useHeldWordsSend";

/**
 * Sends the words held for Mates, each to its own. Mounted with the app's layout, so a closed jump
 * box, another page or a reload does not stop them.
 */
export function HeldWordsSender() {
  const byProject = useHeldWords((state) => state.byProject);
  return Object.values(byProject)
    .filter((held) => !isRefused(held))
    .map((held) => <HeldWordsSend held={held} key={`${held.projectId}:${held.at}`} />);
}

function HeldWordsSend({ held }: { readonly held: HeldWords }) {
  useHeldWordsSend(held);
  return null;
}
