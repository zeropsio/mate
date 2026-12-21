/**
 * A side-panel page in the real frame, for the design harnesses: a visit's head (its way back, its
 * title and its edge for the page's one action) or a Mate's places under a version, around fixture
 * content. Fixtures only.
 */
import type { ReactNode } from "react";

import { SidePanelFrame } from "~/components/sidePanel/SidePanelFrame";
import type { PanelPlace, PanelVisit } from "~/components/sidePanel/sidePanel.logic";

const nothing = () => undefined;

/** A set-up page as a visit over the panel, back to the merged app. */
export function HarnessVisit({
  visit,
  mate,
  backTo = "Merged app",
  width,
  children,
}: {
  readonly visit: PanelVisit;
  readonly mate: string;
  readonly backTo?: string;
  readonly width?: number;
  readonly children: ReactNode;
}) {
  return (
    <SidePanelFrame
      controls={{ maximized: false, onToggleMaximized: nothing, onClose: nothing }}
      {...(width === undefined ? {} : { defaultWidth: width })}
      head={{ kind: "visit", visit, backTo, onBack: nothing }}
      mate={mate}
      mode="inline"
      pageKey={visit}
      widthStorageKey={`mate:design:panel-width:${String(width ?? "default")}`}
    >
      {children}
    </SidePanelFrame>
  );
}

/** A place of a Mate's panel under the version heading it. */
export function HarnessPlace({
  place,
  mate,
  subject,
  width,
  children,
}: {
  readonly place: PanelPlace;
  readonly mate: string;
  readonly subject: ReactNode;
  readonly width?: number;
  readonly children: ReactNode;
}) {
  return (
    <SidePanelFrame
      controls={{ maximized: false, onToggleMaximized: nothing, onClose: nothing }}
      {...(width === undefined ? {} : { defaultWidth: width })}
      head={{ kind: "places", subject, place, onPlace: nothing }}
      mate={mate}
      mode="inline"
      pageKey={place}
      widthStorageKey={`mate:design:panel-width:${String(width ?? "default")}`}
    >
      {children}
    </SidePanelFrame>
  );
}
