/**
 * The inspector flow's Fill and Effects: paint's own sections, over a design of the fixtures with
 * no screen open (so no handle stands on a canvas) whose changes are recorded as the inspector's.
 */
import type { InspectorSlot } from "~/components/zerops/designs/inspector/DesignInspector";
import type { PaintDesign } from "~/components/zerops/designs/paint/paintDesign";
import { PaintSection } from "~/components/zerops/designs/paint/paintSlot";

import { ASSETS, recordEdit } from "./inspector.fixtures";

const DESIGN: PaintDesign = {
  screen: null,
  code: new Map(),
  assets: ASSETS,
  fileOf: (address) => address,
  pictureUrl: () => null,
  upload: null,
  change: (edits) => {
    for (const edit of edits) recordEdit(edit);
  },
};

export const PAINT_SECTIONS: InspectorSlot = (section, hands) => (
  <PaintSection design={DESIGN} hands={hands} section={section} />
);
