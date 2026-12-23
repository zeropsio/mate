/** Paint's sections in the inspector's slot: its fills in place of Fill, its effects in place of Effects. */
import type { InspectorSlot } from "../inspector/DesignInspector";
import type { InspectorHands } from "../inspector/InspectorParts";
import { PaintDesignContext, useSessionPaintDesign, type PaintDesign } from "./paintDesign";
import { PaintEffects } from "./PaintEffects";
import { PaintFill } from "./PaintFill";

/** One of paint's sections over `design`: what it reads beside the selection. */
export function PaintSection({
  design,
  section,
  hands,
}: {
  readonly design: PaintDesign;
  readonly section: "fill" | "effects";
  readonly hands: InspectorHands;
}) {
  return (
    <PaintDesignContext.Provider value={design}>
      {section === "fill" ? <PaintFill hands={hands} /> : <PaintEffects hands={hands} />}
    </PaintDesignContext.Provider>
  );
}

/** The section over the canvas's own design, from its session. */
function SessionPaintSection(props: {
  readonly section: "fill" | "effects";
  readonly hands: InspectorHands;
}) {
  return <PaintSection design={useSessionPaintDesign()} {...props} />;
}

/** For the canvas: the sections read the session. */
export const paintSlot: InspectorSlot = (section, hands) => (
  <SessionPaintSection hands={hands} section={section} />
);
