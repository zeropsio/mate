import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewReportEnd } from "./crewReport.logic.ts";

// witness: apps/web/src/components/ask/crewReport.logic.ts | heldCount: holding.length - open.length, → heldCount: holding.length,
it("AK15: The crew's end report says how its run ended first, then where each piece is now — added, still with the crewmate whose copy holds it, grouped under that crewmate in the order the report first names it, or open with nobody on it — each group counted, each piece named by its title up to the first colon and its whole title kept; breaks: a crewmate's pieces are split, credited to another or counted as open, or a stopped run reads as finished", () => {
  const stopped: CrewRunEndReceipt = {
    end: {
      kind: "not-finished",
      holding: [
        { task: "Foundations: controls, tokens and type", copy: "Tove" },
        { task: "Shop: product list and basket", copy: "Rin" },
        { task: "Review Foundations", copy: null },
        { task: "Tokens: colour and spacing", copy: "Tove" },
      ],
    },
    landed: ["Main navigation"],
  };
  expect(crewReportEnd(stopped, "Wren")).toEqual({
    tone: "stopped",
    verdict: "Stopped before it finished",
    drafts: [],
    added: [{ name: "Main navigation", title: "Main navigation" }],
    held: [
      {
        name: "Tove",
        pieces: [
          { name: "Foundations", title: "Foundations: controls, tokens and type" },
          { name: "Tokens", title: "Tokens: colour and spacing" },
        ],
      },
      { name: "Rin", pieces: [{ name: "Shop", title: "Shop: product list and basket" }] },
    ],
    heldCount: 3,
    open: [{ name: "Review Foundations", title: "Review Foundations" }],
  });
});
