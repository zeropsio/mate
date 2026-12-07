import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { StopGlyph, type StopGlyphTone, type StopIndex } from "~/components/ui/stops";

import { definePlayground, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

const STOP = ["0", "1", "2", "3", "4"] as const;
const TONES = variantsOf<StopGlyphTone>({ own: true, attention: true, failed: true, muted: true });
const SIZES = variantsOf<"sm" | "lg">({ sm: true, lg: true });

export default definePlayground({
  section: "stops",
  name: "StopGlyph",
  imports: 'import { StopGlyph } from "~/components/ui/stops";',
  controls: {
    stop: { kind: "enum", options: STOP, note: "the stop the work stands at" },
    tone: { kind: "enum", options: TONES, note: "its stop's own ink, or what its state says" },
    size: { kind: "enum", options: SIZES, note: "sm in rows, lg where a stop stands alone" },
  },
  initial: { stop: "1", tone: "own", size: "sm" },
  render: ({ stop, tone, size }) => {
    const at = Number(stop) as StopIndex;
    return <StopGlyph label={WORK_PHASE_WORDS[at]} size={size} stop={at} tone={tone} />;
  },
  jsx: ({ stop, tone, size }) =>
    jsxElement(
      "StopGlyph",
      { stop: Number(stop), label: WORK_PHASE_WORDS[Number(stop) as StopIndex], tone, size },
      undefined,
      { tone: "own", size: "sm" },
    ),
  usage: {
    do: [
      "Lead a work's card, folded row, Board row or app bar stop with the glyph of its stop.",
      "Pass the stop's name from its owner as the label.",
    ],
    dont: [
      "Lead a work with its Mate's face, the Board icon or a ring.",
      "Draw a stop with a filled or part-filled circle: that is the Stops line's mark.",
    ],
  },
});
