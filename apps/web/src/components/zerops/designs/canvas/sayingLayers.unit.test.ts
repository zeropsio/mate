import { expect, it } from "vite-plus/test";

import type { CanvasTool } from "../designSession";
import { sayingTakesPresses, type SayingLayer } from "./sayingLayers";

const TOOLS: ReadonlyArray<CanvasTool> = [
  "move",
  "scale",
  "hand",
  "rectangle",
  "ellipse",
  "polygon",
  "star",
  "frame",
  "text",
  "note",
  "marker",
  "pen",
  "zoom",
];

// witness: apps/web/src/components/zerops/designs/canvas/sayingLayers.ts |   return tool === "move" || (layer === "note" && (tool === "note" || tool === "marker")); →   return tool === "move" || (layer === "note" && tool === "note");
it("CNV-SAYSTHROUGH: A working Mate's plate takes a press only under Move, a note's mark under Move, Note and the marker, and neither while a drag, a wire or a placing is under way; under every other tool the press goes to the page under them; breaks: a box Ana draws across the plate of a Mate at work on her page is never made, and the keys after it act on her page; or a note's pin pressed with the marker in hand opens nothing", () => {
  const takes: Array<readonly [SayingLayer, CanvasTool, boolean]> = [];
  for (const layer of ["plate", "note"] as const)
    for (const tool of TOOLS)
      for (const busy of [false, true])
        if (sayingTakesPresses(layer, tool, busy)) takes.push([layer, tool, busy]);
  expect(takes).toEqual([
    ["plate", "move", false],
    ["note", "move", false],
    ["note", "note", false],
    ["note", "marker", false],
  ]);
});
