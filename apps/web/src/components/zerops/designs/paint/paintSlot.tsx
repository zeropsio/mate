/** Paint's sections in the inspector's slot: its fills in place of Fill, its effects in place of Effects. */
import type { InspectorSlot } from "../inspector/DesignInspector";
import { PaintEffects } from "./PaintEffects";
import { PaintFill } from "./PaintFill";

export const paintSlot: InspectorSlot = (section, hands) =>
  section === "fill" ? <PaintFill hands={hands} /> : <PaintEffects hands={hands} />;
