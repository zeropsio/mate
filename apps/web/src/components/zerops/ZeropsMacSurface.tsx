/** The panel's Mac visit: pairing a Mac, or the app an agent opened on it (`ZeropsMacPanel`). */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { PanelPageBody } from "../sidePanel/PanelPageParts";
import { ZeropsMacPanel } from "./ZeropsMacPanel";

export function ZeropsMacSurface({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  if (threadRef === null) return null;
  return (
    <PanelPageBody>
      <div className="flex flex-col gap-6" data-zerops-mac-surface>
        <ZeropsMacPanel threadRef={threadRef} />
      </div>
    </PanelPageBody>
  );
}
