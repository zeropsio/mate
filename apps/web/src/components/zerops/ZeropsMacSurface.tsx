/** The panel's Mac view: the app an agent opened on the paired Mac (`ZeropsMacPanel`). */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { ZeropsMacPanel } from "./ZeropsMacPanel";

export function ZeropsMacSurface({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  if (threadRef === null) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-zerops-mac-surface>
      <ZeropsMacPanel threadRef={threadRef} />
    </div>
  );
}
