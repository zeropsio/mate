import { ArrowDownIcon } from "lucide-react";

import { FloatingAction } from "../ui/floating-action";

/**
 * The way back to the end, once the person has scrolled away from it: the kit's floating press in
 * the conversation's bottom right corner, level with the composer's send press, never on the
 * conversation's words. Where the composer leaves no room beside it (a phone, a conversation beside
 * its side panel) it stands over the composer, at the edge. It stands in the conversation's foot,
 * whose full-screen composer takes it away; a conversation only watched has no composer, so there
 * it stands over the foot of the list.
 */
export function ScrollToEndButton({
  shown,
  onJumpToLatest,
}: {
  readonly shown: boolean;
  readonly onJumpToLatest: () => void;
}) {
  return (
    <div className="pointer-events-none @container absolute inset-0 z-20 group-has-data-composer-full/foot:hidden">
      <div className="absolute end-4 bottom-full mb-3 flex @min-[57rem]:end-5 @min-[57rem]:bottom-8.25 @min-[57rem]:mb-0">
        <FloatingAction label="Scroll to end" onClick={onJumpToLatest} shown={shown}>
          <ArrowDownIcon aria-hidden="true" />
        </FloatingAction>
      </div>
    </div>
  );
}
